"""Exercise launch sequencing, telemetry confirmation and cleanup without game input."""

import math
from types import SimpleNamespace

import pytest

from scripts.auto_tune import measurement


class LaunchDevice:
    def __init__(self, monkeypatch, mode="normal"):
        self.now = 0.0
        self.held = set()
        self.events = []
        self.artifacts = {}
        self.state = SimpleNamespace(artifact=self.artifacts.__setitem__)
        self.mode = mode
        self.launched = False
        self.post_launch = 0
        self.shifts = 0
        self.pending_gear = None
        self.snapshot = dict(
            CarOrdinal=1654,
            CarPerformanceIndex=700,
            CarClass=3,
            IsRaceOn=1,
            Gear=2,
            PositionX=measurement.START_X,
            PositionZ=measurement.START_Z,
            Yaw=math.pi,
            SpeedMetersPerSecond=0,
            AccelInput=0,
            BrakeInput=0,
            ClutchInput=0,
            HandBrakeInput=0,
            TimestampMS=0,
            CurrentEngineRpm=813,
            EngineIdleRpm=813,
            EngineMaxRpm=8000,
            PowerWatts=100000,
            TorqueNewtons=400,
            TireSlipRatio=[0, 0, 0, 0],
        )
        monkeypatch.setattr(measurement.time, "monotonic", lambda: self.now)

    def guard(self):
        pass

    def log(self, message):
        self.events.append(message)

    def hold(self, key):
        if key == "W":
            assert "SPACE" in self.held
            assert self.snapshot["HandBrakeInput"] == 255
        self.held.add(key)

    def release(self, key):
        if key == "SPACE" and "W" in self.held:
            self.launched = True
        self.held.discard(key)

    def capture(self, label):
        assert not self.held
        self.events.append(label)

    def tap(self, key):
        assert key == "E" and "W" in self.held and "SPACE" not in self.held
        self.shifts += 1
        if self.mode == "reset_first" and self.shifts == 1:
            return  # LC can ignore the first upshift even after release.
        if self.mode != "shift_locked":
            self.pending_gear = self.snapshot["Gear"] + 1
            self.snapshot = {**self.snapshot, "Gear": 11}

    def receive(self):
        self.now += 0.05
        f = self.snapshot.copy()
        if self.pending_gear is not None:
            if self.mode != "neutral_stuck":
                self.snapshot = {**self.snapshot, "Gear": self.pending_gear}
                self.pending_gear = None
        f["TimestampMS"] = round(self.now * 1000)
        f["HandBrakeInput"] = 255 if "SPACE" in self.held else 0
        f["AccelInput"] = 255 if "W" in self.held else 0
        f["CurrentEngineRpm"] = 3000 if "W" in self.held else 813
        if "SPACE" in self.held:
            if self.mode == "wrong_binding":
                f["HandBrakeInput"] = 0
            if "W" in self.held:
                if self.mode in (
                    "reset_first",
                    "shift_locked",
                    "neutral_stuck",
                    "motion_stuck",
                ):
                    f["Gear"] = 1
                elif self.mode == "moving":
                    f["SpeedMetersPerSecond"] = 2
                elif self.mode == "redline":
                    f["CurrentEngineRpm"] = 7900
                elif self.mode == "oscillation":
                    f["CurrentEngineRpm"] = 3000 + (round(self.now * 20) % 2) * 500
                elif self.mode == "lost_stream":
                    raise TimeoutError("stream lost")
                elif self.mode == "cancel":
                    raise KeyboardInterrupt
                elif self.mode == "stale":
                    f["TimestampMS"] = self.snapshot["TimestampMS"]
        elif self.launched and "W" in self.held:
            self.post_launch += 1
            f["SpeedMetersPerSecond"] = min(4, self.post_launch)
            if self.mode == "motion_stuck":
                f["SpeedMetersPerSecond"] = 0
            if self.post_launch == 1 or self.mode == "release_stuck":
                # A queued pre-release packet must never reach engine-batch.
                f["HandBrakeInput"] = 255
            elif self.post_launch > 40 and self.mode == "yaw":
                f["Yaw"] += 0.3
            elif self.post_launch > 70 and self.mode != "shift_locked":
                f["PositionZ"] = measurement.START_Z - 541
        else:
            f["SpeedMetersPerSecond"] = 0
        if f["Gear"] == 11 and self.pending_gear is None:
            self.snapshot = {**f, "Gear": self.snapshot["Gear"]}
        else:
            self.snapshot = f
        return f


def test_launch_waits_for_handbrake_and_plateau_and_excludes_staging(monkeypatch):
    d = LaunchDevice(monkeypatch)
    samples, result = measurement._sweep(d, d.receive, {"carId": "1654"}, 2)
    assert d.launched and not d.held
    assert result["stopReason"] == "distance"
    assert samples and all(s["handBrakeInput"] == 0 for s in samples)
    trace = d.artifacts["driving-1.json"]
    assert trace["error"] is None
    assert trace["launch"][-1]["TimestampMS"] < samples[0]["timestampMS"]
    assert len(trace["launch"]) >= 12


@pytest.mark.parametrize("gear", [2, 3])
def test_launch_control_first_gear_lock_is_shifted_only_after_release(
    monkeypatch, gear
):
    d = LaunchDevice(monkeypatch, "reset_first")
    d.snapshot["Gear"] = gear
    samples, _ = measurement._sweep(d, d.receive, {"carId": "1654"}, gear)
    assert d.launched and not d.held
    assert all(s["gear"] == gear for s in samples)
    assert d.shifts == gear
    assert any(f["Gear"] == 1 for f in d.artifacts["driving-1.json"]["launch"])


@pytest.mark.parametrize(
    "mode,error",
    [
        ("wrong_binding", "手剎車輸入"),
        ("moving", "取消起跑"),
        ("redline", "轉速未穩定"),
        ("oscillation", "轉速未穩定"),
        ("lost_stream", "stream lost"),
        ("stale", "遙測時間停止"),
        ("cancel", "^$"),
        ("yaw", "朝向 17.2"),
        ("shift_locked", "無法切入"),
        ("neutral_stuck", "無法切入"),
        ("motion_stuck", "未開始移動"),
        ("release_stuck", "手剎車未釋放"),
    ],
)
def test_failed_launch_or_sweep_releases_every_input_and_retains_evidence(
    monkeypatch, mode, error
):
    d = LaunchDevice(monkeypatch, mode)
    with pytest.raises((RuntimeError, TimeoutError, KeyboardInterrupt), match=error):
        measurement._sweep(d, d.receive, {"carId": "1654"}, 2, attempt=2)
    assert not d.held
    trace = d.artifacts["driving-2.json"]
    assert trace["error"] and trace["launch"]
    assert "measurement-failed" in d.events
    if mode not in (
        "yaw",
        "shift_locked",
        "neutral_stuck",
        "motion_stuck",
        "release_stuck",
    ):
        assert not d.launched
        assert not trace["samples"]
    if mode in ("shift_locked", "neutral_stuck", "motion_stuck", "release_stuck"):
        assert d.launched and not trace["samples"]
    if mode == "neutral_stuck":
        assert (
            d.shifts == 1
        )  # Never resend an upshift while N reports a shift in progress.


def test_cleanup_retries_key_release_and_keeps_original_launch_error(monkeypatch):
    device = LaunchDevice(monkeypatch, "lost_stream")
    release = device.release
    released = []
    stopped = []

    def release_key(key):
        released.append(key)
        if released == ["W"]:
            raise OSError("keyup failed")
        release(key)

    monkeypatch.setattr(device, "release", release_key)
    monkeypatch.setattr(measurement, "_stop_car", lambda *args: stopped.append(True))
    with pytest.raises(TimeoutError, match="stream lost"):
        measurement._sweep(device, device.receive, {"carId": "1654"}, 2)

    assert released == ["W", "W", "SPACE"]
    assert not device.held and not device.launched
    assert stopped
    trace = device.artifacts["driving-1.json"]
    assert trace["error"] == "stream lost"
    assert trace["cleanupError"] == "keyup failed"
