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
    reg.observe("hot", &frame(1, 1, 3, 100));
    reg.observe("hot", &frame(1, 1, 4, 200));
    for ord in 0..80 {
        // Interleave active car observations so LRU keeps "hot" while bounding total entries.
        if ord % 10 == 0 {
            reg.observe("hot", &frame(1, 1, 4, 300 + ord as u64 * 100));
        }
        let _ = reg.observe(&ord.to_string(), &json!({}));
    }
    assert_eq!(reg.gate_count(), DynoQualityGateRegistry::MAX_GATES);
    assert_eq!(
        reg.milliseconds_since_gear_change("hot", Some(8000.0)),
        Some(7800.0)
    );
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

#[test]
fn dirty_profile_survives_clean_flood_and_eviction_handoff_to_disk() {
    let dir = tempfile::tempdir().unwrap();
    let app = App::new(dir.path()).unwrap();
    let cfg = json!({"race_recording": true, "dyno_recording": true});
    app.config
        .handle("POST", "/api/settings", &cfg)
        .unwrap()
        .unwrap();
    let flush = || app.config.save_car_params("probe", &json!({})).unwrap();
    let cars_dir = dir.path().join("car_params");

    // Populate small lexical ordinal "100" with a real dyno update within the 5s save throttle.
    app.process(frame(100, 1, 4, 100));
    flush();
    app.process(frame(100, 1, 4, 116));
    app.process(frame(100, 1, 4, 700));
    assert!(!cars_dir.join("100.json").exists());

    // Flood with 30 clean cars (> MAX_CACHED_PROFILES); dirty "100" must not be evicted by clean entries.
    for b in 0..3 {
        let range = (2000 + b * 10)..(2010 + b * 10);
        range.clone().for_each(|o| app.process(frame(o, 1, 3, 200)));
        flush();
        range.for_each(|o| app.process(frame(o, 1, 3, 216)));
    }
    let after_clean = app.config.profiles.lock().unwrap().clone();
    assert!(after_clean.len() <= MAX_CACHED_PROFILES);
    assert!(after_clean.contains_key("100"));

    // Saturate cache with 25 dirty cars sequentially (mirroring car switches) so "100" is evicted and handed off to persistence.
    for o in 1001..=1025 {
        app.process(frame(o, 1, 4, 300));
        flush();
        app.process(frame(o, 1, 4, 316));
        app.process(frame(o, 1, 4, 900));
    }
    let cached = app.config.profiles.lock().unwrap().clone();
    assert!(cached.len() <= MAX_CACHED_PROFILES);
    assert!(
        !cached.contains_key("100"),
        "expected 100 to be evicted; cached={:?}",
        cached.keys().collect::<Vec<_>>()
    );

    // Even before shutdown, car_params("100") must expose the pending/persisted dyno data.
    let read_back = app.config.car_params("100").unwrap();
    assert!(read_back["dyno_curve"]["4000"]["hp"].as_f64().is_some());

    app.shutdown();
    for o in [100].into_iter().chain(1001..=1025) {
        let saved: Value = serde_json::from_str(
            &std::fs::read_to_string(cars_dir.join(format!("{o}.json"))).unwrap(),
        )
        .unwrap();
        assert!(
            saved["dyno_curve"]["4000"]["hp"].as_f64().is_some(),
            "missing dyno curve for car {o}"
        );
    }
}

#[test]
fn existing_disk_profile_retains_dyno_updates_across_cache_eviction() {
    let dir = tempfile::tempdir().unwrap();
    {
        let seed_app = App::new(dir.path()).unwrap();
        seed_app
            .config
            .save_car_params("200", &json!({"drivetrain": "RWD", "dyno_curve": {}}))
            .unwrap();
        for o in 300..325 {
            seed_app
                .config
                .save_car_params(
                    &o.to_string(),
                    &json!({"drivetrain": "AWD", "dyno_curve": {}}),
                )
                .unwrap();
        }
    }

    let app = App::new(dir.path()).unwrap();
    let cfg = json!({"race_recording": true, "dyno_recording": true});
    app.config
        .handle("POST", "/api/settings", &cfg)
        .unwrap()
        .unwrap();
    let flush = || app.config.save_car_params("probe", &json!({})).unwrap();
    let cars_dir = dir.path().join("car_params");

    // Load existing car "200" (lexically before "300"..) from disk and collect a steady-state dyno update.
    app.process(frame(200, 1, 4, 100));
    flush();
    app.process(frame(200, 1, 4, 116));
    app.process(frame(200, 1, 4, 700));
    let on_disk_before: Value =
        serde_json::from_str(&std::fs::read_to_string(cars_dir.join("200.json")).unwrap()).unwrap();
    assert!(on_disk_before["dyno_curve"].as_object().unwrap().is_empty());

    // Load and dirty 25 pre-existing disk cars sequentially to force "200" out of the cache.
    for o in 300..325 {
        app.process(frame(o, 1, 4, 200));
        flush();
        app.process(frame(o, 1, 4, 216));
        app.process(frame(o, 1, 4, 800));
    }
    let cached = app.config.profiles.lock().unwrap().clone();
    assert!(cached.len() <= MAX_CACHED_PROFILES);
    assert!(
        !cached.contains_key("200"),
        "expected 200 to be evicted; cached={:?}",
        cached.keys().collect::<Vec<_>>()
    );

    // Read-back before shutdown must still show the updated dyno curve and preserved drivetrain.
    let live_read = app.config.car_params("200").unwrap();
    assert_eq!(live_read["drivetrain"], "RWD");
    assert!(live_read["dyno_curve"]["4000"]["hp"].as_f64().is_some());

    app.shutdown();
    let on_disk_after: Value =
        serde_json::from_str(&std::fs::read_to_string(cars_dir.join("200.json")).unwrap()).unwrap();
    assert_eq!(on_disk_after["drivetrain"], "RWD");
    assert!(on_disk_after["dyno_curve"]["4000"]["hp"].as_f64().is_some());
}
