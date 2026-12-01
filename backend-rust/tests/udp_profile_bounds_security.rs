use fh6_backend::app::{App, MAX_CACHED_PROFILES};
use fh6_backend::telemetry::DynoQualityGateRegistry;
use serde_json::{json, Value};

fn frame(ord: i64, race: i64, gear: i64, ts: u64) -> Value {
    json!({
        "CarOrdinal": ord, "IsRaceOn": race, "Gear": gear, "TimestampMS": ts,
        "AccelInput": 255, "ClutchInput": 0, "BrakeInput": 0, "HandBrakeInput": 0,
        "CurrentEngineRpm": 4000.0, "PowerWatts": 220_000.0, "TorqueNewtons": 380.0,
        "TireSlipRatio": [0.0, 0.0, 0.0, 0.0]
    })
}

#[test]
fn dyno_registry_caps_tracked_vehicles() {
    let mut reg = DynoQualityGateRegistry::default();
    (0..80).for_each(|ord| _ = reg.observe(&ord.to_string(), &json!({})));
    assert_eq!(reg.gate_count(), DynoQualityGateRegistry::MAX_GATES);
}

#[test]
fn udp_car_ordinal_flood_bounds_cache_and_blocks_junk_disk_files() {
    let dir = tempfile::tempdir().unwrap();
    let app = App::new(dir.path()).unwrap();
    let cfg = json!({"race_recording": true, "dyno_recording": true});
    app.config
        .handle("POST", "/api/settings", &cfg)
        .unwrap()
        .unwrap();
    let flush = || app.config.save_car_params("probe", &json!({})).unwrap();
    (2000..2010).for_each(|o| app.process(frame(o, 0, 3, 100)));
    flush();
    (2000..2010).for_each(|o| app.process(frame(o, 0, 3, 116)));
    assert_eq!(app.config.profiles.lock().unwrap().len(), 1);
    for b in 0..4 {
        let range = (1000 + b * 10)..(1010 + b * 10);
        range.clone().for_each(|o| app.process(frame(o, 1, 3, 200)));
        flush();
        range.for_each(|o| app.process(frame(o, 1, 3, 216)));
    }
    let cached = app.config.profiles.lock().unwrap().clone();
    assert!(cached.len() <= MAX_CACHED_PROFILES && cached.contains_key("1039"));
    app.process(frame(900_999, 1, 4, 1000));
    flush();
    app.process(frame(900_999, 1, 4, 1016));
    app.process(frame(900_999, 1, 4, 1600));
    app.shutdown();
    let cars_dir = dir.path().join("car_params");
    assert!(cars_dir.join("900999.json").is_file());
    let n = std::fs::read_dir(&cars_dir)
        .unwrap()
        .filter_map(Result::ok)
        .filter(|e| e.path().extension() == Some("json".as_ref()))
        .count();
    assert_eq!(n, 2);
}
