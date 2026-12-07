"""Telemetry-guarded loaded sweeps, starting in third gear."""

import math
import time
from collections import deque

from .measurement_api import baseline, identify, request, solve, telemetry
from .measurement_route import (
    await_driving_hud,
    leave_garage,
    return_to_garage,
    travel_to_strip,
)

__all__ = ["baseline", "identify", "measure_and_return", "solve"]

CHANNELS = {
    "timestampMS": "TimestampMS",
    "isRaceOn": "IsRaceOn",
    "carOrdinal": "CarOrdinal",
    "carClass": "CarClass",
    "performanceIndex": "CarPerformanceIndex",
    "engineMaxRpm": "EngineMaxRpm",
    "rpm": "CurrentEngineRpm",
    "speedMps": "SpeedMetersPerSecond",
    "gear": "Gear",
    "powerWatts": "PowerWatts",
    "torqueNewtons": "TorqueNewtons",
    "accelInput": "AccelInput",
    "brakeInput": "BrakeInput",
    "clutchInput": "ClutchInput",
    "handBrakeInput": "HandBrakeInput",
    "tireSlipRatio": "TireSlipRatio",
}

START_X, START_Z, START_YAW = -1888.75, -352.76, math.pi


def _same_car(frame, profile):
    if str(frame["CarOrdinal"]) != str(profile["carId"]):
        raise RuntimeError(
            f"Data Out 車輛 {frame['CarOrdinal']} 與車庫 {profile['carId']} 不符"
        )
    if (
        profile.get("performanceIndex") is not None
        and int(profile["performanceIndex"]) != frame["CarPerformanceIndex"]
    ):
        raise RuntimeError("Data Out 性能指數與採集車輛不符")


def _launch_pose(frame):
    return (
        abs(frame["PositionX"] - START_X) <= 3.5
        and abs(frame["PositionZ"] - START_Z) <= 15
        and abs(math.remainder(frame["Yaw"] - START_YAW, math.tau)) <= 0.04
    )


def _await_world(device, profile, spawn=False):
    # Reconnect after timeouts: BufferedReader cannot be reused after a socket
    # timeout. Reopening also discards menu/loading and pre-teleport frames.
    end = time.monotonic() + 48
    last = ""
    while time.monotonic() < end:
        device.guard()
        try:
            with telemetry(device.port, timeout=0.8) as receive:
                frame = receive()
                if not frame["IsRaceOn"] or not frame["CarOrdinal"]:
                    device.wait(0.25)
                    continue
                _same_car(frame, profile)
                if not spawn or (
                    _launch_pose(frame) and frame["SpeedMetersPerSecond"] < 0.5
                ):
                    return frame
                last = f"道路落點 {frame['PositionX']:.1f}, {frame['PositionZ']:.1f}, 朝向 {frame['Yaw']:.3f}"
        except TimeoutError:
            last = "未收到新封包"
        device.wait(0.15)
    raise RuntimeError(f"等待自由駕駛 Data Out 逾時：{last}")


def _frame(device, receive, profile):
    device.guard()
    frame = receive()
    _same_car(frame, profile)
    if frame["IsRaceOn"] != 1:
        raise RuntimeError("自由駕駛已中斷")
    if "TimestampMS" in frame:
        timestamp = frame["TimestampMS"]
        now = time.monotonic()
        previous = getattr(device, "telemetry_progress", None)
        if previous is not None:
            delta = (timestamp - previous[0]) & 0xFFFFFFFF
            if delta > 0x80000000:
                raise RuntimeError("遙測時間倒退")
            if not delta and now - previous[1] > 0.5:
                raise RuntimeError("遙測時間停止，已停止駕駛輸入")
        if previous is None or timestamp != previous[0]:
            device.telemetry_progress = (timestamp, now)
    return frame


def _stop_car(device, receive, profile):
    if _frame(device, receive, profile)["SpeedMetersPerSecond"] < 0.35:
        return
    end = time.monotonic() + 8
    try:
        device.hold("S")
        while time.monotonic() < end:
            if _frame(device, receive, profile)["SpeedMetersPerSecond"] < 0.38:
                return
        raise RuntimeError("車輛未在煞車距離內停止")
    finally:
        device.release("S")


def _stage(device, receive, profile, gear=3):
    pose = _frame(device, receive, profile)
    device.state.artifact("launch-pose.json", pose)
    if (
        not _launch_pose(pose)
        or pose["Gear"] != 1
        or pose["SpeedMetersPerSecond"] > 0.55
        or pose["AccelInput"]
        or pose["BrakeInput"]
    ):
        raise RuntimeError("道路傳送後位置、朝向、檔位或車速不符；未送出油門")
    # Fast travel lands beyond the gate, already aligned with the straight.
    # No timed driving maneuver is needed, regardless of the current gear ratios.
    for target in range(2, gear + 1):
        device.tap("E")
        end = time.monotonic() + 1.6
        while (pose := _frame(device, receive, profile))["Gear"] != target:
            if time.monotonic() >= end:
                raise RuntimeError(f"無法切入 {target} 檔，請核對手排設定與升檔按鍵")
    device.staged_timestamp = pose.get("TimestampMS")


def _fresh_launch(device, receive, profile, gear):
    previous = getattr(device, "staged_timestamp", None)
    advancing = 0
    deadline = time.monotonic() + 1
    while time.monotonic() < deadline:
        start = _frame(device, receive, profile)
        if (
            not _launch_pose(start)
            or start["Gear"] != gear
            or start["SpeedMetersPerSecond"] > 0.65
            or start["AccelInput"]
            or start["BrakeInput"]
        ):
            raise RuntimeError(f"{gear} 檔靜止起跑條件未成立")
        timestamp = start["TimestampMS"]
        if previous is not None:
            delta = (timestamp - previous) & 0xFFFFFFFF
            if delta > 0x80000000:
                raise RuntimeError("起跑遙測時間倒退")
            if delta:
                advancing += 1
                if advancing >= 2:
                    return start
        previous = timestamp
    raise RuntimeError("起跑遙測時間未前進")


def _prepare_launch(device, receive, profile, gear, frames):
    """Hold e-brake + throttle until fresh telemetry shows a stationary RPM plateau.

    FH6's Difficulty > Launch Control help specifies this freeroam sequence.
    A plateau is observable evidence, not a telemetry Launch-Control-enabled flag.
    The caller owns release/stop cleanup, including cancellation and timeouts.
    """
    device.log(f"{gear} 檔起跑預備：按住手剎車，確認後拉轉")
    device.hold("SPACE")
    began = time.monotonic()
    throttle_at = None
    window = deque()
    previous = None
    launch_gear = gear
    while time.monotonic() - began < 6:
        f = _frame(device, receive, profile)
        frames.append(f)
        if (
            not _launch_pose(f)
            or f["SpeedMetersPerSecond"] > 0.65
            or f["BrakeInput"]
            or f.get("ClutchInput", 0)
        ):
            raise RuntimeError("起跑預備的位置、檔位或踏板狀態改變；已取消起跑")
        if f["Gear"] != launch_gear:
            # FH6 can force and lock first gear while Launch Control is armed.
            # Accept that transition once; shifting must wait for e-brake release.
            if (
                throttle_at is None
                or launch_gear == 1
                or f["Gear"] != 1
                or f.get("HandBrakeInput", 0) < 250
            ):
                raise RuntimeError("起跑預備檔位意外改變；已取消起跑")
            launch_gear = 1
            device.log(f"發射控制鎖定一檔，釋放手剎車後再切入 {gear} 檔量測")
            window.clear()
            continue
        now = time.monotonic()
        if throttle_at is None:
            if f.get("HandBrakeInput", 0) >= 250:
                device.hold("W")
                throttle_at = now
            elif now - began > 1.5:
                raise RuntimeError("未收到手剎車輸入，請核對 Space 綁定；未送出油門")
            continue
        if f.get("HandBrakeInput", 0) < 250:
            raise RuntimeError("起跑預備期間手剎車提前放開")
        if f["AccelInput"] < 250:
            if now - throttle_at > 1:
                raise RuntimeError("起跑預備未收到全油門輸入")
            continue
        timestamp = f["TimestampMS"]
        if timestamp == previous:
            continue
        previous = timestamp
        rpm = f["CurrentEngineRpm"]
        if not f["EngineIdleRpm"] + 300 < rpm < f["EngineMaxRpm"] * 0.85:
            window.clear()
            continue
        window.append((timestamp, rpm))
        while window and ((timestamp - window[0][0]) & 0xFFFFFFFF) > 800:
            window.popleft()
        if len(window) < 8 or ((timestamp - window[0][0]) & 0xFFFFFFFF) < 600:
            continue
        rpms = [item[1] for item in window]
        if max(rpms) - min(rpms) <= max(80, rpm * 0.02):
            device.log(f"起跑轉速已穩定於 {rpm:.0f} rpm，釋放手剎車")
            device.release("SPACE")
            return f
    raise RuntimeError("起跑轉速未穩定；請確認遊戲已開啟發射控制，已取消起跑")


def _launch_gear(device, receive, profile, gear, start, prepared, frames):
    """Confirm release, then upshift out of LC's first-gear lock before sampling."""
    target = prepared["Gear"]
    deadline = time.monotonic() + 0.7
    released_at = None
    shift_at = None
    retried = False
    while True:
        f = _frame(device, receive, profile)
        frames.append(f)
        yaw_delta = math.remainder(f["Yaw"] - start["Yaw"], math.tau)
        if (
            abs(f["PositionX"] - start["PositionX"]) > 11
            or abs(yaw_delta) > 0.24
            or abs(f["PositionZ"] - start["PositionZ"]) > 40
            or f["BrakeInput"]
            or f.get("ClutchInput", 0)
        ):
            raise RuntimeError("起跑入檔期間車輛偏離走廊或踏板狀態改變")
        if f["HandBrakeInput"]:
            if time.monotonic() >= deadline:
                raise RuntimeError("起跑後手剎車未釋放")
            continue
        if released_at is None:
            released_at = time.monotonic()
            deadline = released_at + 2.5
        # FH6 reports N=11 briefly during a manual upshift.
        allowed_gears = (target,) if shift_at is None else (target - 1, 11, target)
        if f["Gear"] not in allowed_gears:
            raise RuntimeError("起跑入檔期間檔位意外改變")
        if f["Gear"] == target:
            if target == gear:
                device.log(f"已確認 {gear} 檔，開始正式量測")
                return
            # An upshift immediately on e-brake release can be ignored by LC.
            # Wait for actual motion, not a fixed launch delay.
            if target == 1 and f["SpeedMetersPerSecond"] < 3:
                if time.monotonic() >= deadline:
                    raise RuntimeError("發射控制釋放後車輛未開始移動")
                continue
            target += 1
            device.tap("E")
            shift_at = time.monotonic()
            deadline = shift_at + 1.6
            retried = False
        elif time.monotonic() >= deadline:
            raise RuntimeError(f"釋放手剎車後無法切入 {target} 檔")
        elif (
            f["Gear"] == target - 1
            and not retried
            and time.monotonic() - shift_at >= 0.45
        ):
            # Only resend while fresh telemetry still confirms the previous gear.
            retried = True
            device.tap("E")


def _sweep(device, receive, profile, gear=3, attempt=1):
    start = _fresh_launch(device, receive, profile, gear)
    began = time.monotonic()
    last_steer = began
    samples = []
    redline_since = None
    reason = "timeout"
    distance = 0
    launch_frames, driving_frames = [], []
    failure = None
    try:
        prepared = _prepare_launch(device, receive, profile, gear, launch_frames)
        _launch_gear(device, receive, profile, gear, start, prepared, launch_frames)
        began = last_steer = time.monotonic()
        while time.monotonic() - began < 45:
            f = _frame(device, receive, profile)
            driving_frames.append(f)
            # Do not qualify pre-release packets buffered by the telemetry stream.
            if f["HandBrakeInput"]:
                if time.monotonic() - began > 0.7:
                    raise RuntimeError("起跑後手剎車未釋放")
                continue
            samples.append({dst: f[src] for dst, src in CHANNELS.items()})
            if f["Gear"] != gear:
                raise RuntimeError("量測期間檔位改變")
            if time.monotonic() - began > 0.7 and f["AccelInput"] < 250:
                raise RuntimeError("遊戲未持續接受全油門")
            x_error = start["PositionX"] - f["PositionX"]
            yaw_delta = math.remainder(f["Yaw"] - start["Yaw"], math.tau)
            if abs(x_error) > 11 or abs(yaw_delta) > 0.24:
                raise RuntimeError(
                    f"車輛偏離直線測試走廊：橫向 {x_error:.2f} m / 11 m，"
                    f"朝向 {math.degrees(yaw_delta):.1f}° / 13.8°"
                )
            distance = abs(f["PositionZ"] - start["PositionZ"])
            if distance > 540:
                reason = "distance"
                break
            if f["CurrentEngineRpm"] >= f["EngineMaxRpm"] * 0.97:
                if redline_since is None:
                    redline_since = time.monotonic()
                elif time.monotonic() - redline_since >= 1:
                    reason = "redline"
                    break
            else:
                redline_since = None
            if f["SpeedMetersPerSecond"] > 5 and time.monotonic() - last_steer > 0.45:
                target = math.atan2(max(-0.07, min(0.07, x_error * 0.013)), -1)
                err = math.remainder(target - f["Yaw"], math.tau)
                if abs(err) > 0.024:
                    key = "D" if err > 0 else "A"
                    try:
                        device.hold(key)
                        device.wait(0.05)
                    finally:
                        device.release(key)
                    last_steer = time.monotonic()
    except (Exception, KeyboardInterrupt) as exc:
        failure = str(exc) or type(exc).__name__
        raise
    finally:
        cleanup_failure = None
        for key in ("W", "SPACE"):
            try:
                device.release(key)
            except (Exception, KeyboardInterrupt) as exc:
                if cleanup_failure is None:
                    cleanup_failure = exc
                try:
                    device.release(key)
                except (Exception, KeyboardInterrupt):
                    pass  # Still attempt the remaining cleanup steps.
        stop_failure = None
        try:
            _stop_car(device, receive, profile)
        except (Exception, KeyboardInterrupt) as exc:
            stop_failure = str(exc) or type(exc).__name__
            if cleanup_failure is None:
                cleanup_failure = exc
        cleanup_error = (
            str(cleanup_failure) or type(cleanup_failure).__name__
            if cleanup_failure is not None
            else None
        )
        try:
            # Persist only after releasing driving inputs; no disk I/O in the loop.
            device.state.artifact(
                f"driving-{attempt}.json",
                dict(
                    gear=gear,
                    launch=launch_frames,
                    driving=driving_frames,
                    samples=samples,
                    stopReason="error" if failure or cleanup_error else reason,
                    distanceMeters=distance,
                    error=failure or cleanup_error,
                    cleanupError=cleanup_error,
                    stopError=stop_failure,
                ),
            )
            if failure or cleanup_error:
                try:
                    device.capture("measurement-failed")
                except Exception:
                    pass  # Loss of foreground must not replace the original error.
        except Exception:
            if failure is None and cleanup_failure is None:
                raise
        if failure is None and cleanup_failure is not None:
            raise cleanup_failure
    return samples, {"gear": gear, "stopReason": reason, "distanceMeters": distance}


def _retry_gear(gear, report, readiness, maximum):
    if report["stopReason"] == "distance" and not readiness["highRpmCoverage"]:
        return gear - 1 if gear > 2 else None
    if (
        readiness["guidance"] == "duration-insufficient"
        and readiness["highRpmCoverage"]
    ):
        return gear + 1 if gear < maximum else None
    return None


def measure_and_return(device, profile):
    if (
        profile.get("isElectric")
        or profile.get("adjustability", {}).get("gears", 0) < 3
    ):
        raise ValueError("三檔引擎量測需要可切入三檔的燃油車")
    gear = 3
    tried = set()
    maximum = min(6, profile["adjustability"]["gears"])
    for attempt in range(1, 4):
        tried.add(gear)
        device.log(f"前往嘉年華一公里，第 {attempt} 趟使用 {gear} 檔")
        leave_garage(device)
        await_driving_hud(device)
        origin = _await_world(device, profile)
        travel_to_strip(device, origin)
        _await_world(device, profile, spawn=True)
        await_driving_hud(device)
        device.log("已直接到達起跑道路，正在以遙測核對位置與朝向")
        with telemetry(device.port) as receive:
            _stage(device, receive, profile, gear)
        device.capture(f"{gear}檔起跑位置")
        device.log(f"{gear} 檔已確認，開始直線量測")
        with telemetry(device.port) as receive:
            samples, report = _sweep(device, receive, profile, gear, attempt)
        device.state.artifact(f"sweep-{attempt}.json", {**report, "samples": samples})
        result = request(
            device,
            "/api/tuning/engine-batch",
            {
                "schemaVersion": "engine-batch/v1",
                "carId": str(profile["carId"]),
                "connected": True,
                "nowMs": int(time.monotonic() * 1000),
                "samples": samples,
            },
        )
        device.state.artifact(f"engine-batch-{attempt}.json", result)
        acceptance = result["readiness"]
        if acceptance["ready"] and result["readySnapshot"]:
            device.state.artifact("samples.json", samples)
            device.state.artifact("engine-batch.json", result)
            device.log(
                f"{gear} 檔量測完成，有效 {acceptance['acceptedMs'] / 1000:.3f} 秒，涵蓋 {acceptance['binCount']} 個轉速區間"
            )
            return_to_garage(device)
            return samples, result["readySnapshot"]
        next_gear = _retry_gear(gear, report, acceptance, maximum)
        if next_gear is None or next_gear in tried or attempt == 3:
            raise RuntimeError(f"量測未達 Rust 資格標準：{acceptance['guidance']}")
        device.log(
            f"{acceptance['guidance']}：{report['stopReason']}，改用 {next_gear} 檔重新量測"
        )
        # Returning via the garage separates the player icon from the target,
        # so the repeated map selection cannot snap back to the current car.
        return_to_garage(device)
        gear = next_gear
    raise RuntimeError("量測重試次數已用完")
