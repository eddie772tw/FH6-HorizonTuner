use fh6_backend::road::{RoadService, RoadStore};
use serde_json::{json, Value};
fn frame(ms: f64, ord: i64, rt: f64) -> Value {
    json!({"TimestampMS":ms,"IsRaceOn":1,"CurrentRaceTime":rt,"CarOrdinal":ord,"CarPerformanceIndex":700,"DrivetrainType":1,"CarClass":3,"SpeedMetersPerSecond":20.0})
}
fn setup_run(a: f64, b: f64) -> (tempfile::TempDir, RoadService, String) {
    let d = tempfile::tempdir().unwrap();
    let db = fh6_backend::telemetry::TelemetryStore::new(&d.path().join("t.sqlite")).unwrap();
    let store = RoadStore::new(d.path().join("r.sqlite").to_string_lossy()).unwrap();
    let mut svc = RoadService::new(std::sync::Arc::new(db), store);
    svc.observe(&frame(a, 42, 0.1));
    svc.observe(&frame(b, 42, 0.2));
    let wf = svc.create(json!({"identity":{"ordinal":42,"performanceIndex":700,"drivetrain":1},"carName":"Test","event":{"name":"Road","format":"sprint","driverAssists":"unchanged","conditions":"unchanged"}})).unwrap();
    let id = wf["id"].as_str().unwrap().to_owned();
    let s = svc.store.list(Some(&id), Some("setup"), false).unwrap();
    let req = json!({"setupId":s[0]["id"],"settingsConfirmed":true});
    svc.start_run(&id, &req).unwrap();
    (d, svc, id)
}
#[test]
fn road_service_rejects_bad_and_replayed_timestamps_and_enforces_sample_limit() {
    assert_eq!(RoadService::MAX_RUN_SAMPLES, 200_000);
    assert_eq!(RoadService::MAX_PENDING_SAMPLES, 512);
    let (_d, mut svc, wf) = setup_run(100.0, 200.0);
    for n in [0, usize::MAX, 3] {
        svc.set_max_run_samples(n);
    }
    for ms in [f64::NAN, -1.0, 1.5, 4_294_967_296.0, 200.0, 100.0] {
        svc.observe(&frame(ms, 42, 0.3));
    }
    svc.observe(&frame(150.0, 99, 0.3));
    svc.observe(&frame(250.0, 42, f64::NAN));
    assert!(svc.live()["activeRun"].is_object());
    assert_eq!(svc.live()["sampleCount"], 0);
    for ts in [300.0, 400.0, 500.0, 600.0] {
        svc.observe(&frame(ts, 42, ts / 1000.0));
    }
    assert!(svc.live()["activeRun"].is_null());
    assert_eq!(svc.live()["sampleCount"], 3);
    assert_eq!(svc.pending_len(), 0);
    svc.shutdown();
    let sums = svc.store.list(Some(&wf), Some("summary"), false).unwrap();
    assert_eq!(sums[0]["recording"]["endReason"], "sample-limit");
    assert_eq!(sums[0]["observations"]["sampleCount"], 3);
}
#[test]
fn road_service_auto_flushes_pending_and_handles_rollover_and_idle_reset() {
    let (_d, mut svc, _wf) = setup_run(f64::from(u32::MAX - 3), f64::from(u32::MAX - 2));
    for i in 0..517 {
        svc.observe(&frame(f64::from((u32::MAX - 1).wrapping_add(i)), 42, 0.1));
    }
    assert!(svc.pending_len() < RoadService::MAX_PENDING_SAMPLES);
    assert_eq!(svc.live()["sampleCount"], 517);
    svc.stop().unwrap();
    svc.observe(&frame(100.0, 42, 0.0));
    svc.observe(&frame(200.0, 42, 0.1));
    assert_eq!(svc.live()["fresh"], true);
}
