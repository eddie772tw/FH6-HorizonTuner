use fh6_backend::motec;
use serde_json::{json, Value};

fn equivalent(actual: &Value, expected: &Value, path: &str) {
    if let (Some(a), Some(b)) = (actual.as_f64(), expected.as_f64()) {
        assert!(
            (a - b).abs() <= 1e-8 * b.abs().max(1.0),
            "{path}: {a} != {b}"
        );
    } else if let (Some(a), Some(b)) = (actual.as_object(), expected.as_object()) {
        assert_eq!(a.len(), b.len(), "{path}");
        for (k, v) in b {
            equivalent(&a[k], v, &format!("{path}.{k}"));
        }
    } else if let (Some(a), Some(b)) = (actual.as_array(), expected.as_array()) {
        assert_eq!(a.len(), b.len(), "{path}");
        for (i, (a, b)) in a.iter().zip(b).enumerate() {
            equivalent(a, b, &format!("{path}[{i}]"));
        }
    } else {
        assert_eq!(actual, expected, "{path}");
    }
}
#[test]
fn csv_and_debrief_match_python_reference() {
    let fixture: Value = serde_json::from_str(include_str!("fixtures/motec.json")).unwrap();
    let points = fixture["points"].as_array().unwrap();
    assert_eq!(
        String::from_utf8(motec::export(&fixture["metadata"], points).unwrap()).unwrap(),
        include_str!("fixtures/motec.csv")
    );
    let (metadata, points) = motec::import(include_bytes!("fixtures/motec.csv")).unwrap();
    equivalent(&metadata, &fixture["parsedMetadata"], "metadata");
    equivalent(&json!(points), &fixture["parsed"], "parsed");
    equivalent(
        &motec::debrief(fixture["points"].as_array().unwrap()),
        &fixture["debrief"],
        "debrief",
    );
    assert_eq!(motec::debrief(&[]), fixture["emptyDebrief"]);
}

#[test]
fn export_neutralizes_csv_formula_injection_in_metadata() {
    let cases = [
        ("=cmd|'/C calc'!A0", "+SUM(1,1)"),
        ("-2+3", "@SUM(1,1)"),
        ("  =HYPERLINK(\"http://evil.example\")", "\t=1+1"),
        ("\r=1+1", "\n=1+1"),
    ];
    let sample = [json!({"time": 0.1, "AccelerationX": -9.81})];
    for (session_id, car_name) in cases {
        let bytes = motec::export(
            &json!({"session_id": session_id, "car_name": car_name}),
            &sample,
        )
        .unwrap();
        let csv = String::from_utf8_lossy(&bytes);
        let (imported_meta, _) = motec::import(&bytes).unwrap();
        assert_eq!(imported_meta["session_id"], format!("'{session_id}"));
        assert_eq!(imported_meta["car_name"], format!("'{car_name}"));
        // Negative numeric telemetry values must remain numeric for MoTeC/spreadsheet parsing.
        assert!(
            csv.contains(",-1.000,"),
            "negative telemetry altered: {csv}"
        );
    }
    // Idempotence and benign hyphenated car names remain uncorrupted.
    let benign = motec::export(
        &json!({"session_id": "'=already_escaped", "car_name": "Porsche 911 - GT3"}),
        &sample,
    )
    .unwrap();
    let (benign_meta, _) = motec::import(&benign).unwrap();
    assert_eq!(benign_meta["session_id"], "'=already_escaped");
    assert_eq!(benign_meta["car_name"], "Porsche 911 - GT3");
}

#[test]
fn export_preserves_alias_precedence_nulls_and_large_session_throughput() {
    let meta = json!({"session_id": "perf-10k", "car_name": "Porsche 911 GT3"});
    let edge_points = vec![
        json!({
            "time": 0.0, "lap_distance": 12.5, "LapNumber": 1, "SpeedMetersPerSecond": 45.0,
            "CurrentEngineRpm": 7200, "Gear": 4, "AccelInput": 255, "BrakeInput": 0,
            "ClutchInput": 0, "HandBrakeInput": 0, "steer_pct": null, "SteerInput": 63.5,
            "AccelerationX": 9.81, "AccelerationZ": -4.905, "AccelerationY": 0.0,
            "Boost": 68947.5729, "Fuel": 0.85, "PowerWatts": null, "Power": 372850.0,
            "TorqueNewtons": 500.0, "Torque": 999.0,
            "SuspTravel": [0.4, 0.45, 0.5, 0.55],
            "SuspensionTravelMeters": [0.02, 0.021, 0.025, 0.026],
            "TireSlipAngle": [0.05, -0.04, 0.02, -0.01],
            "TireSlipRatio": [0.01, 0.02, 0.03, 0.04],
            "TireTemp": [180.0, 185.0, 190.0, 195.0],
            "PositionX": 100.0, "PositionY": 12.0, "PositionZ": -200.0
        }),
        json!({
            "time": 0.1, "steer_pct": 15.0, "SteerInput": 127.0,
            "Power": 223710.0, "Torque": 420.0, "TireTemp": [212.0]
        }),
        Value::Null,
    ];
    let edge_csv = String::from_utf8(motec::export(&meta, &edge_points).unwrap()).unwrap();
    let lines: Vec<&str> = edge_csv.lines().collect();
    // Row 1: PowerWatts=null blocks Power fallback; steer_pct=null falls back to SteerInput
    assert!(lines[9].contains(",50.000,1.000,-0.500,0.000,10.000,85.000,,500.000,"));
    // Row 2: steer_pct=15.0 wins over SteerInput; Power/Torque aliases apply when canonical absent
    assert!(lines[10].contains(",15.000,,,,,,300.000,420.000,"));
    assert!(lines[10].contains(",100.000,,,,"));
    // Row 3: non-object point emits 40 commas (41 empty cells)
    assert_eq!(lines[11], ",".repeat(40));

    let template = &edge_points[0];
    let points: Vec<Value> = (0..10_000)
        .map(|i| {
            let mut p = template.clone();
            p["time"] = json!(i as f64 * 0.016);
            p["lap_distance"] = json!(i as f64 * 0.75);
            p
        })
        .collect();
    let mut best_ms = f64::INFINITY;
    let mut total_bytes = 0usize;
    for _ in 0..5 {
        let t0 = std::time::Instant::now();
        let out = motec::export(&meta, &points).unwrap();
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
        total_bytes = out.len();
        best_ms = best_ms.min(elapsed_ms);
    }
    assert!(total_bytes > 1_000_000);
    println!("motec::export 10000 points best_ms={best_ms:.3} bytes={total_bytes}");
}

#[test]
fn ld_resampling_rejects_oversized_and_non_finite_spans_without_oom() {
    let meta = json!({"session_id": "dos-guard", "car_name": "Test"});
    let cases = [
        // Two forged 32-bit UDP TimestampMS packets (0 ms -> u32::MAX ms ≈ 49.7 days).
        vec![json!({"time": 0.0}), json!({"time": 4_294_967.30})],
        // Just over the 2-hour 60 Hz ceiling (7,200.1 s -> 432,007 samples).
        vec![json!({"time": 0.0}), json!({"time": 7200.1})],
        // Extreme finite f64 timestamps whose difference overflows to +inf.
        vec![json!({"time": -1.0e308}), json!({"time": 1.0e308})],
    ];
    for points in &cases {
        let err = motec::export_ld(&meta, points, &[]).unwrap_err();
        assert_eq!(err.status, 422);
        assert!(motec::try_resample_to_grid(points, 60.0).is_err());
        assert!(motec::resample_to_grid(points, 60.0).is_empty());
    }
    let normal = [json!({"time": 0.0}), json!({"time": 1.0})];
    for bad_freq in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, 1.0e12] {
        assert_eq!(
            motec::try_resample_to_grid(&normal, bad_freq)
                .unwrap_err()
                .status,
            422
        );
        assert!(motec::resample_to_grid(&normal, bad_freq).is_empty());
    }
    assert_eq!(motec::resample_to_grid(&normal, 0.0).len(), 1);
    assert_eq!(motec::resample_to_grid(&normal, 60.0).len(), 61);
    assert!(motec::export_ld(&meta, &normal, &[]).is_ok());
}

#[test]
fn motec_import_and_ldx_handle_extreme_lap_numbers_without_overflow() {
    let headers: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.name).collect();
    let units: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.unit).collect();
    let row0 = format!("0.0,0.0,0{}", ",0.0".repeat(38));
    let row_max = format!("1.0,10.0,1e20{}", ",0.0".repeat(38));
    let csv = format!(
        "{}\r\n{}\r\n{row0}\r\n{row_max}\r\n",
        headers.join(","),
        units.join(",")
    );
    let (_, points) = motec::import(csv.as_bytes()).unwrap();
    assert_eq!(points[0]["LapNumber"], 1);
    assert_eq!(points[1]["LapNumber"], i64::MAX);

    let laps = [json!({"lap_number": i64::MAX, "lap_time": 60.0, "complete": true})];
    let pts = [
        json!({"LapNumber": i64::MAX, "time": 0.0}),
        json!({"LapNumber": i64::MAX, "time": 60.0}),
    ];
    let xml = motec::generate_ldx_xml(&laps, &pts);
    assert!(xml.contains("Id=\"Total Laps\" Value=\"1\""));
}

#[test]
fn motec_api_projection_preserves_csv_ld_trim_aliases_fallback_and_errors() {
    use fh6_backend::network::{ApiRequest, Backend};
    let dir = tempfile::tempdir().unwrap();
    let app = fh6_backend::app::App::new(dir.path()).unwrap();
    let db = &app.database;
    db.create_session("m", 42, "C", 3, 700, 0.0).unwrap();
    let pts: Vec<_> = (0..5).map(|i| json!({"time":i as f64*0.25,"LapNumber":1,"CurrentLap":i as f64*0.25,"SpeedMetersPerSecond":30.0+i as f64,"CurrentEngineRpm":5000.0,"Gear":3,"AccelInput":200,"SteerInput":63.5,"PowerWatts":200000.0,"TorqueNewtons":400.0,"NormalizedSuspensionTravel":[0.2,0.3,0.4,0.5],"TireTemp":([185.0;4]),"PositionX":i as f64*10.0,"PositionY":1.0,"PositionZ":0.0})).collect();
    db.insert_points_batch("m", &pts).unwrap();
    let trim = json!({"trim_analysis":{"valid_start_time":0.0,"valid_end_time":1.0,"valid_lap_windows":[{"lap_number":1,"start_time":0.0,"end_time":0.8}],"trimmed_sample_count":4}});
    db.set_session_metadata("m", &trim).unwrap();
    let conn = rusqlite::Connection::open(dir.path().join("telemetry_sessions.db")).unwrap();
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=NULL WHERE id=1;UPDATE telemetry_channels SET raw_json='{broken' WHERE id=2;UPDATE telemetry_channels SET raw_json='{\"\\u0074ime\":0.5,\"LapNumber\":1,\"PowerWatts\":null,\"Power\":372850.0,\"steer_pct\":null,\"SteerInput\":63.5,\"SuspTravel\":[0.4,0.5,0.6,0.7]}' WHERE id=3;UPDATE telemetry_channels SET raw_json=' 17 \n' WHERE id=4;").unwrap();
    let session = db.get_session("m").unwrap().unwrap();
    let full = db.get_telemetry_points("m", None).unwrap();
    let req = |q: &[(&str, &str)]| {
        app.request(ApiRequest {
            method: "GET".into(),
            path: "/api/analysis/export/motec/m".into(),
            query: q.iter().map(|&(k, v)| (k.into(), v.into())).collect(),
            headers: Default::default(),
            body: vec![],
            upload_filename: None,
        })
    };
    for (q, pts) in [(&[][..], &full[..3]), (&[("raw", "true")][..], &full[..])] {
        assert_eq!(req(q).unwrap().body, motec::export(&session, pts).unwrap());
    }
    let cur = std::io::Cursor::new(req(&[("format", "ld")]).unwrap().body);
    let mut zip = zip::ZipArchive::new(cur).unwrap();
    let exp_ld = motec::export_ld(&session, &full[..3], &[]).unwrap().0;
    let mut got_ld = Vec::new();
    std::io::Read::read_to_end(&mut zip.by_name("m.ld").unwrap(), &mut got_ld).unwrap();
    assert_eq!(got_ld, exp_ld);
    conn.execute_batch("UPDATE telemetry_channels SET raw_json=x'FF' WHERE id=5")
        .unwrap();
    assert!(req(&[]).is_err() && req(&[("format", "ld")]).is_err());
}

#[test]
fn import_preserves_schema_edges_zero_lap_and_large_csv_throughput() {
    let hdr: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.name).collect();
    let unit: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.unit).collect();
    let mut norm_hdr = hdr.clone();
    norm_hdr[26] = "Normalized Slip Angle FL";
    let norm_csv = format!(
        "{}\r\n{}\r\n0.0,1.0,0,36,5000,3,100,0,,,5,9.81,0,0,10,50,100,200,10,10,10,10,0.01,0.02,0.03,0.04,0.1,0.2,0.3,0.4,0.01,0.02,0.03,0.04,20,25,30,35,19.432608,-99.133209,5\r\n0.5,2.0,1.5,NaN,,4,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\r\n",
        norm_hdr.join(","),
        unit.join(",")
    );
    let (_, norm_pts) = motec::import(norm_csv.as_bytes()).unwrap();
    assert_eq!(norm_pts[0]["LapNumber"], 1);
    assert_eq!(norm_pts[0]["gameLapNumber"], 0.0);
    assert_eq!(norm_pts[0]["sourceSchema"], "motec-csv/normalized-v1");
    assert_eq!(norm_pts[0]["Power"], norm_pts[0]["PowerWatts"]);
    assert_eq!(norm_pts[0]["Torque"], norm_pts[0]["TorqueNewtons"]);
    equivalent(&norm_pts[1]["LapNumber"], &json!(1.5), "frac_lap");
    assert!(
        norm_pts[1]["SpeedMetersPerSecond"].is_null() && norm_pts[1]["CurrentEngineRpm"].is_null()
    );

    let mut short_cols = hdr[..27].to_vec();
    short_cols[26] = "Slip Angle FL";
    let short_hdr = short_cols.join(",");
    let short_unit = unit[..27].join(",");
    let short_row = format!("0.1,5.0,bad,72,6000,4,50,10,5,9.81,0{}", ",0.0".repeat(16));
    let (_, short_pts) =
        motec::import(format!("{short_hdr}\r\n{short_unit}\r\n{short_row}\r\n").as_bytes())
            .unwrap();
    assert_eq!(short_pts[0]["LapNumber"], 1);
    assert_eq!(short_pts[0]["Fuel"], 1.0);
    assert_eq!(short_pts[0]["ClutchInput"], 0);
    assert_eq!(
        short_pts[0]["SuspensionTravelMeters"],
        json!([0.0, 0.0, 0.0, 0.0])
    );

    let tpl = json!({"time": 0.0, "lap_distance": 12.5, "LapNumber": 1, "SpeedMetersPerSecond": 45.0, "CurrentEngineRpm": 7200, "Gear": 4, "AccelInput": 255, "BrakeInput": 0, "ClutchInput": 0, "HandBrakeInput": 0, "steer_pct": 0.0, "AccelerationX": 9.81, "AccelerationZ": -4.905, "AccelerationY": 0.0, "Boost": 68947.5729, "Fuel": 0.85, "PowerWatts": 372850.0, "TorqueNewtons": 500.0, "SuspTravel": ([0.4; 4]), "SuspensionTravelMeters": ([0.02; 4]), "TireSlipAngle": ([0.05; 4]), "TireSlipRatio": ([0.01; 4]), "TireTemp": ([185.0; 4]), "PositionX": 100.0, "PositionY": 12.0, "PositionZ": -200.0});
    let pts: Vec<Value> = (0..10_000)
        .map(|i| {
            let mut p = tpl.clone();
            p["time"] = json!(i as f64 * 0.016);
            p["LapNumber"] = json!((i / 2000) + 1);
            p
        })
        .collect();
    let csv = motec::export(
        &json!({"session_id": "perf-10k", "car_name": "Porsche"}),
        &pts,
    )
    .unwrap();
    let mut best_ms = f64::INFINITY;
    let mut rows = 0usize;
    let mut first = Value::Null;
    for _ in 0..5 {
        let t0 = std::time::Instant::now();
        let (_, imported) = motec::import(&csv).unwrap();
        best_ms = best_ms.min(t0.elapsed().as_secs_f64() * 1000.0);
        rows = imported.len();
        first = imported.into_iter().next().unwrap_or(Value::Null);
    }
    assert_eq!(rows, 10_000);
    assert!(first.get("gameLapNumber").is_none() && norm_pts.len() == 2);
    assert_eq!(first["Power"], first["PowerWatts"]);
    println!("motec::import 10000 points best_ms={best_ms:.3} rows={rows}");
}

#[test]
fn normalized_import_preserves_raw_out_of_range_game_lap_and_saturates_lap_number() {
    let hdr: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.name).collect();
    let unit: Vec<&str> = motec::MOTEC_CHANNELS.iter().map(|c| c.unit).collect();
    let mut norm_hdr = hdr;
    norm_hdr[26] = "Normalized Slip Angle FL";
    let row_with_lap = |lap: &str, pwr: &str, trq: &str| {
        format!("0.0,1.0,{lap},36,5000,3,100,0,,,5,9.81,0,0,10,50,{pwr},{trq},10,10,10,10,0.01,0.02,0.03,0.04,0.1,0.2,0.3,0.4,0.01,0.02,0.03,0.04,20,25,30,35,19.432608,-99.133209,5")
    };

    // Case 1: normalized CSV with Lap 0 + out-of-range and boundary integer/fractional/negative-zero laps.
    let rows_with_zero = [
        row_with_lap("0", "-0.0", "-0.0"),
        row_with_lap("-0.0", "100", "200"),
        row_with_lap("1e20", "100", "200"),
        row_with_lap("9223372036854775808", "100", "200"),
        row_with_lap("-1e20", "100", "200"),
        row_with_lap("9223372036854774784", "100", "200"),
        row_with_lap("-9223372036854775808", "100", "200"),
        row_with_lap("1.5", "100", "200"),
    ];
    let csv_with_zero = format!(
        "{}\r\n{}\r\n{}\r\n",
        norm_hdr.join(","),
        unit.join(","),
        rows_with_zero.join("\r\n")
    );
    let (_, pts) = motec::import(csv_with_zero.as_bytes()).unwrap();
    assert_eq!(pts.len(), 8);

    // Negative zero inputs normalize to positive zero consistently across PowerWatts/Power and TorqueNewtons/Torque.
    assert_eq!(serde_json::to_string(&pts[0]["PowerWatts"]).unwrap(), "0.0");
    assert_eq!(serde_json::to_string(&pts[0]["Power"]).unwrap(), "0.0");
    assert_eq!(
        serde_json::to_string(&pts[0]["TorqueNewtons"]).unwrap(),
        "0.0"
    );
    assert_eq!(serde_json::to_string(&pts[0]["Torque"]).unwrap(), "0.0");
    assert_eq!(pts[0]["LapNumber"], 1);
    assert_eq!(pts[0]["gameLapNumber"], 0.0);
    assert_eq!(pts[1]["LapNumber"], 1);
    assert_eq!(pts[1]["gameLapNumber"], 0.0);

    // Out-of-range integer laps preserve raw source f64 in gameLapNumber while saturating LapNumber.
    assert_eq!(pts[2]["gameLapNumber"].as_f64(), Some(1e20));
    assert_eq!(pts[2]["LapNumber"], i64::MAX);
    assert_eq!(
        pts[3]["gameLapNumber"].as_f64(),
        Some(9_223_372_036_854_775_808.0)
    );
    assert_eq!(pts[3]["LapNumber"], i64::MAX);
    assert_eq!(pts[4]["gameLapNumber"].as_f64(), Some(-1e20));
    assert_eq!(pts[4]["LapNumber"], i64::MIN + 1);

    // Exact i64 boundary values convert losslessly in both gameLapNumber and LapNumber.
    assert_eq!(
        pts[5]["gameLapNumber"].as_f64(),
        Some(9_223_372_036_854_774_784.0)
    );
    assert_eq!(pts[5]["LapNumber"], 9_223_372_036_854_774_785_i64);
    assert_eq!(pts[6]["gameLapNumber"].as_f64(), Some(i64::MIN as f64));
    assert_eq!(pts[6]["LapNumber"], i64::MIN + 1);

    // Fractional lap remains f64 without gameLapNumber.
    assert!(pts[7].get("gameLapNumber").is_none());
    equivalent(&pts[7]["LapNumber"], &json!(1.5), "frac_lap_with_zero");

    // Case 2: normalized CSV without Lap 0 still saturates out-of-range integer laps without emitting gameLapNumber.
    let rows_without_zero = [
        row_with_lap("1e20", "100", "200"),
        row_with_lap("9223372036854775808", "100", "200"),
        row_with_lap("-1e20", "100", "200"),
        row_with_lap("9223372036854774784", "100", "200"),
        row_with_lap("-9223372036854775808", "100", "200"),
        row_with_lap("1.5", "100", "200"),
    ];
    let csv_without_zero = format!(
        "{}\r\n{}\r\n{}\r\n",
        norm_hdr.join(","),
        unit.join(","),
        rows_without_zero.join("\r\n")
    );
    let (_, pts_no_zero) = motec::import(csv_without_zero.as_bytes()).unwrap();
    assert_eq!(pts_no_zero.len(), 6);
    for p in &pts_no_zero {
        assert!(p.get("gameLapNumber").is_none());
    }
    assert_eq!(pts_no_zero[0]["LapNumber"], i64::MAX);
    assert_eq!(pts_no_zero[1]["LapNumber"], i64::MAX);
    assert_eq!(pts_no_zero[2]["LapNumber"], i64::MIN);
    assert_eq!(pts_no_zero[3]["LapNumber"], 9_223_372_036_854_774_784_i64);
    assert_eq!(pts_no_zero[4]["LapNumber"], i64::MIN);
    equivalent(
        &pts_no_zero[5]["LapNumber"],
        &json!(1.5),
        "frac_lap_no_zero",
    );
}
