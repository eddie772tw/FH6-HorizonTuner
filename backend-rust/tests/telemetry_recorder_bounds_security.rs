use fh6_backend::telemetry::{DragRecorder, RaceRecorder, RaceRecorderConfig, RecorderCommand};
use serde_json::{json, Value};

fn rf(rt: f64, ts: u64) -> Value {
    json!({"CurrentRaceTime": rt, "LapNumber": 0, "TimestampMS": ts, "CarOrdinal": 1})
}
fn df(ts: f64, spd: f64) -> Value {
    json!({"TimestampMS": ts, "SpeedMetersPerSecond": spd, "Gear": 1, "AccelInput": 255})
}

#[test]
fn race_recorder_bounds_skipped_frames_and_settings() {
    assert_eq!(RaceRecorder::MAX_SAMPLES, 200_000);
    let mut cfg = RaceRecorderConfig {
        max_samples: usize::MAX,
        ..Default::default()
    };
    cfg.downsample_interval_ms = -5.0;
    let mut r = RaceRecorder::new_with_context(cfg, json!({"race_recording": true}), json!({}));
    r.update_settings(&json!({"max_samples": u64::MAX, "downsample_interval": 0.1}));
    r.update_settings(&json!({"max_samples": 2}));
    r.update_settings(&json!({"max_samples": 0, "downsample_interval": -1.0}));
    r.update_settings(&json!({"downsample_interval": 1e308}));
    r.record_at(&rf(1.0, 100), 10.0);
    r.record_at(&rf(0.0, 150), 10.1);
    assert_eq!(r.status().total_count, 1);
    r.record_at(&rf(0.0, 200), 10.2);
    assert_eq!(r.status().total_count, 2);
    r.record_at(&rf(0.0, 300), 10.3);
    assert!(!r.status().is_recording);
    assert!(r.drain_commands().iter().any(|c| matches!(
        c,
        RecorderCommand::Finalize { metadata, .. }
            if metadata["endReason"] == "sample-limit"
                && metadata["capturedSamples"] == 2
                && metadata["sampleIntervalSeconds"] == 0.1
    )));
}

#[test]
fn drag_recorder_rejects_bad_timestamps_and_caps_samples() {
    let mut r = DragRecorder::default();
    r.prepare();
    r.record(&json!({"SpeedMetersPerSecond": 0, "Gear": 1, "AccelInput": 255}));
    r.record(&df(-10.0, 0.0));
    assert_eq!(r.status(), "waiting");
    r.record(&df(1000.0, 0.0));
    assert_eq!(r.status(), "recording");
    for t in [f64::NAN, -1.0, 1000.0, 900.0] {
        r.record(&df(t, 5.0));
    }
    r.record(&df(1050.0, -1.0));
    assert_eq!(r.point_count(), 1);
    for i in 1..=DragRecorder::MAX_SAMPLES {
        r.record(&df(1000.0 + i as f64, 10.0 + i as f64 * 0.001));
    }
    assert_eq!(r.status(), "finished");
    assert_eq!(r.point_count(), DragRecorder::MAX_SAMPLES);
    assert!(r.analysis().get("error").is_none());
}

#[test]
fn drag_recorder_keeps_elapsed_time_across_rollover_and_resets_when_rearmed() {
    let mut recorder = DragRecorder::default();
    recorder.max_recording_time = 0.5;
    recorder.prepare();

    let start = f64::from(u32::MAX - 499);
    recorder.record(&df(start, 0.0));
    recorder.record(&df(start - 1.0, 5.0));
    recorder.record(&df(0.0, 12.0));
    assert_eq!(recorder.point_count(), 2);
    assert_eq!(recorder.status(), "recording");
    recorder.record(&df(100.0, 18.0));
    assert_eq!(recorder.point_count(), 3);
    assert_eq!(recorder.status(), "finished");

    recorder.prepare();
    recorder.record(&json!({"TimestampMS": 5, "Gear": 1, "AccelInput": 255}));
    assert_eq!(recorder.status(), "waiting");
    recorder.record(&df(5.0, 0.0));
    assert_eq!(recorder.point_count(), 1);
    assert_eq!(recorder.status(), "recording");
}
