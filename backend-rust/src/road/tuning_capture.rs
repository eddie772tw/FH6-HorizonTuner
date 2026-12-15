use super::store::RoadStore;
use crate::error::{ApiError, ApiResult};
use crate::telemetry::TelemetryStore;
use serde_json::{json, Map, Value};

use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

#[rustfmt::skip]
const PAIRS: [(&str, &str); 44] = [
    ("timestampMS","TimestampMS"),("isRaceOn","IsRaceOn"),("carOrdinal","CarOrdinal"),("speedMps","SpeedMetersPerSecond"),("rpm","CurrentEngineRpm"),("gear","Gear"),("accelInput","AccelInput"),("brakeInput","BrakeInput"),("clutchInput","ClutchInput"),("handBrakeInput","HandBrakeInput"),("steerInput","SteerInput"),("accelerationX","AccelerationX"),("accelerationY","AccelerationY"),("accelerationZ","AccelerationZ"),("velocityX","VelocityX"),
    ("velocityY","VelocityY"),("velocityZ","VelocityZ"),("positionX","PositionX"),("positionY","PositionY"),("positionZ","PositionZ"),("lapNumber","LapNumber"),("currentRaceTime","CurrentRaceTime"),("normalizedSuspensionTravel","NormalizedSuspensionTravel"),("tireSlipRatio","TireSlipRatio"),("tireSlipAngle","TireSlipAngle"),("tireTemp","TireTemp"),("tireCombinedSlip","TireCombinedSlip"),("surfaceRumble","SurfaceRumble"),("powerWatts","PowerWatts"),("torqueNewtons","TorqueNewtons"),
    ("engineMaxRpm","EngineMaxRpm"),("engineIdleRpm","EngineIdleRpm"),("performanceIndex","CarPerformanceIndex"),("carClass","CarClass"),("drivetrainType","DrivetrainType"),("currentLap","CurrentLap"),("lastLap","LastLap"),("distanceTraveled","DistanceTraveled"),("yaw","Yaw"),("pitch","Pitch"),("roll","Roll"),("suspensionTravelMeters","SuspensionTravelMeters"),("wheelRotationSpeed","WheelRotationSpeed"),("wheelOnRumbleStrip","WheelOnRumbleStrip"),
];
const ANGULAR: [&str; 3] = ["AngularVelocityX", "AngularVelocityY", "AngularVelocityZ"];

#[rustfmt::skip]
struct CaptureCache { tpl: Map<String, Value>, slots: HashMap<&'static str, usize>, vm: [[String; 4]; 9], ch: HashSet<String> }

#[rustfmt::skip]
static CACHE: LazyLock<CaptureCache> = LazyLock::new(|| {
    let (mut tpl, mut slots) = (Map::with_capacity(47), HashMap::with_capacity(48));
    for (i, &(t, s)) in PAIRS.iter().enumerate() { tpl.insert(t.into(), Value::Null); slots.insert(s, i); }
    for k in ["angularVelocity", "missingChannels", "sourceSchema"] { tpl.insert(k.into(), Value::Null); }
    for (j, &s) in ANGULAR.iter().chain(&["TelemetrySchema"]).enumerate() { slots.insert(s, 44 + j); }
    let ch = slots.keys().map(|&k| k.to_owned()).collect();
    let vm = std::array::from_fn(|vi| std::array::from_fn(|j| format!("{}.{j}", PAIRS[if vi < 6 { 22 + vi } else { 35 + vi }].1)));
    CaptureCache { tpl, slots, vm, ch }
});

#[rustfmt::skip]
macro_rules! fill_channels {
    (s $dst:expr, $slots:expr, $pairs:expr, $miss:expr, $fb:expr) => {
        for (&slot, &(_, s)) in $slots.iter().zip($pairs) {
            *$dst.next().unwrap() = match slot {
                Some(v) if !v.is_null() => v.clone(),
                _ => { $miss.push(Value::String(s.into())); $fb }
            };
        }
    };
    (v $dst:expr, $slots:expr, $vm:expr, $miss:expr, $fb:expr) => {
        for (slot, names) in $slots.iter().zip($vm) {
            let (arr, mut vec) = (slot.and_then(Value::as_array), Vec::with_capacity(4));
            for (j, name) in names.iter().enumerate() {
                match arr.and_then(|x| x.get(j)).filter(|x| !x.is_null()) {
                    Some(v) => vec.push(v.clone()),
                    None => { vec.push($fb); $miss.push(Value::String(name.clone())); }
                }
            }
            *$dst.next().unwrap() = Value::Array(vec);
        }
    };
}

/// Preserve the existing tuning-capture/v1 channel names and explicit missing data.
// [PERF] Single-pass slot extraction + pre-hashed template + preformatted vector keys avoid
// 47 IndexMap lookups, map reallocs, and 36 format!() calls; split loops aid LLVM optimization.
pub fn capture_sample(point: &Value) -> Value {
    let c = &*CACHE;
    let mut slots: [Option<&Value>; 48] = [None; 48];
    if let Some(obj) = point.as_object() {
        for (k, v) in obj {
            if let Some(&i) = c.slots.get(k.as_str()) {
                slots[i] = Some(v);
            }
        }
    }
    let (mut out, mut missing) = (c.tpl.clone(), Vec::with_capacity(64));
    let mut dst = out.values_mut();
    fill_channels!(s dst, slots[..22], &PAIRS[..22], missing, Value::from(0));
    fill_channels!(v dst, slots[22..28], &c.vm[..6], missing, Value::from(0));
    fill_channels!(s dst, slots[28..41], &PAIRS[28..41], missing, Value::Null);
    fill_channels!(v dst, slots[41..44], &c.vm[6..], missing, Value::Null);
    let mut angular = Vec::with_capacity(3);
    for (j, &key) in ANGULAR.iter().enumerate() {
        let v = slots[44 + j].cloned().unwrap_or(Value::Null);
        if v.is_null() {
            missing.push(Value::String(key.into()));
        }
        angular.push(v);
    }
    *dst.next().unwrap() = Value::Array(angular);
    *dst.next().unwrap() = Value::Array(missing);
    *dst.next().unwrap() = slots[47]
        .filter(|v| !v.is_null())
        .cloned()
        .unwrap_or_else(|| Value::String("unknown".into()));
    Value::Object(out)
}

pub fn export_road_capture(
    service: &TelemetryStore,
    store: &RoadStore,
    workflow_id: &str,
    run_id: &str,
) -> ApiResult<Value> {
    let workflow = store.get(workflow_id, Some("workflow"), None)?;
    let run = store.get(run_id, Some("run"), Some(workflow_id))?;
    let sid = run["sessionId"].as_str().unwrap_or("");
    let points = service
        .get_telemetry_points_filtered(sid, None, 1, Some(&CACHE.ch))
        .map_err(|e| ApiError::internal("Operation failed", e))?;
    let created = run["createdAt"].as_f64().unwrap_or(0.0);
    let captured_at = chrono::DateTime::from_timestamp(
        created.trunc() as i64,
        (created.fract().abs() * 1_000_000_000.0) as u32,
    )
    .map(|x| x.to_rfc3339())
    .unwrap_or_else(|| created.to_string());
    let event = workflow.get("event").cloned().unwrap_or_else(|| json!({}));
    let identity = workflow
        .get("identity")
        .cloned()
        .unwrap_or_else(|| json!({}));
    Ok(
        json!({"schemaVersion":"tuning-capture/v1","capturedAt":captured_at,"metadata":{"label":run_id,"purpose":"road-setup-verification","carId":identity.get("ordinal").map(Value::to_string).unwrap_or_else(||"null".into()),"gameBuild":workflow.get("gameBuild").cloned().unwrap_or_else(||Value::String("unknown".into())),"installedParts":workflow.get("configuration").cloned().unwrap_or_else(||Value::String("unknown".into())),"tireType":"unknown","surface":"unknown","weather":event.get("conditions").cloned().unwrap_or_else(||Value::String("unknown".into())),"eventType":event.get("format").cloned().unwrap_or(Value::Null),"track":event.get("name").cloned().unwrap_or(Value::Null),"shareCode":"unknown","driverAssists":event.get("driverAssists").cloned().unwrap_or_else(||Value::String("unknown".into())),"notes":"Decoded samples; see recording and parent references."},"samples":points.iter().map(|p|capture_sample(p)).collect::<Vec<_>>(),"recording":service.get_session_metadata(sid).map_err(|e| ApiError::internal("Operation failed", e))?,"references":{"workflowId":workflow_id,"runId":run_id,"setupId":run["setupId"].clone(),"calibrationSchema":"tuning-calibration/v1"}}),
    )
}
