use crate::{
    diagnostics::round,
    error::{ApiError, ApiResult},
};
use serde_json::{json, Value};
use std::io::Write;

pub const WORKSPACE: &str = include_str!("../resources/motec-workspace.xml");
const LAT: f64 = 19.432608;
const LON: f64 = -99.133209;
const LAT_SCALE: f64 = 111139.0;
const LON_SCALE: f64 = 104800.0;
fn number(value: &Value) -> Option<f64> {
    value.as_f64().filter(|n| n.is_finite())
}
pub fn debrief(points: &[Value]) -> Value {
    // [PERF] Single-pass zero-allocation debrief: scans each point once without IndexMap hashes,
    // aggregates metrics in stack scalars, and counts complete laps via O(1)-memory state machine
    // instead of road::summarize_laps (which grouped points and O(N log N)-sorted lap speeds).
    let (mut temp_sum, mut temp_cnt) = ([0.0_f64; 4], [0_usize; 4]);
    let mut max_travel: Option<f64> = None;
    let (mut bottom, mut under, mut over, mut corner) = (0, 0, 0, 0);
    let (mut lap_active, mut curr_started, mut pending_complete) = (true, false, false);
    let (mut prev_lap, mut prev_last, mut valid_laps) = (None::<i64>, None::<f64>, 0_usize);
    for p in points {
        let Some(obj) = p.as_object() else { continue };
        let (mut ax, mut spd, mut slip) = (None, None, None);
        let (mut lap_num, mut curr_lap, mut last_lap) = (None, None, None);
        for (k, v) in obj {
            match k.as_str() {
                "TireTemp" => {
                    for (i, e) in v.as_array().into_iter().flatten().take(4).enumerate() {
                        if let Some(temp) = number(e) {
                            temp_sum[i] += (temp - 32.0) * 5.0 / 9.0;
                            temp_cnt[i] += 1;
                        }
                    }
                }
                "SuspTravel" => {
                    for e in v.as_array().into_iter().flatten().take(4) {
                        if let Some(val) = number(e) {
                            max_travel = Some(max_travel.map_or(val, |m| m.max(val)));
                            bottom += i32::from(val >= 0.95);
                        }
                    }
                }
                "AccelerationX" => ax = number(v),
                "SpeedMetersPerSecond" => spd = number(v),
                "TireSlipAngle" => slip = v.as_array().map(Vec::as_slice),
                "LapNumber" if lap_active => lap_num = number(v),
                "CurrentLap" if lap_active => curr_lap = number(v),
                "LastLap" if lap_active => last_lap = number(v),
                _ => {}
            }
        }
        if ax.is_some_and(|n| n.abs() >= 2.94) && spd.is_some_and(|n| n >= 10.0) {
            let (mut fs, mut fc, mut rs, mut rc) = (0.0, 0_u8, 0.0, 0_u8);
            for (i, e) in slip.into_iter().flatten().take(4).enumerate() {
                if let Some(n) = number(e).map(f64::abs) {
                    if i < 2 {
                        fs += n;
                        fc += 1;
                    } else {
                        rs += n;
                        rc += 1;
                    }
                }
            }
            if fc > 0 && rc > 0 {
                corner += 1;
                let (f, r) = (fs / fc as f64, rs / rc as f64);
                under += i32::from(f > r * 1.15);
                over += i32::from(r > f * 1.15);
            }
        }
        if let Some(idx) = lap_num
            .filter(|x| lap_active && *x >= 0.0 && x.fract() == 0.0)
            .map(|x| x as i64)
        {
            if prev_lap.is_some_and(|x| idx < x) {
                lap_active = false;
            } else {
                if let Some(prev) = prev_lap.filter(|&x| idx > x) {
                    pending_complete = prev.checked_add(1) == Some(idx) && curr_started;
                    curr_started = false;
                }
                if pending_complete && last_lap.is_some_and(|l| l > 0.0 && Some(l) != prev_last) {
                    valid_laps += 1;
                    pending_complete = false;
                }
                prev_last = last_lap.or(prev_last);
                prev_lap = Some(idx);
                curr_started |= curr_lap.is_some_and(|x| (0.0..=0.5).contains(&x));
            }
        }
    }
    let averages: [Option<f64>; 4] = std::array::from_fn(|i| {
        (temp_cnt[i] > 0).then(|| round(temp_sum[i] / temp_cnt[i] as f64, 1))
    });
    let peak_temp = averages.iter().flatten().copied().reduce(f64::max);
    let thermal = match peak_temp {
        None => "no_data",
        Some(t) if t > 105.0 => "Overheating",
        Some(t) if t < 65.0 => "Cold",
        _ => "Optimal",
    };
    let suspension = if max_travel.is_none() {
        "no_data"
    } else if bottom > 10 {
        "Severe Bottoming"
    } else if bottom > 0 {
        "Occasional Bottoming"
    } else {
        "Optimal"
    };
    let up = (corner > 0).then(|| under as f64 / corner as f64 * 100.0);
    let op = (corner > 0).then(|| over as f64 / corner as f64 * 100.0);
    let tendency = if up.is_some_and(|v| v >= 58.0) {
        "Understeer Biased"
    } else if op.is_some_and(|v| v >= 58.0) {
        "Oversteer Biased"
    } else if corner > 0 {
        "Neutral / Balanced"
    } else {
        "no_data"
    };
    json!({"total_samples":points.len(),"valid_laps":valid_laps,"tire_thermals":{"fl_avg":averages[0],"fr_avg":averages[1],"rl_avg":averages[2],"rr_avg":averages[3],"status":thermal},"suspension":{"peak_travel_pct":max_travel.map(|n|round(n*100.0,1)),"bottom_out_count":max_travel.is_some().then_some(bottom),"status":suspension},"handling_balance":{"understeer_pct":up.map(|v|round(v,1)),"oversteer_pct":op.map(|v|round(v,1)),"tendency":tendency}})
}
/// Neutralizes spreadsheet formula triggers (OWASP CWE-1236) on freeform CSV metadata cells
/// so caller-supplied or imported session/vehicle strings cannot evaluate as formulas in spreadsheets.
fn sanitize_csv_cell(value: &str) -> String {
    if value.starts_with(['\t', '\r', '\n']) || value.trim_start().starts_with(['=', '+', '-', '@'])
    {
        format!("'{value}")
    } else {
        value.to_string()
    }
}
#[rustfmt::skip]
const CSV_SCALES: [f64; 41] = [
    1.0, 1.0, 1.0, 3.6, 1.0, 1.0, 100.0 / 255.0, 100.0 / 255.0, 100.0 / 255.0, 100.0 / 255.0,
    1.0, 1.0 / 9.81, 1.0 / 9.81, 1.0 / 9.81, 1.0 / 6894.75729, 100.0, 1.0 / 745.7, 1.0,
    100.0, 100.0, 100.0, 100.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0,
    5.0 / 9.0, 5.0 / 9.0, 5.0 / 9.0, 5.0 / 9.0, 1.0 / LAT_SCALE, 1.0 / LON_SCALE, 1.0,
];
fn fill_quad(dst: &mut [Option<f64>], v: &Value) {
    if let Some(arr) = v.as_array() {
        for (slot, elem) in dst.iter_mut().zip(arr.iter()) {
            *slot = number(elem);
        }
    }
}
pub fn export(metadata: &Value, points: &[Value]) -> ApiResult<Vec<u8>> {
    let mut writer = csv::WriterBuilder::new()
        .flexible(true)
        .terminator(csv::Terminator::CRLF)
        .from_writer(Vec::new());
    let raw_id = metadata["session_id"].as_str().unwrap_or("session");
    let id = sanitize_csv_cell(raw_id);
    let car = sanitize_csv_cell(metadata["car_name"].as_str().unwrap_or("Unknown Vehicle"));
    let mut record = |row: Vec<String>| {
        writer
            .write_record(row)
            .map_err(|e| ApiError::internal("MoTeC CSV export", e))
    };
    for row in [
        vec!["Format", "MoTeC CSV Log File", "Version", "1.00"],
        vec![
            "Device",
            "FH6 Horizon Tuner Telemetry",
            "Serial",
            "FH6-HORIZON-TUNER",
        ],
        vec!["Date", id.as_str(), "Time", "00:00:00"],
        vec!["Driver", "Driver", "Vehicle", car.as_str()],
    ] {
        record(row.into_iter().map(str::to_owned).collect())?;
    }
    record(vec![
        "Venue".into(),
        "Forza Circuit".into(),
        "Comment".into(),
        sanitize_csv_cell(&format!(
            "Exported Telemetry Session {raw_id} - Full 41 Channels"
        )),
    ])?;
    let mut intervals: Vec<f64> = points
        .windows(2)
        .filter_map(|p| {
            let a = number(&p[0]["time"])?;
            let b = number(&p[1]["time"])?;
            (b > a).then_some(b - a)
        })
        .collect();
    intervals.sort_by(f64::total_cmp);
    let sample_rate = if intervals.is_empty() {
        "unknown".into()
    } else {
        let mid = intervals.len() / 2;
        let median = if intervals.len() % 2 == 0 {
            (intervals[mid - 1] + intervals[mid]) / 2.0
        } else {
            intervals[mid]
        };
        format!("{:.3}", 1.0 / median)
    };
    record(vec!["Sample Rate".into(), sample_rate])?;
    drop(record);
    let mut bytes = writer
        .into_inner()
        .map_err(|e| ApiError::internal("MoTeC CSV export", e))?;
    bytes.extend_from_slice(b"\r\n");
    bytes.reserve(points.len().saturating_mul(256) + 1024);
    for get in [|c: &ChannelDef| c.name, |c: &ChannelDef| c.unit] {
        for (i, c) in MOTEC_CHANNELS.iter().enumerate() {
            if i > 0 {
                bytes.push(b',');
            }
            bytes.extend_from_slice(get(c).as_bytes());
        }
        bytes.extend_from_slice(b"\r\n");
    }
    // [PERF] Stream formatted CSV cells and scan each point once (0 per-point allocs/hashes).
    for p in points {
        let mut vals = [None::<f64>; 41];
        let (mut steer_pct, mut steer_raw) = (None, None);
        let (mut pwr, mut pwr_a, mut tq, mut tq_a) = (None, None, None, None);
        if let Some(obj) = p.as_object() {
            for (k, v) in obj {
                match k.as_str() {
                    "time" => vals[0] = number(v),
                    "lap_distance" => vals[1] = number(v),
                    "LapNumber" => vals[2] = number(v),
                    "SpeedMetersPerSecond" => vals[3] = number(v),
                    "CurrentEngineRpm" => vals[4] = number(v),
                    "Gear" => vals[5] = number(v),
                    "AccelInput" => vals[6] = number(v),
                    "BrakeInput" => vals[7] = number(v),
                    "ClutchInput" => vals[8] = number(v),
                    "HandBrakeInput" => vals[9] = number(v),
                    "steer_pct" if !v.is_null() => steer_pct = Some(number(v)),
                    "SteerInput" => steer_raw = number(v),
                    "AccelerationX" => vals[11] = number(v),
                    "AccelerationZ" => vals[12] = number(v),
                    "AccelerationY" => vals[13] = number(v),
                    "Boost" => vals[14] = number(v),
                    "Fuel" => vals[15] = number(v),
                    "PowerWatts" => pwr = Some(number(v)),
                    "Power" => pwr_a = number(v),
                    "TorqueNewtons" => tq = Some(number(v)),
                    "Torque" => tq_a = number(v),
                    "SuspTravel" => fill_quad(&mut vals[18..22], v),
                    "SuspensionTravelMeters" => fill_quad(&mut vals[22..26], v),
                    "TireSlipAngle" => fill_quad(&mut vals[26..30], v),
                    "TireSlipRatio" => fill_quad(&mut vals[30..34], v),
                    "TireTemp" => fill_quad(&mut vals[34..38], v),
                    "PositionZ" => vals[38] = number(v),
                    "PositionX" => vals[39] = number(v),
                    "PositionY" => vals[40] = number(v),
                    _ => {}
                }
            }
        }
        vals[10] = steer_pct.unwrap_or_else(|| steer_raw.map(|x| x * (100.0 / 127.0)));
        vals[16] = pwr.unwrap_or(pwr_a);
        vals[17] = tq.unwrap_or(tq_a);
        for (idx, (val, &s)) in vals.iter().zip(&CSV_SCALES).enumerate() {
            if idx > 0 {
                bytes.push(b',');
            }
            if let Some(v) = val {
                let _ = match idx {
                    2 | 4 | 5 => write!(&mut bytes, "{:.0}", v * s + 0.0),
                    34..=37 => write!(&mut bytes, "{:.3}", v * s - 32.0 * 5.0 / 9.0),
                    38 => write!(&mut bytes, "{:.7}", v * s + LAT),
                    39 => write!(&mut bytes, "{:.7}", v * s + LON),
                    _ => write!(&mut bytes, "{:.3}", v * s + 0.0),
                };
            }
        }
        bytes.extend_from_slice(b"\r\n");
    }
    Ok(bytes)
}
#[rustfmt::skip]
mod import_spec {
    use super::{LAT, LAT_SCALE, LON, LON_SCALE};
    pub const NORM_SCALES: [f64; 18] = [1.0, 1.0, 1.0, 1.0 / 3.6, 1.0, 1.0, 2.55, 2.55, 2.55, 2.55, 1.0, 9.81, 9.81, 9.81, 6894.75729, 0.01, 745.7, 1.0];
    pub const NORM_QUADS: [(usize, f64, f64); 5] = [(18, 0.01, 0.0), (22, 1.0, 0.0), (26, 1.0, 0.0), (30, 1.0, 0.0), (34, 1.8, 32.0)];
    pub const NORM_POS: [(usize, f64, f64); 3] = [(40, 1.0, 0.0), (39, LON_SCALE, -LON * LON_SCALE), (38, LAT_SCALE, -LAT * LAT_SCALE)];
    pub const STD_HEAD: [(usize, usize, f64); 6] = [(0, 0, 1.0), (1, 1, 1.0), (3, 3, 1.0 / 3.6), (10, 8, 1.0), (11, 9, 9.81), (12, 10, 9.81)];
    pub const STD_QUADS: [(usize, usize, f64, f64); 4] = [(18, 11, 0.01, 0.0), (26, 15, 1.0 / 57.29578, 0.0), (30, 19, 1.0, 0.0), (34, 23, 1.8, 32.0)];
    pub const STD_LONG: [(usize, f64); 8] = [(8, 1.0), (9, 1.0), (13, 9.81), (14, 6894.75729), (16, 745.7), (16, 745.7), (17, 1.0), (17, 1.0)];
}

/// Returns true iff finite integer `n` converts to `i64` without saturation (`-2^63 <= n < 2^63`),
/// guaranteeing `(n as i64) as f64 == n` round-trip fidelity for `gameLapNumber`.
/// Note: `i64::MAX as f64` rounds up to `2^63`, so strict `<` excludes `2^63` itself.
#[inline]
fn fits_exact_i64(n: f64) -> bool {
    n >= (i64::MIN as f64) && n < (i64::MAX as f64)
}

pub fn import(bytes: &[u8]) -> ApiResult<(Value, Vec<Value>)> {
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .from_reader(bytes);
    let mut metadata = json!({"session_id":"Unknown","car_name":"Unknown Vehicle","timestamp":0});
    let mut points = Vec::new();
    let mut headers = false;
    let mut units = false;
    let mut normalized = false;
    let (mut has_zero_lap, mut has_out_of_range_lap, mut row) =
        (false, false, csv::StringRecord::new());
    let mut template: Option<serde_json::Map<String, Value>> = None;
    // [PERF] Reuse StringRecord, clone pre-hashed Map templates without json!()/SipHash, and skip LapNumber re-scans unless Lap 0 or an out-of-range integer lap appears.
    while reader
        .read_record(&mut row)
        .map_err(|e| ApiError::invalid(e.to_string()))?
    {
        if !headers {
            if row.get(0) == Some("Time") {
                headers = true;
                normalized = row.iter().any(|h| h == "Normalized Slip Angle FL");
                continue;
            }
            if row.len() >= 4 {
                if row.get(0) == Some("Date") {
                    metadata["session_id"] = json!(row.get(1));
                } else if row.get(0) == Some("Driver") && row.get(2) == Some("Vehicle") {
                    metadata["car_name"] = json!(row.get(3));
                }
            }
            continue;
        }
        if !units {
            units = true;
            continue;
        }
        if row.len() < 27 {
            continue;
        }
        let tmpl = template.get_or_insert_with(|| {
            points.reserve(bytes.len() / 220);
            let keys = if normalized {
                "time lap_distance LapNumber SpeedMetersPerSecond CurrentEngineRpm Gear AccelInput BrakeInput ClutchInput HandBrakeInput steer_pct AccelerationX AccelerationZ AccelerationY Boost Fuel PowerWatts TorqueNewtons SuspTravel SuspensionTravelMeters TireSlipAngle TireSlipRatio TireTemp sourceSchema Power Torque PositionY PositionX PositionZ"
            } else {
                "time lap_distance SpeedMetersPerSecond steer_pct AccelerationX AccelerationZ LapNumber CurrentEngineRpm Gear AccelInput BrakeInput SuspTravel TireSlipAngle TireSlipRatio TireTemp clutch_pct handbrake_pct AccelerationY Boost PowerWatts Power TorqueNewtons Torque Fuel ClutchInput HandBrakeInput SuspensionTravelMeters"
            };
            keys.split_ascii_whitespace().map(|k| (k.to_owned(), Value::Null)).collect()
        });
        let cell = |i: usize| {
            row.get(i)
                .and_then(|s| (!s.is_empty()).then(|| s.parse::<f64>().ok()).flatten())
                .filter(|n| n.is_finite())
        };
        let mut p = tmpl.clone();
        let mut slots = p.values_mut();
        let mut set = |v: Value| *slots.next().unwrap() = v;
        if normalized {
            let get =
                |i: usize, s: f64, o: f64| cell(i).map_or(Value::Null, |n| Value::from(n * s + o));
            let mut power = Value::Null;
            let mut torque = Value::Null;
            for (i, &s) in import_spec::NORM_SCALES.iter().enumerate() {
                let val = cell(i).map_or(Value::Null, |n| {
                    let scaled = n * s + 0.0;
                    if i == 2 && scaled.fract() == 0.0 {
                        has_zero_lap |= scaled == 0.0;
                        // Contract: out-of-range integer laps stay f64 until post-scan so gameLapNumber
                        // preserves the raw input before LapNumber saturates to i64 bounds.
                        if fits_exact_i64(scaled) {
                            Value::from(scaled as i64)
                        } else {
                            has_out_of_range_lap = true;
                            Value::from(scaled)
                        }
                    } else {
                        Value::from(scaled)
                    }
                });
                if i == 16 {
                    power = val.clone();
                } else if i == 17 {
                    torque = val.clone();
                }
                set(val);
            }
            for &(st, s, o) in &import_spec::NORM_QUADS {
                set(Value::Array([0, 1, 2, 3].map(|d| get(st + d, s, o)).into()));
            }
            set("motec-csv/normalized-v1".into());
            set(power);
            set(torque);
            for &(i, s, o) in &import_spec::NORM_POS {
                set(get(i, s, o));
            }
        } else {
            let long = row.len() > 30;
            let f = |i: usize| cell(i).unwrap_or(0.0);
            let q = |st: usize, s: f64, o: f64| {
                Value::Array([0, 1, 2, 3].map(|d| Value::from(f(st + d) * s + o)).into())
            };
            for &(li, si, s) in &import_spec::STD_HEAD {
                set(Value::from(f(if long { li } else { si }) * s));
            }
            let lap = cell(2).unwrap_or(1.0) as i64;
            has_zero_lap |= lap == 0;
            set(Value::from(lap));
            for i in 4..8 {
                set(Value::from((f(i) * if i < 6 { 1.0 } else { 2.55 }) as i64));
            }
            for &(lb, sb, s, o) in &import_spec::STD_QUADS {
                set(q(if long { lb } else { sb }, s, o));
            }
            for &(i, s) in &import_spec::STD_LONG {
                set(Value::from(if long { f(i) * s } else { 0.0 }));
            }
            set(Value::from(if long { f(15) / 100.0 } else { 1.0 }));
            for i in [8, 9] {
                set(Value::from(if long { (f(i) * 2.55) as i64 } else { 0 }));
            }
            set(long
                .then(|| q(22, 1.0, 0.0))
                .unwrap_or_else(|| vec![0.0; 4].into()));
        }
        debug_assert!(slots.next().is_none());
        points.push(Value::Object(p));
    }
    if !has_zero_lap && !has_out_of_range_lap {
        return Ok((metadata, points));
    }
    let offset = i64::from(has_zero_lap);
    for point in &mut points {
        if let Some(lap) = point["LapNumber"]
            .as_f64()
            .filter(|n| n.is_finite() && n.fract() == 0.0)
        {
            if has_zero_lap {
                point["gameLapNumber"] = json!(lap);
            }
            point["LapNumber"] = json!((lap as i64).saturating_add(offset));
        }
    }
    Ok((metadata, points))
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResampledPoint {
    pub channels: [f64; 41],
}

impl ResampledPoint {
    pub fn time(&self) -> f64 {
        self.channels[0]
    }
}

pub struct ChannelDef {
    pub name: &'static str,
    pub short_name: &'static str,
    pub unit: &'static str,
}

pub const MOTEC_CHANNELS: [ChannelDef; 41] = [
    ChannelDef {
        name: "Time",
        short_name: "Time",
        unit: "s",
    },
    ChannelDef {
        name: "Distance",
        short_name: "Dist",
        unit: "m",
    },
    ChannelDef {
        name: "Lap Number",
        short_name: "Lap",
        unit: "",
    },
    ChannelDef {
        name: "Ground Speed",
        short_name: "Speed",
        unit: "km/h",
    },
    ChannelDef {
        name: "Engine RPM",
        short_name: "RPM",
        unit: "rpm",
    },
    ChannelDef {
        name: "Gear",
        short_name: "Gear",
        unit: "",
    },
    ChannelDef {
        name: "Throttle Pos",
        short_name: "Thr",
        unit: "%",
    },
    ChannelDef {
        name: "Brake Pos",
        short_name: "Brake",
        unit: "%",
    },
    ChannelDef {
        name: "Clutch Pos",
        short_name: "Clutch",
        unit: "%",
    },
    ChannelDef {
        name: "Handbrake Pos",
        short_name: "HBrake",
        unit: "%",
    },
    ChannelDef {
        name: "Steered Angle",
        short_name: "Steer",
        unit: "%",
    },
    ChannelDef {
        name: "G Force Lat",
        short_name: "GLat",
        unit: "G",
    },
    ChannelDef {
        name: "G Force Long",
        short_name: "GLong",
        unit: "G",
    },
    ChannelDef {
        name: "G Force Vert",
        short_name: "GVert",
        unit: "G",
    },
    ChannelDef {
        name: "Boost Pressure",
        short_name: "Boost",
        unit: "psi",
    },
    ChannelDef {
        name: "Fuel Level",
        short_name: "Fuel",
        unit: "%",
    },
    ChannelDef {
        name: "Engine Power",
        short_name: "Power",
        unit: "hp",
    },
    ChannelDef {
        name: "Engine Torque",
        short_name: "Torque",
        unit: "Nm",
    },
    ChannelDef {
        name: "Susp Pos FL",
        short_name: "SusPosFL",
        unit: "%",
    },
    ChannelDef {
        name: "Susp Pos FR",
        short_name: "SusPosFR",
        unit: "%",
    },
    ChannelDef {
        name: "Susp Pos RL",
        short_name: "SusPosRL",
        unit: "%",
    },
    ChannelDef {
        name: "Susp Pos RR",
        short_name: "SusPosRR",
        unit: "%",
    },
    ChannelDef {
        name: "Susp Travel FL",
        short_name: "SusTrvFL",
        unit: "m",
    },
    ChannelDef {
        name: "Susp Travel FR",
        short_name: "SusTrvFR",
        unit: "m",
    },
    ChannelDef {
        name: "Susp Travel RL",
        short_name: "SusTrvRL",
        unit: "m",
    },
    ChannelDef {
        name: "Susp Travel RR",
        short_name: "SusTrvRR",
        unit: "m",
    },
    ChannelDef {
        name: "Normalized Slip Angle FL",
        short_name: "SlipA_FL",
        unit: "normalized",
    },
    ChannelDef {
        name: "Normalized Slip Angle FR",
        short_name: "SlipA_FR",
        unit: "normalized",
    },
    ChannelDef {
        name: "Normalized Slip Angle RL",
        short_name: "SlipA_RL",
        unit: "normalized",
    },
    ChannelDef {
        name: "Normalized Slip Angle RR",
        short_name: "SlipA_RR",
        unit: "normalized",
    },
    ChannelDef {
        name: "Slip Ratio FL",
        short_name: "SlipR_FL",
        unit: "",
    },
    ChannelDef {
        name: "Slip Ratio FR",
        short_name: "SlipR_FR",
        unit: "",
    },
    ChannelDef {
        name: "Slip Ratio RL",
        short_name: "SlipR_RL",
        unit: "",
    },
    ChannelDef {
        name: "Slip Ratio RR",
        short_name: "SlipR_RR",
        unit: "",
    },
    ChannelDef {
        name: "Tire Temp FL",
        short_name: "TTempFL",
        unit: "°C",
    },
    ChannelDef {
        name: "Tire Temp FR",
        short_name: "TTempFR",
        unit: "°C",
    },
    ChannelDef {
        name: "Tire Temp RL",
        short_name: "TTempRL",
        unit: "°C",
    },
    ChannelDef {
        name: "Tire Temp RR",
        short_name: "TTempRR",
        unit: "°C",
    },
    ChannelDef {
        name: "GPS Latitude",
        short_name: "GPS_Lat",
        unit: "deg",
    },
    ChannelDef {
        name: "GPS Longitude",
        short_name: "GPS_Lon",
        unit: "deg",
    },
    ChannelDef {
        name: "GPS Altitude",
        short_name: "GPS_Alt",
        unit: "m",
    },
];

pub fn extract_point_channels(p: &Value) -> [f64; 41] {
    let mut ch = [0.0; 41];
    ch[0] = number(&p["time"]).unwrap_or(0.0);
    ch[1] = number(&p["lap_distance"])
        .or_else(|| number(&p["DistanceTraveled"]))
        .unwrap_or(0.0);
    ch[2] = number(&p["LapNumber"]).unwrap_or(1.0);
    ch[3] = number(&p["SpeedMetersPerSecond"])
        .map(|s| s * 3.6)
        .or_else(|| number(&p["speed"]))
        .unwrap_or(0.0);
    ch[4] = number(&p["CurrentEngineRpm"]).unwrap_or(0.0);
    ch[5] = number(&p["Gear"]).unwrap_or(0.0);
    ch[6] = number(&p["AccelInput"])
        .map(|a| a * (100.0 / 255.0))
        .or_else(|| number(&p["accel_pct"]))
        .unwrap_or(0.0);
    ch[7] = number(&p["BrakeInput"])
        .map(|b| b * (100.0 / 255.0))
        .or_else(|| number(&p["brake_pct"]))
        .unwrap_or(0.0);
    ch[8] = number(&p["ClutchInput"])
        .map(|c| c * (100.0 / 255.0))
        .or_else(|| number(&p["clutch_pct"]))
        .unwrap_or(0.0);
    ch[9] = number(&p["HandBrakeInput"])
        .map(|h| h * (100.0 / 255.0))
        .or_else(|| number(&p["handbrake_pct"]))
        .unwrap_or(0.0);
    ch[10] = if !p["steer_pct"].is_null() {
        number(&p["steer_pct"]).unwrap_or(0.0)
    } else {
        number(&p["SteerInput"]).unwrap_or(0.0) * (100.0 / 127.0)
    };
    ch[11] = number(&p["AccelerationX"]).unwrap_or(0.0) / 9.81;
    ch[12] = number(&p["AccelerationZ"]).unwrap_or(0.0) / 9.81;
    ch[13] = number(&p["AccelerationY"]).unwrap_or(0.0) / 9.81;
    ch[14] = number(&p["Boost"]).unwrap_or(0.0) / 6894.75729;
    ch[15] = number(&p["Fuel"]).unwrap_or(0.0) * 100.0;
    ch[16] = number(&p["PowerWatts"])
        .or_else(|| number(&p["Power"]))
        .unwrap_or(0.0)
        / 745.7;
    ch[17] = number(&p["TorqueNewtons"])
        .or_else(|| number(&p["Torque"]))
        .unwrap_or(0.0);
    for i in 0..4 {
        ch[18 + i] = p["SuspTravel"]
            .get(i)
            .or_else(|| p["NormalizedSuspensionTravel"].get(i))
            .and_then(number)
            .unwrap_or(0.0)
            * 100.0;
        ch[22 + i] = p["SuspensionTravelMeters"]
            .get(i)
            .and_then(number)
            .unwrap_or(0.0);
        ch[26 + i] = p["TireSlipAngle"].get(i).and_then(number).unwrap_or(0.0);
        ch[30 + i] = p["TireSlipRatio"].get(i).and_then(number).unwrap_or(0.0);
        ch[34 + i] = p["TireTemp"]
            .get(i)
            .and_then(number)
            .map(|t| (t - 32.0) * 5.0 / 9.0)
            .unwrap_or(0.0);
    }
    ch[38] = number(&p["PositionZ"]).unwrap_or(0.0) / LAT_SCALE + LAT;
    ch[39] = number(&p["PositionX"]).unwrap_or(0.0) / LON_SCALE + LON;
    ch[40] = number(&p["PositionY"]).unwrap_or(0.0);
    ch
}

/// Cap uniform 60 Hz MoTeC LD resampling to 2 hours (7,200 s * 60 Hz + 1 samples)
/// so corrupted or forged UDP/CSV timestamp gaps cannot trigger OOM aborts or u32 offset overflow.
pub const MAX_RESAMPLED_SAMPLES: usize = 432_001;

/// Resamples session points onto a uniform grid while rejecting non-finite or oversized spans
/// that would cause unbounded heap allocation (CWE-789 / CWE-400) or integer overflow.
pub fn try_resample_to_grid(points: &[Value], freq: f64) -> ApiResult<Vec<ResampledPoint>> {
    if points.is_empty() {
        return Ok(Vec::new());
    }
    if !freq.is_finite() {
        return Err(ApiError::invalid("Invalid MoTeC resampling frequency"));
    }
    let mut raw: Vec<[f64; 41]> = points.iter().map(extract_point_channels).collect();
    raw.sort_by(|a, b| a[0].total_cmp(&b[0]));
    if raw.len() == 1 {
        let mut ch = raw[0];
        ch[0] = 0.0;
        return Ok(vec![ResampledPoint { channels: ch }]);
    }

    let t_start = raw[0][0];
    let t_end = raw[raw.len() - 1][0];
    if t_end <= t_start || freq <= 0.0 {
        let mut ch = raw[0];
        ch[0] = 0.0;
        return Ok(vec![ResampledPoint { channels: ch }]);
    }

    let span = t_end - t_start;
    let steps_f = (span * freq).round();
    if !span.is_finite()
        || !steps_f.is_finite()
        || steps_f < 0.0
        || steps_f >= MAX_RESAMPLED_SAMPLES as f64
    {
        return Err(ApiError::invalid(
            "Session duration exceeds the maximum supported MoTeC LD export limit",
        ));
    }

    let dt = 1.0 / freq;
    let total_steps = steps_f as usize;
    let mut out = Vec::with_capacity(total_steps + 1);

    let mut idx = 0;
    for k in 0..=total_steps {
        let t_target = t_start + k as f64 * dt;
        let t_rel = k as f64 * dt;
        while idx + 1 < raw.len() && raw[idx + 1][0] <= t_target {
            idx += 1;
        }

        if idx + 1 >= raw.len() {
            let mut ch = raw[raw.len() - 1];
            ch[0] = t_rel;
            out.push(ResampledPoint { channels: ch });
            continue;
        }

        let t0 = raw[idx][0];
        let t1 = raw[idx + 1][0];
        let mut ch = [0.0; 41];
        ch[0] = t_rel;

        if t1 <= t0 {
            for c in 1..41 {
                ch[c] = raw[idx][c];
            }
        } else {
            let alpha = ((t_target - t0) / (t1 - t0)).clamp(0.0, 1.0);
            for c in 1..41 {
                if c == 2 || c == 5 {
                    ch[c] = raw[idx][c];
                } else {
                    ch[c] = (1.0 - alpha) * raw[idx][c] + alpha * raw[idx + 1][c];
                }
            }
        }
        out.push(ResampledPoint { channels: ch });
    }

    Ok(out)
}

pub fn resample_to_grid(points: &[Value], freq: f64) -> Vec<ResampledPoint> {
    try_resample_to_grid(points, freq).unwrap_or_default()
}

const HEADER_TEMPLATE_SIZE: usize = 13384;
const CHANNEL_META_SIZE: usize = 124;
const CHANNEL_COUNT: usize = 41;
const DATA_BASE: usize = HEADER_TEMPLATE_SIZE + CHANNEL_COUNT * CHANNEL_META_SIZE;

const TEMPLATE_RUNS: &[(usize, &str)] = &[
    (0, "40"),
    (8, "48340000105a"),
    (36, "e206"),
    (66, "40420f00e72e000041444c"),
    (82, "a40180004e0000006400010032332f31312f32303035"),
    (126, "30393a35333a3030"),
    (221, "20313141"),
    (285, "20"),
    (349, "2043616c646572"),
    (413, "20"),
    (1502, "2208d200000032"),
    (1572, "7365636f6e64207761726d7570"),
    (1635, "20"),
    (1644, "63"),
    (1762, "6932206461746120646179"),
    (1826, "32"),
    (
        1890,
        "43616c646572205061726b2c2032332f31312f30352c2066696e652073756e6e7920646179",
    ),
    (2914, "36130000482c"),
    (4918, "43616c646572"),
    (6016, "541f"),
    (8020, "313141"),
    (8084, "446179746f6e61"),
    (8216, "436172"),
    (8282, "0a0ac6077c0646057404e803"),
    (8304, "d007"),
];

fn encode_padded_bytes(s: &str, len: usize) -> Vec<u8> {
    let mut b = vec![0u8; len];
    let bytes = s.as_bytes();
    let n = bytes.len().min(len);
    b[..n].copy_from_slice(&bytes[..n]);
    b
}

pub fn format_beacon_time(seconds: f64) -> String {
    let micros = seconds * 1_000_000.0;
    if micros == 0.0 {
        return "0.00000000000000000E+00".to_string();
    }
    let s = format!("{:.17e}", micros);
    if let Some((mantissa, exp)) = s.split_once('e') {
        let exp_num: i32 = exp.parse().unwrap_or(0);
        let sign = if exp_num >= 0 { '+' } else { '-' };
        format!("{}E{}{:02}", mantissa, sign, exp_num.abs())
    } else {
        s
    }
}

pub fn format_lap_duration(seconds: f64) -> String {
    let total_ms = (seconds * 1000.0).round() as u64;
    let minutes = total_ms / 60000;
    let secs = (total_ms % 60000) / 1000;
    let ms = total_ms % 1000;
    format!("{minutes}:{secs:02}.{ms:03}")
}

pub fn generate_ldx_xml(laps: &[Value], points: &[Value]) -> String {
    let mut beacon_times: Vec<f64> = Vec::new();
    let mut completed_laps: Vec<&Value> = Vec::new();
    let mut starts = std::collections::BTreeMap::new();
    for point in points {
        if let (Some(lap), Some(time)) = (
            point.get("LapNumber").and_then(Value::as_i64),
            point
                .get("time")
                .and_then(Value::as_f64)
                .filter(|t| t.is_finite()),
        ) {
            starts.entry(lap).or_insert(time);
        }
    }
    let first_time = points
        .first()
        .and_then(|p| p["time"].as_f64())
        .unwrap_or(0.0);
    let last_time = points
        .last()
        .and_then(|p| p["time"].as_f64())
        .unwrap_or(first_time);
    let mut cursor = 0.0;
    for lap in laps {
        let complete = lap["complete"] == 1 || lap["complete"] == true;
        let duration = lap["lap_time"]
            .as_f64()
            .filter(|t| t.is_finite() && *t > 0.0);
        let number = lap["lap_number"].as_i64().unwrap_or(1);
        if let (true, Some(duration)) = (complete, duration) {
            let (start, end) = if points.is_empty() {
                (cursor, cursor + duration)
            } else if let Some(observed_start) = starts.get(&number) {
                let end = number
                    .checked_add(1)
                    .and_then(|next| starts.get(&next))
                    .copied()
                    .unwrap_or(observed_start + duration);
                (end - duration, end)
            } else {
                continue;
            };
            if points.is_empty() || (start >= first_time - 1e-4 && end <= last_time + 1e-4) {
                beacon_times.extend([(start - first_time).max(0.0), end - first_time]);
                completed_laps.push(lap);
            }
        }
        // Partial observations retain their elapsed position; they are never beacons.
        cursor += duration
            .or_else(|| lap["observed_span"].as_f64())
            .unwrap_or(0.0);
    }
    beacon_times.sort_by(f64::total_cmp);
    beacon_times.dedup_by(|a, b| (*a - *b).abs() < 1e-4);
    let total_laps = completed_laps.len();
    let fastest = completed_laps.iter().min_by(|a, b| {
        a["lap_time"]
            .as_f64()
            .unwrap()
            .total_cmp(&b["lap_time"].as_f64().unwrap())
    });
    let fastest_time = fastest
        .and_then(|lap| lap["lap_time"].as_f64())
        .unwrap_or(0.0);
    let fastest_lap = fastest
        .and_then(|lap| lap["lap_number"].as_u64())
        .unwrap_or(1);

    let mut xml = String::new();
    xml.push_str("<?xml version=\"1.0\"?>\r\n");
    xml.push_str(
        "<LDXFile Locale=\"English_Canada.1252\" DefaultLocale=\"C\" Version=\"1.6\">\r\n",
    );
    xml.push_str(" <Layers>\r\n");
    xml.push_str("  <Layer>\r\n");
    xml.push_str("   <MarkerBlock>\r\n");
    xml.push_str("    <MarkerGroup Name=\"Beacons\" Index=\"3\">\r\n");
    for (i, t) in beacon_times.iter().enumerate() {
        let name = i + 1;
        let btime = format_beacon_time(*t);
        xml.push_str(&format!(
            "     <Marker Version=\"100\" ClassName=\"BCN\" Name=\"{name}\" Flags=\"77\" Time=\"{btime}\"/>\r\n"
        ));
    }
    xml.push_str("    </MarkerGroup>\r\n");
    xml.push_str("   </MarkerBlock>\r\n");
    xml.push_str("   <RangeBlock/>\r\n");
    xml.push_str("  </Layer>\r\n");
    xml.push_str("  <Details>\r\n");
    xml.push_str(&format!(
        "   <String Id=\"Total Laps\" Value=\"{total_laps}\"/>\r\n"
    ));
    if fastest_time > 0.0 {
        let ft_str = format_lap_duration(fastest_time);
        xml.push_str(&format!(
            "   <String Id=\"Fastest Time\" Value=\"{ft_str}\"/>\r\n"
        ));
        xml.push_str(&format!(
            "   <String Id=\"Fastest Lap\" Value=\"{fastest_lap}\"/>\r\n"
        ));
    }
    xml.push_str("  </Details>\r\n");
    xml.push_str(" </Layers>\r\n");
    xml.push_str("</LDXFile>\r\n");

    xml
}

pub fn export_ld(
    metadata: &Value,
    points: &[Value],
    laps: &[Value],
) -> ApiResult<(Vec<u8>, Vec<u8>)> {
    let resampled = try_resample_to_grid(points, 60.0)?;
    let sample_count = resampled.len();
    let data_bytes = CHANNEL_COUNT
        .checked_mul(sample_count)
        .and_then(|n| n.checked_mul(4))
        .filter(|&len| {
            DATA_BASE
                .checked_add(len)
                .is_some_and(|end| u32::try_from(end).is_ok())
        })
        .ok_or_else(|| ApiError::invalid("MoTeC LD export exceeds 32-bit binary offset limit"))?;

    let mut header_buf = vec![0u8; HEADER_TEMPLATE_SIZE];
    for &(offset, hex_str) in TEMPLATE_RUNS {
        let bytes_len = hex_str.len() / 2;
        for i in 0..bytes_len {
            if let Ok(b) = u8::from_str_radix(&hex_str[i * 2..i * 2 + 2], 16) {
                if offset + i < HEADER_TEMPLATE_SIZE {
                    header_buf[offset + i] = b;
                }
            }
        }
    }

    let id = metadata["session_id"].as_str().unwrap_or("session");
    let car = metadata["car_name"].as_str().unwrap_or("Unknown Vehicle");
    let driver = metadata["driver"].as_str().unwrap_or("Driver");
    let venue = metadata["venue"]
        .as_str()
        .or_else(|| metadata["track_name"].as_str())
        .or_else(|| metadata["route_name"].as_str())
        .unwrap_or("Forza Circuit");
    let (computed_date, computed_time) = metadata
        .get("start_time")
        .or_else(|| metadata.get("timestamp"))
        .and_then(Value::as_f64)
        .and_then(|ts| chrono::DateTime::from_timestamp(ts as i64, 0))
        .map(|dt| {
            (
                dt.format("%d/%m/%Y").to_string(),
                dt.format("%H:%M:%S").to_string(),
            )
        })
        .unwrap_or_else(|| ("07/10/2026".to_string(), "00:00:00".to_string()));
    let date_str = metadata["date"].as_str().unwrap_or(&computed_date);
    let time_str = metadata["time"].as_str().unwrap_or(&computed_time);

    let channel_data_ptr = DATA_BASE as u32;

    header_buf[0..4].copy_from_slice(&0x40u32.to_le_bytes());
    header_buf[4..8].copy_from_slice(&0u32.to_le_bytes());
    header_buf[8..12].copy_from_slice(&(HEADER_TEMPLATE_SIZE as u32).to_le_bytes());
    header_buf[12..16].copy_from_slice(&channel_data_ptr.to_le_bytes());
    header_buf[16..36].fill(0);
    header_buf[36..40].copy_from_slice(&1762u32.to_le_bytes());
    header_buf[40..64].fill(0);
    header_buf[64..66].copy_from_slice(&0u16.to_le_bytes());
    header_buf[66..68].copy_from_slice(&0x4240u16.to_le_bytes());
    header_buf[68..70].copy_from_slice(&0x000fu16.to_le_bytes());
    header_buf[70..74].copy_from_slice(&12007u32.to_le_bytes());
    header_buf[74..82].copy_from_slice(&encode_padded_bytes("ADL", 8));
    header_buf[82..84].copy_from_slice(&420u16.to_le_bytes());
    header_buf[84..86].copy_from_slice(&0x0080u16.to_le_bytes());
    header_buf[86..90].copy_from_slice(&(CHANNEL_COUNT as u32).to_le_bytes());
    header_buf[90..94].copy_from_slice(&0x00010064u32.to_le_bytes());
    header_buf[94..110].copy_from_slice(&encode_padded_bytes(date_str, 16));
    header_buf[110..126].fill(0);
    header_buf[126..142].copy_from_slice(&encode_padded_bytes(time_str, 16));
    header_buf[142..158].fill(0);
    header_buf[158..222].copy_from_slice(&encode_padded_bytes(driver, 64));
    header_buf[222..286].copy_from_slice(&encode_padded_bytes(car, 64));
    header_buf[286..350].fill(0);
    header_buf[350..414].copy_from_slice(&encode_padded_bytes(venue, 64));
    header_buf[414..478].fill(0);
    header_buf[478..1502].fill(0);
    header_buf[1502..1506].copy_from_slice(&0x00d20822u32.to_le_bytes());
    header_buf[1506..1508].copy_from_slice(&0u16.to_le_bytes());
    header_buf[1508..1572].copy_from_slice(&encode_padded_bytes(id, 64));
    let short_comment = format!("Exported Telemetry {id}");
    header_buf[1572..1636].copy_from_slice(&encode_padded_bytes(&short_comment, 64));
    header_buf[1636..1644].fill(0);
    header_buf[1644] = 99;

    let mut meta_buf = Vec::with_capacity(CHANNEL_COUNT * CHANNEL_META_SIZE);
    for i in 0..CHANNEL_COUNT {
        let prev_addr: u32 = if i == 0 {
            0
        } else {
            (HEADER_TEMPLATE_SIZE + (i - 1) * CHANNEL_META_SIZE) as u32
        };
        let next_addr: u32 = if i == CHANNEL_COUNT - 1 {
            0
        } else {
            (HEADER_TEMPLATE_SIZE + (i + 1) * CHANNEL_META_SIZE) as u32
        };
        let data_addr: u32 = (DATA_BASE + i * sample_count * 4) as u32;

        meta_buf.extend_from_slice(&prev_addr.to_le_bytes());
        meta_buf.extend_from_slice(&next_addr.to_le_bytes());
        meta_buf.extend_from_slice(&data_addr.to_le_bytes());
        meta_buf.extend_from_slice(&(sample_count as u32).to_le_bytes());

        meta_buf.extend_from_slice(&4u16.to_le_bytes());
        meta_buf.extend_from_slice(&5u16.to_le_bytes());
        meta_buf.extend_from_slice(&4u16.to_le_bytes());
        meta_buf.extend_from_slice(&60u16.to_le_bytes());
        meta_buf.extend_from_slice(&0i16.to_le_bytes());
        meta_buf.extend_from_slice(&1i16.to_le_bytes());
        meta_buf.extend_from_slice(&1i16.to_le_bytes());
        meta_buf.extend_from_slice(&0i16.to_le_bytes());

        meta_buf.extend_from_slice(&encode_padded_bytes(MOTEC_CHANNELS[i].name, 32));
        meta_buf.extend_from_slice(&encode_padded_bytes(MOTEC_CHANNELS[i].short_name, 8));
        meta_buf.extend_from_slice(&encode_padded_bytes(MOTEC_CHANNELS[i].unit, 12));

        meta_buf.push(0xc9);
        meta_buf.extend_from_slice(&[0u8; 39]);
    }

    let mut data_buf = Vec::with_capacity(data_bytes);
    for i in 0..CHANNEL_COUNT {
        for pt in &resampled {
            let val = pt.channels[i] as f32;
            data_buf.extend_from_slice(&val.to_le_bytes());
        }
    }

    let mut ld_bytes = Vec::with_capacity(header_buf.len() + meta_buf.len() + data_buf.len());
    ld_bytes.extend_from_slice(&header_buf);
    ld_bytes.extend_from_slice(&meta_buf);
    ld_bytes.extend_from_slice(&data_buf);

    let ldx_xml = generate_ldx_xml(laps, points);

    Ok((ld_bytes, ldx_xml.into_bytes()))
}
