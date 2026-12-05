use serde_json::{json, Value};
use std::cmp::Ordering;
pub const ROAD_ANALYSIS_VERSION: &str = "road-observations/v1";
fn num(v: Option<&Value>) -> Option<f64> {
    let n = v?.as_f64()?;
    n.is_finite().then_some(n)
}
fn point_time(p: &Value) -> Option<f64> {
    num(p.get("TimestampMS"))
        .map(|x| x / 1000.0)
        .or_else(|| num(p.get("time")))
}
fn weights(points: impl Iterator<Item = (Option<f64>, bool)>) -> (Vec<f64>, Value) {
    let mut w = Vec::new();
    let (mut gaps, mut dup, mut reg, mut miss) = (0.0, 0, 0, 0);
    let mut previous: Option<(Option<f64>, bool)> = None;
    let mut count = 0;
    for point in points {
        count += 1;
        let Some(previous_point) = previous else {
            previous = Some(point);
            continue;
        };
        let (Some(a), Some(b)) = (previous_point.0, point.0) else {
            miss += 1;
            w.push(0.0);
            previous = Some(point);
            continue;
        };
        let d = b - a;
        if d == 0.0 {
            dup += 1;
            w.push(0.0);
        } else if d < 0.0 {
            reg += 1;
            w.push(0.0);
        } else if d > 0.5 {
            gaps += d;
            w.push(0.0);
        } else if previous_point.1 && point.1 {
            w.push(d);
        } else {
            w.push(0.0);
        }
        previous = Some(point);
    }
    if count > 0 {
        w.push(0.0);
    }
    let observed = w.iter().sum::<f64>();
    (
        w,
        json!({"observedSeconds":observed,"gapSeconds":gaps,"duplicateTimestamps":dup,"timestampRegressions":reg,"missingTimeIntervals":miss}),
    )
}
fn dist(vals: impl IntoIterator<Item = Option<f64>>, w: &[f64]) -> Value {
    let mut exposure = 0.0;
    let mut weighted_sum = 0.0;
    // [PERF] Pre-size output vector to avoid geometric reallocations (~11 reallocs per 10k-point call).
    let mut x = Vec::with_capacity(w.len());
    for (value, weight) in vals.into_iter().zip(w) {
        if let Some(value) = value.filter(|_| *weight > 0.0) {
            exposure += *weight;
            weighted_sum += value * *weight;
            x.push((value, *weight));
        }
    }
    if exposure == 0.0 {
        return json!({"observedSeconds":0.0,"mean":null,"p05":null,"p50":null,"p95":null});
    }
    x.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(Ordering::Equal));
    let thresholds = [0.05 * exposure, 0.5 * exposure, 0.95 * exposure];
    let mut percentiles = [None; 3];
    let mut accumulated = 0.0;
    for (value, weight) in x {
        accumulated += weight;
        for (index, threshold) in thresholds.iter().enumerate() {
            if percentiles[index].is_none() && accumulated >= *threshold {
                percentiles[index] = Some(value);
            }
        }
    }
    json!({"observedSeconds":exposure,"mean":weighted_sum/exposure,"p05":percentiles[0],"p50":percentiles[1],"p95":percentiles[2]})
}
fn events(
    vals: impl IntoIterator<Item = Option<f64>>,
    w: &[f64],
    above: Option<f64>,
    below: Option<f64>,
    strict: bool,
    absolute: bool,
) -> Value {
    let (mut count, mut total, mut longest, mut current, mut valid): (i64, f64, f64, f64, f64) =
        (0, 0.0, 0.0, 0.0, 0.0);
    for (v, wt) in vals.into_iter().zip(w) {
        if *wt <= 0.0 || v.is_none() {
            current = 0.0;
            continue;
        }
        let x = if absolute {
            v.unwrap().abs()
        } else {
            v.unwrap()
        };
        valid += wt;
        let on = above.is_some_and(|t| if strict { x > t } else { x >= t })
            || below.is_some_and(|t| x <= t);
        if !on {
            current = 0.0;
            continue;
        }
        if current == 0.0 {
            count += 1
        };
        current += wt;
        total += wt;
        longest = longest.max(current);
    }
    json!({"count":if valid>0.0{json!(count)}else{Value::Null},"seconds":if valid>0.0{json!(total)}else{Value::Null},"longestSeconds":if valid>0.0{json!(longest)}else{Value::Null},"observedSeconds":valid})
}
pub fn summarize_road_observations(points: &[Value]) -> Value {
    let n = points.len();
    let (mut td, mut lap_rows) = (Vec::with_capacity(n), Vec::with_capacity(n));
    let mut channel_vals: [Vec<Option<f64>>; 13] = std::array::from_fn(|_| Vec::with_capacity(n));
    let [mut tc, mut travel, mut slip, mut angle]: [[Vec<Option<f64>>; 4]; 4] =
        std::array::from_fn(|_| std::array::from_fn(|_| Vec::with_capacity(n)));
    // [PERF] Single object scan for channels, wheels, timing weights, and lap metadata.
    for point in points {
        let (mut ts_ms, mut t_rel, mut lap, mut curr, mut last) = (None, None, None, None, None);
        let (mut row, mut wh) = ([None; 13], [None; 5]);
        for (key, value) in point.as_object().into_iter().flatten() {
            match key.as_str() {
                "SpeedMetersPerSecond" => row[0] = num(Some(value)),
                "CurrentEngineRpm" => row[1] = num(Some(value)),
                "PowerWatts" => row[2] = num(Some(value)),
                "TorqueNewtons" => row[3] = num(Some(value)),
                "AccelerationX" => row[4] = num(Some(value)),
                "AccelerationY" => row[5] = num(Some(value)),
                "AccelerationZ" => row[6] = num(Some(value)),
                "AngularVelocityY" => row[7] = num(Some(value)),
                "AccelInput" => row[8] = num(Some(value)),
                "BrakeInput" => row[9] = num(Some(value)),
                "SteerInput" => row[10] = num(Some(value)),
                "ClutchInput" => row[11] = num(Some(value)),
                "HandBrakeInput" => row[12] = num(Some(value)),
                "TimestampMS" => ts_ms = num(Some(value)),
                "time" => t_rel = num(Some(value)),
                "LapNumber" => lap = num(Some(value)),
                "CurrentLap" => curr = num(Some(value)),
                "LastLap" => last = num(Some(value)),
                "TireTemp" => wh[0] = value.as_array(),
                "NormalizedSuspensionTravel" => wh[1] = value.as_array(),
                "SuspTravel" => wh[2] = value.as_array(),
                "TireSlipRatio" => wh[3] = value.as_array(),
                "TireSlipAngle" => wh[4] = value.as_array(),
                _ => {}
            }
        }
        for i in 0..4 {
            tc[i].push(num(wh[0].and_then(|a| a.get(i))).map(|x| (x - 32.0) * 5.0 / 9.0));
            travel[i].push(num(wh[1].or(wh[2]).and_then(|a| a.get(i))));
            slip[i].push(num(wh[3].and_then(|a| a.get(i))));
            angle[i].push(num(wh[4].and_then(|a| a.get(i))));
        }
        for i in 0..13 {
            channel_vals[i].push(row[i]);
        }
        let t = ts_ms.map(|x| x / 1000.0).or(t_rel);
        td.push((t, row[0].is_some_and(|x| x > 2.0)));
        lap_rows.push([lap, curr, last, t, row[0]]);
    }
    let (w, q) = weights(td.into_iter());
    let initial = w.iter().position(|x| *x > 0.0);
    let total = w.iter().sum::<f64>();
    let edge = 10.0_f64.min(total / 3.0);
    let mut cumulative = 0.0;
    let end_weights: Vec<_> = w
        .iter()
        .map(|weight| {
            let end_weight = 0.0_f64.max((cumulative + *weight - (total - edge)).min(*weight));
            cumulative += *weight;
            end_weight
        })
        .collect();
    const CHANNEL_FIELDS: [&str; 13] = [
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
    let mut ws = serde_json::Map::new();
    for (i, name) in ["FL", "FR", "RL", "RR"].iter().enumerate() {
        let start = initial.and_then(|j| tc[i][j]);
        let end = dist(tc[i].iter().copied(), &end_weights)
            .get("mean")
            .and_then(Value::as_f64);
        let change = start.zip(end).map(|(a, b)| b - a);
        ws.insert(name.to_string(),json!({"temperatureC":dist(tc[i].iter().copied(),&w),"startTemperatureC":start,"endTemperatureC":end,"temperatureChangeC":change,"normalizedTravel":dist(travel[i].iter().copied(),&w),"nearCompression":events(travel[i].iter().copied(),&w,Some(0.95),None,false,false),"nearExtension":events(travel[i].iter().copied(),&w,None,Some(0.05),false,false),"normalizedRatio":dist(slip[i].iter().copied(),&w),"normalizedAngle":dist(angle[i].iter().copied(),&w),"ratioAboveOne":events(slip[i].iter().copied(),&w,Some(1.0),None,true,true),"angleAboveOne":events(angle[i].iter().copied(),&w,Some(1.0),None,true,true)}));
    }
    let mut channels = serde_json::Map::new();
    for (ci, f) in CHANNEL_FIELDS.iter().enumerate() {
        channels.insert((*f).into(), dist(channel_vals[ci].iter().copied(), &w));
    }
    json!({"methodVersion":ROAD_ANALYSIS_VERSION,"sampleCount":n,"quality":q,"wheels":ws,"laps":summarize_laps_rows(&lap_rows),"channels":channels})
}

pub fn summarize_laps(points: &[Value]) -> Vec<Value> {
    let f = ["LapNumber", "CurrentLap", "LastLap", "SpeedMetersPerSecond"];
    let mut rows = Vec::with_capacity(points.len());
    for p in points {
        let g = |k| num(p.get(k));
        rows.push([g(f[0]), g(f[1]), g(f[2]), point_time(p), g(f[3])]);
    }
    summarize_laps_rows(&rows)
}
fn summarize_laps_rows(rows: &[[Option<f64>; 5]]) -> Vec<Value> {
    let mut groups = std::collections::BTreeMap::<i64, Vec<(Option<f64>, Option<f64>)>>::new();
    let mut starts = std::collections::HashSet::new();
    let mut times = std::collections::HashMap::new();
    let (mut previous, mut previous_last, mut pending) = (None, None, None);
    for &[lap, curr, last, time, speed] in rows {
        let Some(index) = lap
            .filter(|x| *x >= 0.0 && x.fract() == 0.0)
            .map(|x| x as i64)
        else {
            continue;
        };
        if previous.is_some_and(|x| index < x) {
            break;
        }
        if previous.is_some_and(|x| index > x) {
            pending = (index == previous.unwrap() + 1).then_some(previous.unwrap());
        }
        if let Some(i) = pending {
            if let Some(last) = last {
                if last > 0.0 && Some(last) != previous_last {
                    times.insert(i, last);
                    pending = None;
                }
            }
        }
        if let Some(last) = last {
            previous_last = Some(last);
        }
        previous = Some(index);
        groups.entry(index).or_default().push((time, speed));
        if curr.is_some_and(|x| x >= 0.0 && x <= 0.5) {
            starts.insert(index);
        }
    }
    groups
        .into_iter()
        .map(|(index, group)| {
            let (mut min_time, mut max_time, mut max_speed) = (None, None, None);
            for &(time, speed) in &group {
                if let Some(time) = time {
                    min_time = Some(min_time.map_or(time, |value: f64| value.min(time)));
                    max_time = Some(max_time.map_or(time, |value: f64| value.max(time)));
                }
                if let Some(speed) = speed {
                    max_speed = Some(max_speed.map_or(speed * 3.6, |value: f64| value.max(speed * 3.6)));
                }
            }
            let (w, quality) = weights(group.iter().map(|&(t, s)| (t, s.is_some_and(|x| x > 2.0))));
            let mean = dist(group.iter().map(|p| p.1), &w)["mean"].as_f64();
            json!({
                "lapIndex": index,
                "lapNumber": index + 1,
                "lapTimeSeconds": times.get(&index),
                "lapTimeSource": if times.contains_key(&index) { "game-lastlap" } else { "unavailable" },
                "startObserved": starts.contains(&index),
                "endObserved": times.contains_key(&index),
                "complete": starts.contains(&index) && times.contains_key(&index),
                "observedSpanSeconds": min_time.zip(max_time).map(|(min, max)| max - min),
                "maxSpeedKmh": max_speed,
                "meanSpeedKmh": mean.map(|x| x * 3.6),
                "observedSeconds": quality["observedSeconds"],
                "gapSeconds": quality["gapSeconds"],
                "duplicateTimestamps": quality["duplicateTimestamps"],
                "timestampRegressions": quality["timestampRegressions"],
                "missingTimeIntervals": quality["missingTimeIntervals"]
            })
        })
        .collect()
}
