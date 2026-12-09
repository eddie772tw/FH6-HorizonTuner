use fh6_backend::road::RoadService;
use fh6_backend::road::{
    capture_sample, local_comparison, summarize_laps, summarize_road_observations, RoadStore,
};
use fh6_backend::telemetry::TelemetryStore;
use serde_json::{json, Value};
use std::sync::Arc;

fn point(ms: i64, lap: i64, current: f64) -> Value {
    json!({"TimestampMS":ms,"IsRaceOn":1,"LapNumber":lap,"CurrentLap":current,"LastLap":0,"SpeedMetersPerSecond":20.0,"PositionX":ms as f64 * 0.02,"PositionY":0.0,"PositionZ":0.0,"TireTemp":[185.0,null,140.0,240.0],"SuspTravel":[0.96,0.3,0.2,0.3],"TireSlipAngle":[0.2,0.2,0.05,0.05],"TireSlipRatio":[0.1,0.1,0.1,0.1],"AccelerationX":4.5})
}
#[test]
fn road_summaries_and_spatial_matching_ignore_unreliable_race_flag() {
    let enabled: Vec<_> = (0..30).map(|i| point(i * 100, 0, i as f64 * 0.1)).collect();
    let mut disabled = enabled.clone();
    for frame in &mut disabled {
        frame["IsRaceOn"] = json!(0);
    }
    assert_eq!(
        summarize_road_observations(&disabled),
        summarize_road_observations(&enabled)
    );
    assert_eq!(summarize_laps(&disabled), summarize_laps(&enabled));
    assert_eq!(
        local_comparison(&enabled, &disabled, true),
        local_comparison(&enabled, &enabled, true)
    );
}

#[test]
fn analysis_and_lap_summary_keep_python_wire_shape() {
    let fixture: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/road_observation_contract.json"
    ))
    .unwrap();
    let points = fixture["points"].as_array().unwrap().clone();
    let summary = summarize_road_observations(&points);
    assert_eq!(summary["methodVersion"], "road-observations/v1");
    assert_eq!(summary["sampleCount"], 6);
    assert!((summary["quality"]["observedSeconds"].as_f64().unwrap() - 0.4).abs() < 1e-9);
    assert!((summary["quality"]["gapSeconds"].as_f64().unwrap() - 0.8).abs() < 1e-9);
    assert_eq!(summary["wheels"]["FL"]["startTemperatureC"], 85.0);
    assert!((summary["laps"][0]["observedSeconds"].as_f64().unwrap() - 0.4).abs() < 1e-9);
    assert_eq!(summarize_laps(&points)[0]["complete"], false);
}

#[test]
fn road_distributions_keep_weighted_mean_percentiles_and_short_wheels() {
    let points: Vec<_> = (0..4)
        .map(|i| {
            json!({
                "TimestampMS": i * 100,
                "IsRaceOn": 1,
                "SpeedMetersPerSecond": (i + 1) as f64 * 10.0,
                "TireTemp": if i == 0 { json!([185.0]) } else { json!([null]) },
                "TireSlipRatio": [1.2],
                "NormalizedSuspensionTravel": [0.96],
                "TireSlipAngle": [-1.5]
            })
        })
        .collect();
    let summary = summarize_road_observations(&points);
    let speed = &summary["channels"]["SpeedMetersPerSecond"];
    assert!((speed["observedSeconds"].as_f64().unwrap() - 0.3).abs() < 1e-12);
    assert!((speed["mean"].as_f64().unwrap() - 20.0).abs() < 1e-12);
    assert_eq!(speed["p05"], 10.0);
    assert_eq!(speed["p50"], 20.0);
    assert_eq!(speed["p95"], 30.0);

    let front_left = &summary["wheels"]["FL"];
    assert_eq!(front_left["startTemperatureC"], 85.0);
    assert_eq!(front_left["temperatureC"]["observedSeconds"], 0.1);
    assert_eq!(front_left["normalizedRatio"]["p50"], 1.2);
    assert_eq!(front_left["nearCompression"]["count"], 1);
    assert_eq!(front_left["nearExtension"]["count"], 0);
    assert_eq!(summary["wheels"]["FR"]["temperatureC"]["mean"], Value::Null);
}

#[test]
fn capture_sample_declares_missing_channels_and_zero_fills_fixed_vectors() {
    let sample = capture_sample(&json!({"TimestampMS":100,"WheelRotationSpeed":[0,null,2,3]}));
    assert_eq!(sample["timestampMS"], 100);
    assert_eq!(sample["powerWatts"], Value::Null);
    assert_eq!(sample["angularVelocity"], json!([null, null, null]));
    assert_eq!(sample["wheelRotationSpeed"], json!([0, null, 2, 3]));
    let missing = sample["missingChannels"].as_array().unwrap();
    assert!(missing.iter().any(|x| x == "PowerWatts"));
    assert!(missing.iter().any(|x| x == "WheelRotationSpeed.1"));
    assert!(!missing.iter().any(|x| x == "WheelRotationSpeed.0"));
}

#[test]
fn road_store_preserves_append_only_schema_and_atomic_batch() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("road.sqlite");
    let store = RoadStore::new(path.to_string_lossy()).unwrap();
    let mut first =
        RoadStore::document("setup", "workflow", &json!({"label":"A"}), Some("setup-a"));
    // CI exposed a one-ULP change when reloading this timestamp through JSON.
    // Immutable Road documents require exact round trips, including f64 values.
    first["createdAt"] = json!(1790061494.4082587_f64);
    store.append_documents(&[first.clone()]).unwrap();
    assert_eq!(
        store
            .get("setup-a", Some("setup"), Some("workflow"))
            .unwrap(),
        first
    );
    assert_eq!(
        store
            .list(Some("workflow"), Some("setup"), false)
            .unwrap()
            .len(),
        1
    );
    let duplicate =
        RoadStore::document("setup", "workflow", &json!({"label":"B"}), Some("setup-a"));
    assert!(store.append_documents(&[duplicate]).is_err());
    assert_eq!(
        store.list(Some("workflow"), Some("setup"), false).unwrap()[0]["label"],
        "A"
    );
}

#[test]
fn local_match_requires_spatially_compatible_driving_points() {
    let a: Vec<_> = (0..30).map(|i| point(i * 100, 0, i as f64 * 0.1)).collect();
    let b: Vec<_> = a
        .iter()
        .map(|p| {
            let mut x = p.clone();
            x["TireSlipAngle"] = json!([0.3, 0.3, 0.15, 0.15]);
            x
        })
        .collect();
    let report = local_comparison(&a, &b, true);
    assert_eq!(report["routeStatus"], "compatible");
    assert!(report["matchedLocations"].as_u64().unwrap_or(0) >= 20);
}

#[test]
fn local_match_keeps_available_short_temperature_arrays() {
    let a: Vec<_> = (0..30)
        .map(|i| {
            let mut p = point(i * 100, 0, i as f64 * 0.1);
            p["AccelInput"] = json!(100);
            p["BrakeInput"] = json!(0);
            p["SteerInput"] = json!(0);
            p["TireTemp"] = json!([185.0]);
            p
        })
        .collect();
    let b: Vec<_> = a
        .iter()
        .map(|p| {
            let mut p = p.clone();
            p["TireTemp"] = json!([203.0]);
            p
        })
        .collect();

    let report = local_comparison(&a, &b, true);
    assert_eq!(report["routeStatus"], "compatible");
    assert_eq!(report["matchedDrivingConditions"], 29);
    let temperature_changes = report["segments"][0]["meanTemperatureChangeC"]
        .as_array()
        .unwrap();
    assert_eq!(temperature_changes[0], 10.0);
    assert!(temperature_changes[1..].iter().all(Value::is_null));
}

#[test]
fn road_service_lifecycle_uses_batched_telemetry_and_persists_summary() {
    let temp = tempfile::tempdir().unwrap();
    let telemetry_path = temp.path().join("telemetry.sqlite");
    let road_path = temp.path().join("road.sqlite");
    let telemetry = Arc::new(TelemetryStore::new(&telemetry_path).unwrap());
    let store = RoadStore::new(road_path.to_string_lossy()).unwrap();
    let mut service = RoadService::new(telemetry, store);
    let first = json!({"TimestampMS":100,"IsRaceOn":1,"CurrentRaceTime":0.1,"CarOrdinal":42,"CarPerformanceIndex":700,"DrivetrainType":1,"CarClass":3,"SpeedMetersPerSecond":20.0,"LapNumber":0,"CurrentLap":0.1,"TireTemp":[185,185,185,185]});
    let second = json!({"TimestampMS":200,"IsRaceOn":1,"CurrentRaceTime":0.2,"CarOrdinal":42,"CarPerformanceIndex":700,"DrivetrainType":1,"CarClass":3,"SpeedMetersPerSecond":20.0,"LapNumber":0,"CurrentLap":0.2,"TireTemp":[185,185,185,185]});
    service.observe(&first);
    service.observe(&second);
    let workflow = service.create(json!({"identity":{"ordinal":42,"performanceIndex":700,"drivetrain":1},"carName":"Test","event":{"name":"Road","format":"sprint","driverAssists":"unknown","conditions":"unknown"}})).unwrap();
    let setup = service
        .store
        .list(Some(workflow["id"].as_str().unwrap()), Some("setup"), false)
        .unwrap()
        .remove(0);
    // Setup persistence may take long enough for the initial frames to go stale.
    service.observe(&json!({
        "TimestampMS": 300, "IsRaceOn": 1, "CurrentRaceTime": 0.3, "CarOrdinal": 42,
        "CarPerformanceIndex": 700, "DrivetrainType": 1, "CarClass": 3,
        "SpeedMetersPerSecond": 20.0, "LapNumber": 0, "CurrentLap": 0.3,
        "TireTemp": [185, 185, 185, 185]
    }));
    service.observe(&json!({
        "TimestampMS": 400, "IsRaceOn": 1, "CurrentRaceTime": 0.4, "CarOrdinal": 42,
        "CarPerformanceIndex": 700, "DrivetrainType": 1, "CarClass": 3,
        "SpeedMetersPerSecond": 20.0, "LapNumber": 0, "CurrentLap": 0.4,
        "TireTemp": [185, 185, 185, 185]
    }));
    let run = service.start_run(workflow["id"].as_str().unwrap(),&json!({"setupId":setup["id"],"settingsConfirmed":true,"otherSettings":"unchanged","tires":"unchanged","conditions":"unchanged","driverAssists":"unchanged"})).unwrap();
    service.observe(&json!({
        "TimestampMS": 500, "IsRaceOn": 0, "CurrentRaceTime": 0.5, "CarOrdinal": 42,
        "CarPerformanceIndex": 700, "DrivetrainType": 1, "CarClass": 3,
        "SpeedMetersPerSecond": 20.0, "LapNumber": 0, "CurrentLap": 0.5,
        "TireTemp": [185, 185, 185, 185]
    }));
    assert_eq!(service.live()["sampleCount"], 1);
    service.stop().unwrap();
    let summaries = service
        .store
        .list(
            Some(workflow["id"].as_str().unwrap()),
            Some("summary"),
            false,
        )
        .unwrap();
    assert_eq!(summaries.len(), 1);
    assert_eq!(summaries[0]["runId"], run["id"]);
    assert_eq!(summaries[0]["observations"]["sampleCount"], 1);
    assert_eq!(summaries[0]["raceTimeCoverage"]["firstSeconds"], 0.5);
}

#[test]
fn road_workflow_candidate_comparison_decision_and_recovery_preserve_links() {
    let temp = tempfile::tempdir().unwrap();
    let telemetry = Arc::new(TelemetryStore::new(&temp.path().join("telemetry.sqlite")).unwrap());
    let store = RoadStore::new(temp.path().join("road.sqlite").to_string_lossy()).unwrap();
    let mut service = RoadService::new(telemetry.clone(), store);
    let frame = |ms: i64, t: f64, x: f64| json!({"TimestampMS":ms,"IsRaceOn":1,"CurrentRaceTime":t,"CarOrdinal":42,"CarPerformanceIndex":700,"DrivetrainType":1,"CarClass":3,"SpeedMetersPerSecond":20.0,"PositionX":x,"PositionY":0.0,"PositionZ":0.0,"LapNumber":0,"CurrentLap":t,"TireTemp":[185,185,185,185],"TireSlipAngle":[0.1,0.1,0.1,0.1],"TireSlipRatio":[0.1,0.1,0.1,0.1]});
    service.observe(&frame(100, 0.1, 0.0));
    service.observe(&frame(200, 0.2, 2.0));
    let workflow=service.create(json!({"identity":{"ordinal":42,"performanceIndex":700,"drivetrain":1},"carName":"Test","event":{"name":"Road","format":"sprint","driverAssists":"unchanged","conditions":"unchanged"}})).unwrap();
    let wf = workflow["id"].as_str().unwrap().to_owned();
    let setup = service
        .store
        .list(Some(&wf), Some("setup"), false)
        .unwrap()
        .remove(0);
    let start = |service: &mut RoadService, setup: &Value, start_ms: i64| {
        // Each start follows database work; establish a new progressing telemetry window.
        service.observe(&frame(
            start_ms - 200,
            (start_ms - 200) as f64 / 1000.0,
            0.0,
        ));
        service.observe(&frame(
            start_ms - 100,
            (start_ms - 100) as f64 / 1000.0,
            2.0,
        ));
        let run=service.start_run(&wf,&json!({"setupId":setup["id"],"settingsConfirmed":true,"otherSettings":"unchanged","tires":"unchanged","conditions":"unchanged","driverAssists":"unchanged"})).unwrap();
        for i in 1..=25 {
            service.observe(&frame(start_ms + i * 100, i as f64 / 10.0, i as f64 * 2.0));
        }
        service.stop().unwrap();
        let finish=service.store.append("finish",&wf,&json!({"runId":run["id"],"completed":true,"clean":"confirmed","timeSeconds":2.5,"source":"game-confirmed"}),None).unwrap();
        (run, finish)
    };
    let (baseline_run, _) = start(&mut service, &setup, 1000);
    let candidate=service.handle("POST",&format!("/api/road/workflows/{wf}/candidates"),Some(&json!({"baselineRunId":baseline_run["id"],"parameter":"pressure.front","baseline":{"value":28.0,"unit":"psi","minimum":15.0,"maximum":55.0,"step":0.5},"candidateValue":28.5,"baselineValueUnchanged":true,"hypothesis":"one step","source":"one-game-step-exploration"}))).unwrap();
    let (candidate_run, _) = start(&mut service, &candidate, 5000);
    let report=service.handle("POST",&format!("/api/road/workflows/{wf}/comparisons"),Some(&json!({"baselineRunIds":[baseline_run["id"]],"candidateRunIds":[candidate_run["id"]]}))).unwrap();
    assert_eq!(
        report["independentRuns"],
        json!({"baseline":1,"candidate":1})
    );
    assert_eq!(report["evidenceLevel"], "descriptive");
    let decision = service
        .handle(
            "POST",
            &format!("/api/road/workflows/{wf}/decisions"),
            Some(&json!({"reportId":report["id"],"choice":"keep-candidate"})),
        )
        .unwrap();
    let promoted = service
        .store
        .get(
            decision["setupId"].as_str().unwrap(),
            Some("setup"),
            Some(&wf),
        )
        .unwrap();
    assert_eq!(promoted["baselineSetupId"], Value::Null);
    assert_eq!(promoted["basisSetupId"], candidate["id"]);
    let mut restored = RoadService::new(
        telemetry,
        RoadStore::new(temp.path().join("road.sqlite").to_string_lossy()).unwrap(),
    );
    restored.recover().unwrap();
    assert!(
        restored
            .store
            .list(Some(&wf), Some("summary"), false)
            .unwrap()
            .len()
            >= 2
    );
}

#[test]
fn engine_observation_endpoint_keeps_immutable_capture_and_history_shapes() {
    let temp = tempfile::tempdir().unwrap();
    let telemetry = Arc::new(TelemetryStore::new(&temp.path().join("telemetry.sqlite")).unwrap());
    let store = RoadStore::new(temp.path().join("road.sqlite").to_string_lossy()).unwrap();
    let mut service = RoadService::new(telemetry, store);
    let bins: Vec<_> = (0..8).map(|index| json!({"index":index,"sampleCount":10,"averageRpm":3000.0,"averagePowerWatts":200000.0,"averageTorqueNewtons":400.0,"rpmSum":30000.0,"powerWattsSum":2000000.0,"torqueNewtonsSum":4000.0})).collect();
    let payload = json!({"observation":{"schema":"engine-observation/v1","id":"engine-42","carId":"42","source":"measured","capturedAt":1000,"dependencyKey":"k","data":{"carId":"42","status":"ready","engineMaxRpm":8000,"acceptedMs":6000,"identity":{"ordinal":42,"performanceIndex":700,"carClass":3},"bins":bins}},"capture":{"schemaVersion":"tuning-capture/v1","metadata":{"carId":"42"},"references":{"engineObservationId":"engine-42","dependencyKey":"k"},"samples":[{"carOrdinal":"42","engineMaxRpm":8000,"powerWatts":200000,"torqueNewtons":400}]}});
    let saved = service
        .handle("POST", "/api/road/engine-observations", Some(&payload))
        .unwrap();
    assert_eq!(saved, payload["observation"]);
    let history = service
        .handle("GET", "/api/road/engine-observations", None)
        .unwrap();
    assert_eq!(history, json!([payload["observation"]]));
    let capture = service
        .handle(
            "GET",
            "/api/road/engine-observations/engine-42/capture",
            None,
        )
        .unwrap();
    assert_eq!(capture, payload["capture"]);
    let mut changed = payload.clone();
    changed["observation"]["capturedAt"] = json!(1001);
    assert!(service
        .handle("POST", "/api/road/engine-observations", Some(&changed))
        .is_err());
}

#[test]
fn road_service_observe_steady_state_identity_preservation_and_transition() {
    let temp = tempfile::tempdir().unwrap();
    let telemetry = Arc::new(TelemetryStore::new(&temp.path().join("telemetry.sqlite")).unwrap());
    let store = RoadStore::new(temp.path().join("road.sqlite").to_string_lossy()).unwrap();
    let mut service = RoadService::new(telemetry, store);

    let frame = |ms: i64, ord: i64, pi: i64, dt: i64| {
        json!({
            "TimestampMS": ms,
            "IsRaceOn": 1,
            "CurrentRaceTime": 0.1,
            "CarOrdinal": ord,
            "CarPerformanceIndex": pi,
            "DrivetrainType": dt,
            "CarClass": 3,
            "SpeedMetersPerSecond": 25.0
        })
    };

    // Frame 1: Initial car identity observation
    service.observe(&frame(100, 42, 700, 1));
    let initial_live = service.live();
    assert_eq!(
        initial_live["identity"],
        json!({"ordinal": 42, "performanceIndex": 700, "drivetrain": 1})
    );

    // Frames 2..10: Steady-state frames with identical identity
    for i in 2..=10 {
        service.observe(&frame(i * 100, 42, 700, 1));
    }
    let steady_live = service.live();
    assert_eq!(steady_live["identity"], initial_live["identity"]);

    // Car identity transition
    service.observe(&frame(1100, 99, 850, 2));
    let updated_live = service.live();
    assert_eq!(
        updated_live["identity"],
        json!({"ordinal": 99, "performanceIndex": 850, "drivetrain": 2})
    );

    // Invalid frame with negative ordinal does not overwrite identity
    let corrupted = json!({
        "TimestampMS": 1200,
        "CarOrdinal": -1,
        "CarPerformanceIndex": 700,
        "DrivetrainType": 1
    });
    service.observe(&corrupted);
    assert_eq!(service.live()["identity"], updated_live["identity"]);
}

#[test]
fn road_summary_single_pass_channels_preserve_order_missing_keys_and_zero_weight_gating() {
    let points = vec![
        // Zero-weight leading frame (dt == 0.0) must not affect active channel stats.
        json!({
            "TimestampMS": 250,
            "IsRaceOn": 1,
            "CurrentRaceTime": 0.25,
            "SpeedMetersPerSecond": 999.0,
            "CurrentEngineRpm": 9000.0,
            "TireTemp": [122.0, 122.0, 122.0, 122.0]
        }),
        json!({
            "TimestampMS": 250,
            "IsRaceOn": 1,
            "CurrentRaceTime": 0.25,
            "LapNumber": 0,
            "SpeedMetersPerSecond": 10.0,
            "CurrentEngineRpm": 3000.0,
            "PowerWatts": 100000.0,
            "AccelInput": 50.0,
            "TireTemp": [185.0, 185.0, 185.0, 185.0]
        }),
        // Missing PowerWatts & ClutchInput should remain absent without shifting other channels.
        json!({
            "TimestampMS": 500,
            "IsRaceOn": 1,
            "CurrentRaceTime": 0.5,
            "LapNumber": 0,
            "SpeedMetersPerSecond": 20.0,
            "CurrentEngineRpm": 4000.0,
            "AccelInput": 100.0,
            "BrakeInput": null,
            "TireTemp": [203.0, 203.0, 203.0, 203.0]
        }),
        // Trailing frame without a subsequent dt window must be ignored by channel distributions.
        json!({
            "TimestampMS": 750,
            "IsRaceOn": 1,
            "CurrentRaceTime": 0.75,
            "SpeedMetersPerSecond": 500.0,
            "BrakeInput": 100.0,
            "TireTemp": [212.0, 212.0, 212.0, 212.0]
        }),
    ];

    let summary = summarize_road_observations(&points);
    let expected_keys = [
        "SpeedMetersPerSecond",
        "CurrentEngineRpm",
        "PowerWatts",
        "TorqueNewtons",
        "AccelerationX",
        "AccelerationY",
        "AccelerationZ",
        "AngularVelocityY",
        "AccelInput",
        "BrakeInput",
        "SteerInput",
        "ClutchInput",
        "HandBrakeInput",
    ];
    let channels = summary["channels"].as_object().unwrap();
    let actual_keys: Vec<_> = channels.keys().map(String::as_str).collect();
    assert_eq!(actual_keys, expected_keys);

    assert_eq!(channels["SpeedMetersPerSecond"]["mean"], json!(15.0));
    assert_eq!(channels["CurrentEngineRpm"]["mean"], json!(3500.0));
    assert_eq!(channels["PowerWatts"]["mean"], json!(100000.0));
    assert_eq!(channels["AccelInput"]["mean"], json!(75.0));
    assert_eq!(channels["BrakeInput"]["observedSeconds"], json!(0.0));
    assert!(channels["BrakeInput"]["mean"].is_null());
    assert!(channels["ClutchInput"]["mean"].is_null());
    assert_eq!(summary["wheels"]["FL"]["startTemperatureC"], json!(85.0));
}

#[test]
fn local_comparison_single_pass_preserves_time_fallback_uniqueness_and_gating() {
    let make_pt = |ms: Option<i64>, t: Option<f64>, x: f64, y: f64, accel: i64, temp: f64| {
        let mut p = json!({
            "IsRaceOn": 1, "LapNumber": 0, "SpeedMetersPerSecond": 25.0,
            "PositionX": x, "PositionY": y, "PositionZ": 0.0,
            "AccelInput": accel, "BrakeInput": 0, "SteerInput": 0,
            "TireSlipAngle": [0.1, 0.1, 0.1, 0.1], "TireTemp": [temp, temp, temp, temp]
        });
        if let Some(ms) = ms {
            p["TimestampMS"] = json!(ms);
        }
        if let Some(t) = t {
            p["time"] = json!(t);
        }
        p
    };
    let mut a = vec![
        make_pt(Some(0), None, 0.0, 0.0, 100, 185.0),
        make_pt(None, Some(0.1), 1.5, 0.0, 100, 185.0), // competes with x=0 for b[0], uses `time` fallback
    ];
    let mut b = Vec::new();
    for i in 0..26 {
        let x = i as f64 * 10.0;
        if i > 0 {
            a.push(make_pt(Some(i * 200 + 100), None, x, 0.0, 100, 185.0));
        }
        let by = if i == 5 { 4.5 } else { 0.0 }; // vertical delta > 3m
        let ba = if i == 6 { 140 } else { 100 }; // pedal delta > 25
        b.push(make_pt(Some(i * 200), None, x + 1.0, by, ba, 203.0));
    }
    let report = local_comparison(&a, &b, true);
    assert_eq!(report["routeStatus"], "compatible");
    assert_eq!(report["matchedLocations"], 24);
    assert_eq!(report["matchedDrivingConditions"], 23);
    assert!(
        (report["segments"][0]["meanTemperatureChangeC"][0]
            .as_f64()
            .unwrap()
            - 10.0)
            .abs()
            < 1e-9
    );
    assert!((report["meanNormalizedAngleChange"].as_f64().unwrap() - 0.0).abs() < 1e-9);
}

#[test]
fn road_summary_and_comparison_projection_preserve_fallback_and_parity() {
    let dir = tempfile::tempdir().unwrap();
    let db = Arc::new(TelemetryStore::new(&dir.path().join("t.sqlite")).unwrap());
    let rs = RoadStore::new(dir.path().join("r.sqlite").to_string_lossy()).unwrap();
    let mut svc = RoadService::new(db.clone(), rs);
    for (sid, dt) in [("a1", 0.0), ("a2", 0.0), ("b1", 18.0)] {
        db.create_session(sid, 42, "C", 3, 700, 0.0).unwrap();
        let pts: Vec<_> = (0..26).map(|i| json!({"TimestampMS":i*100,"IsRaceOn":1,"LapNumber":0,"CurrentLap":i as f64*0.1,"LastLap":0,"time":i as f64*0.1,"CurrentRaceTime":i as f64*0.1+0.1,"SpeedMetersPerSecond":20.0,"PositionX":i as f64*2.0,"PositionY":0.0,"PositionZ":0.0,"AccelInput":100,"BrakeInput":0,"SteerInput":0,"TireTemp":([185.0+dt;4]),"SuspTravel":([0.5;4]),"TireSlipAngle":([0.1;4]),"TireSlipRatio":([0.1;4])})).collect();
        db.insert_points_batch(sid, &pts).unwrap();
    }
    let conn = rusqlite::Connection::open(dir.path().join("t.sqlite")).unwrap();
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=NULL WHERE id=1;UPDATE telemetry_channels SET raw_json='{broken' WHERE id=2;UPDATE telemetry_channels SET raw_json=' 17 \n' WHERE id=3;UPDATE telemetry_channels SET raw_json='{\"\\u0074ime\":0.3,\"SpeedMetersPerSecond\":20.0,\"PositionX\":6.0,\"PositionY\":0.0,\"PositionZ\":0.0,\"TireTemp\":[185,185,185,185]}' WHERE id=4;").unwrap();
    let id = json!({"ordinal":42,"performanceIndex":700,"drivetrain":1});
    let st = svc.store.clone();
    let put = |k, v| st.append(k, "w", &v, None).unwrap();
    let wv = json!({"identity":id,"event":{"format":"sprint"}});
    st.append("workflow", "w", &wv, Some("w")).unwrap();
    let sa = put("setup", json!({"label":"A"}));
    let sb = put("setup", json!({"label":"B","baselineSetupId":sa["id"]}));
    let mut r = Vec::new();
    for (s, u) in [("a1", &sa), ("a2", &sa), ("b1", &sb)] {
        let d = json!({"sessionId":s,"setupId":u["id"],"identity":id});
        r.push(put("run", d)["id"].clone());
    }
    svc.recover().unwrap();
    let pt = |s| db.get_telemetry_points(s, None).unwrap();
    let (fa, fa2, fb) = (pt("a1"), pt("a2"), pt("b1"));
    let sum = st.list(Some("w"), Some("summary"), false).unwrap();
    assert_eq!(sum[0]["observations"], summarize_road_observations(&fa));
    let path = "/api/road/workflows/w/comparisons";
    let q = json!({"baselineRunIds":[r[0], r[1]],"candidateRunIds":[r[2]]});
    let res = svc.handle("POST", path, Some(&q)).unwrap();
    assert_eq!(res["local"], local_comparison(&fa, &fb, false));
    let c2 = local_comparison(&fa, &fa2, false);
    assert_eq!(res["repetitionChecks"][0]["local"], c2);
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=x'FF' WHERE id=5")
        .unwrap();
    assert!(svc.handle("POST", path, Some(&q)).is_err());
}

#[test]
fn road_summary_single_pass_preserves_travel_precedence_null_gaps_and_lap_parity() {
    let pts = vec![
        // NormalizedSuspensionTravel must beat SuspTravel regardless of JSON key order.
        json!({"TimestampMS":0,"LapNumber":0,"CurrentLap":0.1,"LastLap":0.0,"SpeedMetersPerSecond":10.0,"SuspTravel":[0.1,0.1,0.1,0.1],"NormalizedSuspensionTravel":[0.6,0.6,0.6,0.6]}),
        // Non-array NormalizedSuspensionTravel must fall back to SuspTravel; `time` falls back when TimestampMS absent.
        json!({"time":0.2,"LapNumber":0,"CurrentLap":0.2,"LastLap":0.0,"SpeedMetersPerSecond":10.0,"NormalizedSuspensionTravel":"bad","SuspTravel":[0.3,0.3,0.3,0.3]}),
        // Lap 1 completes lap 0 via LastLap; following low-speed point gates out the 0.4->0.5 step.
        json!({"TimestampMS":400,"LapNumber":1,"CurrentLap":0.05,"LastLap":62.5,"SpeedMetersPerSecond":10.0,"NormalizedSuspensionTravel":[0.8,0.8,0.8,0.8]}),
        json!({"TimestampMS":500,"LapNumber":1,"CurrentLap":0.15,"SpeedMetersPerSecond":1.0,"NormalizedSuspensionTravel":[0.8,0.8,0.8,0.8]}),
        // Non-object point adds missingTimeIntervals without panicking.
        Value::Null,
        // Post-regression lap (1 -> 0) stops lap accumulation while wheels/channels still integrate this step.
        json!({"TimestampMS":700,"LapNumber":0,"CurrentLap":0.1,"SpeedMetersPerSecond":20.0,"NormalizedSuspensionTravel":[0.9,0.9,0.9,0.9],"AccelerationX":3.0}),
        json!({"TimestampMS":900,"LapNumber":0,"CurrentLap":0.2,"SpeedMetersPerSecond":20.0,"NormalizedSuspensionTravel":[0.9,0.9,0.9,0.9],"AccelerationX":3.0}),
    ];
    let summary = summarize_road_observations(&pts);
    assert_eq!(summary["laps"], json!(summarize_laps(&pts)));
    let laps = summary["laps"].as_array().unwrap();
    assert_eq!(laps.len(), 2);
    assert_eq!(laps[0]["lapTimeSeconds"], json!(62.5));
    assert_eq!(laps[0]["complete"], json!(true));
    assert!((laps[0]["observedSeconds"].as_f64().unwrap() - 0.2).abs() < 1e-9);
    assert_eq!(summary["quality"]["missingTimeIntervals"], json!(2));
    assert!((summary["quality"]["observedSeconds"].as_f64().unwrap() - 0.6).abs() < 1e-9);
    let fl_travel = summary["wheels"]["FL"]["normalizedTravel"]["mean"]
        .as_f64()
        .unwrap();
    // 0.2s * 0.6 + 0.2s * 0.3 + 0.2s * 0.9 -> mean = 0.6 (low-speed and Null steps gated out).
    assert!((fl_travel - 0.6).abs() < 1e-9);
    assert!(
        (summary["channels"]["AccelerationX"]["mean"]
            .as_f64()
            .unwrap()
            - 3.0)
            .abs()
            < 1e-9
    );
}

#[test]
fn capture_sample_and_export_road_capture_preserve_order_missing_and_sqlite_fallback() {
    use fh6_backend::road::export_road_capture;
    let mut full_map = serde_json::Map::new();
    for k in "TelemetrySchema AngularVelocityZ AngularVelocityY AngularVelocityX Roll Pitch Yaw DistanceTraveled LastLap CurrentLap DrivetrainType CarClass CarPerformanceIndex EngineIdleRpm EngineMaxRpm TorqueNewtons PowerWatts CurrentRaceTime LapNumber PositionZ PositionY PositionX VelocityZ VelocityY VelocityX AccelerationZ AccelerationY AccelerationX SteerInput HandBrakeInput ClutchInput BrakeInput AccelInput Gear CurrentEngineRpm SpeedMetersPerSecond CarOrdinal IsRaceOn TimestampMS".split_whitespace() {
        full_map.insert(k.into(), if k == "TelemetrySchema" { json!("forza-data-out/fh6-324-v2") } else { json!(1) });
    }
    for k in "WheelOnRumbleStrip WheelRotationSpeed SuspensionTravelMeters SurfaceRumble TireCombinedSlip TireTemp TireSlipAngle TireSlipRatio NormalizedSuspensionTravel".split_whitespace() {
        full_map.insert(k.into(), json!([1, 2, 3, 4]));
    }
    let out = capture_sample(&Value::Object(full_map));
    let obj = out.as_object().unwrap();
    assert_eq!(obj.len(), 47);
    assert_eq!(obj.keys().next().map(String::as_str), Some("timestampMS"));
    assert_eq!(obj.keys().last().map(String::as_str), Some("sourceSchema"));
    assert_eq!(out["missingChannels"], json!([]));
    assert_eq!(out["sourceSchema"], "forza-data-out/fh6-324-v2");
    assert_eq!(out["angularVelocity"], json!([1, 1, 1]));
    let n = capture_sample(&Value::Null);
    assert_eq!(n["missingChannels"].as_array().unwrap().len(), 74);

    let raw = json!({"TelemetrySchema":null,"TireTemp":"bad","WheelRotationSpeed":[0,null,2,3,99],"AngularVelocityY":null});
    let edge = capture_sample(&raw);
    assert_eq!(edge["tireTemp"], json!([0, 0, 0, 0]));
    assert_eq!(edge["wheelRotationSpeed"], json!([0, null, 2, 3]));
    assert_eq!(edge["sourceSchema"], "unknown");
    let m = edge["missingChannels"].as_array().unwrap();
    assert!(m.iter().any(|v| v == "TireTemp.0") && m.iter().any(|v| v == "WheelRotationSpeed.1"));
    assert!(
        m.iter().any(|v| v == "AngularVelocityY") && !m.iter().any(|v| v == "WheelRotationSpeed.0")
    );

    let dir = tempfile::tempdir().unwrap();
    let db = Arc::new(TelemetryStore::new(&dir.path().join("t.sqlite")).unwrap());
    let rs = RoadStore::new(dir.path().join("r.sqlite").to_string_lossy()).unwrap();
    db.create_session("s", 42, "C", 3, 700, 0.0).unwrap();
    let pts: Vec<_> = (0..5).map(|i| json!({"TimestampMS":i*100,"IsRaceOn":1,"CarOrdinal":42,"SpeedMetersPerSecond":20.0,"CurrentEngineRpm":5000,"Gear":3,"TelemetrySchema":"decoded-fh6/v1"})).collect();
    db.insert_points_batch("s", &pts).unwrap();
    let conn = rusqlite::Connection::open(dir.path().join("t.sqlite")).unwrap();
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=NULL WHERE id=1;UPDATE telemetry_channels SET raw_json='{broken' WHERE id=2;UPDATE telemetry_channels SET raw_json=' 17 \n' WHERE id=3;UPDATE telemetry_channels SET raw_json='{\"\\u0054imestampMS\":300,\"SpeedMetersPerSecond\":25.0}' WHERE id=4;").unwrap();
    rs.append("workflow", "w", &json!({}), Some("w")).unwrap();
    let put = |k, v| rs.append(k, "w", &v, None).unwrap();
    let s = put("setup", json!({"label":"A"}));
    let r = put("run", json!({"sessionId":"s","setupId":s["id"]}));
    let rid = r["id"].as_str().unwrap();
    let exp = export_road_capture(db.as_ref(), &rs, "w", rid).unwrap();
    let full_pts = db.get_telemetry_points("s", None).unwrap();
    let want: Vec<_> = full_pts.iter().map(capture_sample).collect();
    assert_eq!(exp["samples"], json!(want));
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=x'FF' WHERE id=5")
        .unwrap();
    assert!(export_road_capture(db.as_ref(), &rs, "w", rid).is_err());
}
