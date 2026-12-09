use fh6_backend::tuning::measurement::{advance, analyze, initial, readiness};
use serde_json::{json, Value};
#[test]
fn real_engine_capture_qualification_ignores_unreliable_race_flag() {
    let fixture: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/aego_beetle_engine_captures.json"
    ))
    .unwrap();
    let capture = &fixture["captures"][0];
    let mut enabled = initial(capture["carId"].as_str().unwrap());
    let mut disabled = enabled.clone();
    for row in capture["samples"].as_array().unwrap() {
        let mut frame = Value::Object(
            fixture["fields"]
                .as_array()
                .unwrap()
                .iter()
                .zip(row.as_array().unwrap())
                .map(|(k, v)| (k.as_str().unwrap().to_owned(), v.clone()))
                .collect(),
        );
        frame = fh6_backend::tuning::measurement::capture_frame(&frame);
        let now = frame["TimestampMS"].as_f64().unwrap();
        frame["IsRaceOn"] = json!(1);
        enabled = advance(&enabled, &frame, true, now);
        frame["IsRaceOn"] = json!(0);
        disabled = advance(&disabled, &frame, true, now);
    }
    assert!(enabled["acceptedMs"].as_f64().unwrap() > 0.0);
    for key in ["acceptedMs", "bins", "status", "guidance", "identity"] {
        assert_eq!(disabled[key], enabled[key], "{key}");
    }
}
#[test]
fn frozen_real_captures_match_desktop_v4_analysis() {
    let captures: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/aego_beetle_engine_captures.json"
    ))
    .unwrap();
    let expected: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/engine_desktop_v162_summaries.json"
    ))
    .unwrap();
    for (capture, expected) in captures["captures"]
        .as_array()
        .unwrap()
        .iter()
        .zip(expected.as_array().unwrap())
    {
        let samples: Vec<Value> = capture["samples"]
            .as_array()
            .unwrap()
            .iter()
            .map(|row| {
                Value::Object(
                    captures["fields"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .zip(row.as_array().unwrap())
                        .map(|(key, value)| (key.as_str().unwrap().to_owned(), value.clone()))
                        .collect(),
                )
            })
            .collect();
        let result = analyze(
            &json!({"observationId":capture["observationId"],"carId":capture["carId"],"capture":{"samples":samples}}),
        );
        let expected = &expected["expected"];
        for field in ["status", "reason", "analysisVersion", "observationId"] {
            assert_eq!(result[field], expected[field]);
        }
        for field in ["acceptedMs", "engineMaxRpm", "effectiveRedline"] {
            assert_eq!(result[field].as_f64(), expected[field].as_f64(), "{field}");
        }
        for peak in ["peakPower", "peakTorque"] {
            for field in ["rpm", "value"] {
                let a = result[peak][field].as_f64().unwrap();
                let b = expected[peak][field].as_f64().unwrap();
                assert!((a - b).abs() < 1e-9, "{peak}.{field}: {a} != {b}");
            }
        }
    }
}
#[test]
fn missing_motion_never_qualifies_and_identity_change_blocks() {
    let mut state = initial("1435");
    let mut frame = json!({"TimestampMS":0,"IsRaceOn":1,"CarOrdinal":1435,"CarClass":0,"CarPerformanceIndex":400,"EngineMaxRpm":6000,"CurrentEngineRpm":2000,"Gear":2,"PowerWatts":40000,"TorqueNewtons":150,"AccelInput":255,"BrakeInput":0,"ClutchInput":0,"HandBrakeInput":0});
    for i in 0..100 {
        frame["TimestampMS"] = json!(i * 200);
        state = advance(&state, &frame, true, (i * 200) as f64);
    }
    assert_eq!(state["acceptedMs"].as_f64(), Some(0.0));
    assert_eq!(readiness(&state, 19800.0)["ready"], false);
    frame["CarPerformanceIndex"] = json!(500);
    state = advance(&state, &frame, true, 20000.0);
    assert_eq!(state["status"], "blocked");
    assert_eq!(
        analyze(&json!({"carId":"1435","observationId":"old"}))["status"],
        "unavailable"
    );
}

#[test]
fn frozen_archive_qualification_retains_history_without_capture_payload() {
    use fh6_backend::tuning::measurement::parse_archive;
    let bins:Vec<_>=(0..9).map(|i|serde_json::json!({"index":i+6,"sampleCount":10,"averageRpm":3000+i*500,"averagePowerWatts":200000,"averageTorqueNewtons":400,"rpmSum":(3000+i*500)*10,"powerWattsSum":2000000,"torqueNewtonsSum":4000})).collect();
    let mut item = serde_json::json!({"schema":"engine-observation/v1","id":"saved-scan","carId":"42","source":"measured","capturedAt":1000,"dependencyKey":"k","data":{"carId":"42","status":"ready","guidance":"ready","acceptedMs":6500,"engineMaxRpm":8000,"identity":{"ordinal":42,"carClass":3,"performanceIndex":700},"lowestRpm":3000,"highestRpm":7500,"observedPeakPower":{"rpm":7000,"value":200000},"observedPeakTorque":{"rpm":5000,"value":400},"bins":bins}});
    let expected = serde_json::json!([item.clone()]);
    item["capture"] = serde_json::json!({"samples":[{}]});
    assert_eq!(parse_archive(&serde_json::json!([item.clone()])), expected);
    item["data"]["identity"]["ordinal"] = serde_json::json!(43);
    assert_eq!(
        parse_archive(&serde_json::json!([item])),
        serde_json::json!([])
    );
    assert_eq!(
        parse_archive(&serde_json::Value::Null),
        serde_json::json!([])
    );
}

#[test]
fn measurement_hotpath_preserves_early_rejections_and_peaks_edge_cases() {
    use fh6_backend::tuning::measurement::{batch, capture_frame, peaks};
    let edge_bins = json!([
        {"index": -1.0, "sampleCount": 3, "averagePowerWatts": 100.0, "averageTorqueNewtons": 200.0, "averageRpm": 1000.0},
        {"index": 0.0, "sampleCount": 4, "averagePowerWatts": 150.0, "averageTorqueNewtons": 250.0, "averageRpm": 1500.0},
        {"index": 64.0, "sampleCount": 5, "averagePowerWatts": 300.0, "averageTorqueNewtons": 350.0, "averageRpm": 7000.0}
    ]);
    let edge_peaks = peaks(&edge_bins);
    assert_eq!(edge_peaks["power"]["value"].as_f64(), Some(150.0));
    assert_eq!(edge_peaks["power"]["rpm"].as_f64(), Some(1500.0));
    let sample = |ts: f64, rl: f64| json!({"timestampMS":ts,"isRaceOn":1,"carOrdinal":1435,"carClass":0,"performanceIndex":400,"engineMaxRpm":rl,"rpm":3000.0,"speedMps":25.0,"gear":2,"powerWatts":100000.0,"torqueNewtons":300.0,"accelInput":255,"brakeInput":0,"clutchInput":0,"handBrakeInput":0,"tireSlipRatio":[0.0,0.0,0.0,0.0]});
    let s1 = advance(
        &initial("1435"),
        &capture_frame(&sample(1000.0, 6000.0)),
        true,
        1000.0,
    );
    let stalled = advance(&s1, &capture_frame(&sample(1000.0, 6000.0)), true, 1016.0);
    assert_eq!(
        (&stalled["guidance"], &stalled["lastTimestampMs"]),
        (&json!("timestamp-stalled"), &s1["lastTimestampMs"])
    );
    let regressed = advance(&s1, &capture_frame(&sample(500.0, 6000.0)), true, 1016.0);
    assert_eq!(
        (&regressed["status"], &regressed["guidance"]),
        (&json!("blocked"), &json!("timestamp-regressed"))
    );
    let redline_changed = advance(&s1, &capture_frame(&sample(1016.0, 7000.0)), true, 1016.0);
    assert_eq!(
        (
            &redline_changed["guidance"],
            &redline_changed["engineMaxRpm"]
        ),
        (&json!("identity-changed"), &s1["engineMaxRpm"])
    );
    let b = batch(&json!({"schemaVersion":"engine-batch/v1","carId":"1435","state":initial("1435"),"samples":[sample(1000.0,6000.0),sample(1600.0,6000.0),sample(1616.0,6000.0)],"nowMs":1616.0,"connected":true})).unwrap();
    assert_eq!(b["state"]["rpmEvidenceBins"].as_array().unwrap().len(), 1);
    assert_eq!(b["state"]["bins"].as_array().unwrap().len(), 1);
}

#[test]
fn lazy_replay_preserves_ready_snapshots_and_batch_parity() {
    use fh6_backend::tuning::measurement::{batch, capture_frame};
    let fixture: Value = serde_json::from_str(include_str!(
        "../../tests/fixtures/aego_beetle_engine_captures.json"
    ))
    .unwrap();
    let capture = &fixture["captures"][0];
    let fields = fixture["fields"].as_array().unwrap();
    let car_id = capture["carId"].as_str().unwrap();
    let samples: Vec<Value> = capture["samples"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| {
            Value::Object(
                fields
                    .iter()
                    .zip(row.as_array().unwrap())
                    .map(|(k, v)| (k.as_str().unwrap().to_owned(), v.clone()))
                    .collect(),
            )
        })
        .collect();
    let base =
        analyze(&json!({"observationId":"obs","carId":car_id,"capture":{"samples":&samples}}));
    assert_eq!(base["status"], "ready");
    let mut stalled = samples.clone();
    let mut tail = stalled.last().unwrap().clone();
    tail["timestampMS"] = json!(tail["timestampMS"].as_f64().unwrap() + 5000.0);
    tail["accelInput"] = json!(0);
    stalled.push(tail.clone());
    assert_eq!(
        analyze(&json!({"observationId":"obs","carId":car_id,"capture":{"samples":stalled}})),
        base
    );
    let mut mismatch = samples.clone();
    tail["carOrdinal"] = json!(999999);
    mismatch.push(tail);
    let blocked =
        analyze(&json!({"observationId":"obs","carId":car_id,"capture":{"samples":mismatch}}));
    assert_eq!(
        (&blocked["status"], &blocked["reason"]),
        (&json!("collecting"), &json!("car-mismatch"))
    );
    let wrong_expected = analyze(
        &json!({"observationId":"obs","carId":car_id,"capture":{"samples":&samples},"expected":{"identity":{"ordinal":1435,"carClass":0,"performanceIndex":400},"engineMaxRpm":1.0}}),
    );
    assert_eq!(
        (&wrong_expected["status"], &wrong_expected["reason"]),
        (&json!("unavailable"), &json!("identity-changed"))
    );

    let mid = samples.len() / 2;
    let now = samples.last().unwrap()["timestampMS"].as_f64().unwrap();
    let mut direct = initial(car_id);
    for s in &samples {
        direct = advance(&direct, &capture_frame(s), true, now);
    }
    let b1 = batch(&json!({"schemaVersion":"engine-batch/v1","carId":car_id,"state":initial(car_id),"samples":&samples[..mid],"nowMs":now,"connected":true})).unwrap();
    let b2 = batch(&json!({"schemaVersion":"engine-batch/v1","carId":car_id,"state":&b1["state"],"samples":&samples[mid..],"nowMs":now,"connected":true})).unwrap();
    assert_eq!(b2["state"], direct);
    assert!(b2["readySnapshot"]["bins"].as_array().unwrap().len() >= 6);
    let b_idle = batch(&json!({"schemaVersion":"engine-batch/v1","carId":car_id,"state":&b2["state"],"samples":[],"nowMs":now,"connected":false})).unwrap();
    assert_eq!(b_idle["state"]["bins"], b2["state"]["bins"]);
    assert_eq!(b_idle["state"]["guidance"], "telemetry-disconnected");
}

fn beetle_capture() -> (String, Vec<Value>) {
    let raw = include_str!("../../tests/fixtures/aego_beetle_engine_captures.json");
    let f: Value = serde_json::from_str(raw).unwrap();
    let fields = f["fields"].as_array().unwrap();
    let mut samples = Vec::new();
    for r in f["captures"][0]["samples"].as_array().unwrap() {
        let it = fields.iter().zip(r.as_array().unwrap());
        samples.push(Value::Object(
            it.map(|(k, v)| (k.as_str().unwrap().into(), v.clone()))
                .collect(),
        ));
    }
    (f["captures"][0]["carId"].as_str().unwrap().into(), samples)
}

#[test]
fn stack_rpm_bins_fallback_preserves_noncanonical_state_and_blocked_ready() {
    use fh6_backend::tuning::measurement::{batch, capture_frame};
    let bin = |i: Value, c: Value, ap: f64| json!({"index":i,"sampleCount":c,"powerWattsSum":300.0,"averagePowerWatts":ap,"torqueNewtonsSum":90.0,"averageTorqueNewtons":30.0,"rpmSum":6000.0,"averageRpm":2000.0});
    let s1 = json!({"timestampMS":2000.0,"isRaceOn":1,"carOrdinal":1435,"carClass":0,"performanceIndex":400,"engineMaxRpm":6000.0,"rpm":3000.0,"speedMps":25.0,"gear":2,"powerWatts":100000.0,"torqueNewtons":300.0,"accelInput":255,"brakeInput":0,"clutchInput":0,"handBrakeInput":0,"tireSlipRatio":[0.0,0.0,0.0,0.0]});
    let base = json!({"carId":"1435","analysisVersion":"engine-loaded-sweep/v4","status":"collecting","guidance":"collecting","acceptedMs":0,"bins":[],"lastTimestampMs":1000.0,"loadedSinceMs":0.0,"lastAcceptedTimestampMs":1984.0,"lastMorphologyTimestampMs":1984.0,"lowestRpm":1500.0,"highestRpm":4000.0});
    let check = |bins: Value, samps: &[Value]| {
        let mut st = base.clone();
        st["rpmEvidenceBins"] = bins;
        let b = batch(&json!({"schemaVersion":"engine-batch/v1","carId":"1435","state":&st,"samples":samps,"nowMs":2000.0,"connected":true})).unwrap();
        let d = samps
            .iter()
            .fold(st, |acc, s| advance(&acc, &capture_frame(s), true, 2000.0));
        assert_eq!(b["state"], d);
    };
    let unsorted = json!([
        bin(json!(10.0), json!(3.0), 100.0),
        bin(json!(2.0), json!(3.0), 100.0)
    ]);
    check(unsorted, &[]);
    let mut extra = bin(json!(1.0), json!(3.0), 100.0);
    extra["extra"] = json!(1);
    check(json!([extra]), std::slice::from_ref(&s1));
    for (i, c, ap) in [
        (json!(0), json!(3), 100.0),
        (json!(-1.0), json!(3.0), 100.0),
        (json!(64.0), json!(3.0), 100.0),
        (json!(1.0), json!(3.0), 99.0),
    ] {
        check(json!([bin(i, c, ap)]), std::slice::from_ref(&s1));
    }
    let mut huge = s1.clone();
    huge["powerWatts"] = json!(1e308);
    huge["torqueNewtons"] = json!(1e308);
    let mut next_huge = huge.clone();
    next_huge["timestampMS"] = json!(2016.0);
    check(json!([]), &[huge, next_huge]);
    let (car_id, mut s) = beetle_capture();
    let p = analyze(&json!({"observationId":"p","carId":&car_id,"capture":{"samples":&s[..30]}}));
    assert_eq!(p["status"], "collecting");
    let mut bad = s.last().unwrap().clone();
    bad["timestampMS"] = json!(1.0);
    s.push(bad);
    let now = s[s.len() - 2]["timestampMS"].as_f64().unwrap();
    let blk = batch(&json!({"schemaVersion":"engine-batch/v1","carId":&car_id,"state":initial(&car_id),"samples":s,"nowMs":now,"connected":true})).unwrap();
    assert_eq!(
        (&blk["state"]["status"], &blk["readySnapshot"]),
        (&json!("blocked"), &Value::Null)
    );
    assert!(blk["state"]["rpmEvidenceBins"][0].is_object());
}

#[test]
fn sample_frame_fast_path_matches_capture_frame_and_evidence_qualify() {
    use fh6_backend::tuning::evidence::{qualify, EvidenceRequest};
    use fh6_backend::tuning::measurement::{analyze, batch, capture_frame};
    let base = json!({"timestampMS":2000.0,"isRaceOn":1,"carOrdinal":1435,"carClass":0,"performanceIndex":400,"engineMaxRpm":6000.0,"rpm":3000.0,"speedMps":25.0,"gear":2,"powerWatts":100000.0,"torqueNewtons":300.0,"accelInput":255,"brakeInput":0,"clutchInput":0,"handBrakeInput":0});
    let with = |ts: f64, patch: &[(&str, Value)]| {
        let mut s = base.clone();
        s["timestampMS"] = json!(ts);
        for (k, v) in patch {
            s[*k] = v.clone();
        }
        s
    };
    let samples = vec![
        with(2000.0, &[("tireSlipRatio", json!([0.0, 0.0, 0.0, 0.0]))]),
        with(
            2020.0,
            &[
                ("missingChannels", json!(["TireSlipRatio"])),
                ("tireSlipRatio", json!([0.1, -0.35, 0.2, 0.1])),
            ],
        ),
        with(2040.0, &[("tireSlipRatio", json!([0.9, 0.9]))]),
        with(2060.0, &[("tireSlipRatio", json!([0.9, null, 0.9, 0.9]))]),
        with(2080.0, &[("missingChannels", json!(["BrakeInput"]))]),
        with(2100.0, &[("brakeInput", Value::Null)]),
    ];
    let st = json!({"carId":"1435","analysisVersion":"engine-loaded-sweep/v4","status":"collecting","guidance":"collecting","acceptedMs":0,"bins":[],"lastObservedGear":2,"lastTimestampMs":1980.0,"loadedSinceMs":0.0,"lastAcceptedTimestampMs":1980.0,"lastMorphologyTimestampMs":1980.0,"lowestRpm":1500.0,"highestRpm":4000.0});
    let s0 = batch(&json!({"schemaVersion":"engine-batch/v1","carId":"1435","state":&st,"samples":&samples[..1],"nowMs":2000.0,"connected":true})).unwrap();
    assert_eq!(s0["state"]["maxObservedNormalizedSlip"], json!(0.0));
    let b = batch(&json!({"schemaVersion":"engine-batch/v1","carId":"1435","state":&st,"samples":&samples,"nowMs":2100.0,"connected":true})).unwrap();
    let expected = samples
        .iter()
        .fold(st, |acc, s| advance(&acc, &capture_frame(s), true, 2100.0));
    assert_eq!(b["state"], expected);
    assert_eq!(b["state"]["maxObservedNormalizedSlip"], json!(0.35));
    assert_eq!(b["state"]["guidance"], json!("control-input-active"));

    let (car_id, s) = beetle_capture();
    let f0 = &s[0];
    let expected = json!({"identity":{"ordinal":f0["carOrdinal"],"carClass":f0["carClass"],"performanceIndex":f0["performanceIndex"]},"engineMaxRpm":f0["engineMaxRpm"]});
    let obs = json!({"id":"obs-parity","schema":"engine-observation/v1","source":"measured","carId":&car_id,"dependencyKey":"dep-1","data":&expected});
    let cap = json!({"schemaVersion":"tuning-capture/v1","metadata":{"carId":&car_id},"references":{"engineObservationId":"obs-parity","dependencyKey":"dep-1"},"samples":&s});
    let q = qualify(&EvidenceRequest::EngineCapture {
        observation: obs,
        capture: cap,
    })
    .unwrap();
    let a = analyze(
        &json!({"observationId":"obs-parity","carId":&car_id,"capture":{"samples":&s},"expected":&expected}),
    );
    assert_eq!(serde_json::to_value(&q).unwrap()["summary"], a);
}

#[test]
#[ignore = "release-only microbenchmark; no timing pass threshold"]
fn bench_measurement_batch_release() {
    use fh6_backend::tuning::measurement::batch;
    let (car_id, s) = beetle_capture();
    let input = json!({"schemaVersion":"engine-batch/v1","carId":&car_id,"state":initial(&car_id),"samples":s,"nowMs":s.last().unwrap()["timestampMS"],"connected":true});
    std::hint::black_box(batch(&input).unwrap());
    let mut ms = [0.0; 7];
    for slot in &mut ms {
        let t = std::time::Instant::now();
        std::hint::black_box(batch(std::hint::black_box(&input)).unwrap());
        *slot = t.elapsed().as_secs_f64() * 1000.0;
    }
    ms.sort_by(f64::total_cmp);
    let out = json!({"probe":"measurement_batch_capture","median_ms":ms[3],"samples_ms":ms});
    println!("{out}");
}
