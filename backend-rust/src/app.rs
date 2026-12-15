use crate::{
    assets,
    companion::CompanionService,
    config_service::{lock, ConfigService},
    diagnostics::{self, Metrics},
    error::{ApiError, ApiResult},
    motec,
    native::NativeServices,
    network::{ApiRequest, ApiResponse, Backend},
    persistence::Persistence,
    road::{RoadService, RoadStore},
    storage,
    telemetry::{
        self, DragRecorder, DynoQualityGateRegistry, RaceRecorder, RaceRecorderConfig,
        RecorderCommand, TelemetryStore,
    },
};
use serde_json::{json, Value};
use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex},
    time::Instant,
};
use tokio::sync::{broadcast, watch};

fn database_error(error: String) -> ApiError {
    ApiError::internal("Database operation failed", error)
}

// [PERF] Format i64 into a stack buffer without heap-allocating a String in the 60Hz worker.
fn format_i64(n: i64, buf: &mut [u8; 24]) -> &str {
    if n == 0 {
        return "0";
    }
    let neg = n < 0;
    let mut i = buf.len();
    let mut u = if neg { n.unsigned_abs() } else { n as u64 };
    while u > 0 {
        i -= 1;
        buf[i] = b'0' + (u % 10) as u8;
        u /= 10;
    }
    if neg {
        i -= 1;
        buf[i] = b'-';
    }
    std::str::from_utf8(&buf[i..]).unwrap_or("0")
}
pub use crate::profile_io::MAX_CACHED_PROFILES;
pub const MAX_UDP_AUTO_CREATED_PROFILES: usize = 32;
struct Engine {
    race: RaceRecorder,
    drag: DragRecorder,
    road: RoadService,
    dyno: DynoQualityGateRegistry,
    last_profile_save: Instant,
    udp_profiles: std::collections::BTreeMap<String, (bool, bool)>,
    udp_persisted_new: usize,
}
pub struct App {
    pub auto_tune: crate::auto_tune::AutoTune,
    pub config: Arc<ConfigService>,
    pub tuning_evidence: crate::tuning::evidence::EvidenceService,
    pub database: Arc<TelemetryStore>,
    pub native: NativeServices,
    pub companion: Arc<CompanionService>,
    pub companion_supported: bool,
    companion_workflow: Mutex<crate::companion_workflow::CompanionWorkflow>,
    companion_usb_operation: Mutex<()>,
    pub metrics: Mutex<Metrics>,
    pub telemetry_binding: Mutex<crate::platform::TelemetryBinding>,
    engine: Mutex<Engine>,
    telemetry: watch::Sender<Option<Arc<Value>>>,
    epoch: Instant,
    mcp: Mutex<crate::mcp::McpServer>,
    persistence: Persistence,
}
impl App {
    pub fn new(root: &Path) -> ApiResult<Arc<Self>> {
        Self::with_companion_support(root, true)
    }

    pub fn with_companion_support(root: &Path, companion_supported: bool) -> ApiResult<Arc<Self>> {
        let config = Arc::new(ConfigService::new(root)?);
        let database = Arc::new(
            TelemetryStore::new(&root.join("telemetry_sessions.db")).map_err(database_error)?,
        );
        let mut road = RoadService::new(
            database.clone(),
            RoadStore::new(
                root.join("telemetry_sessions.db")
                    .to_string_lossy()
                    .into_owned(),
            )?,
        );
        road.recover()?;
        let tuning_evidence = crate::tuning::evidence::EvidenceService {
            store: road.store.clone(),
        };
        let mut drag = DragRecorder::default();
        drag.set_context(&Value::Null, &config.car_database);
        let engine = Engine {
            race: RaceRecorder::new_with_context(
                RaceRecorderConfig::default(),
                config.settings(),
                config.car_database.clone(),
            ),
            drag,
            road,
            dyno: DynoQualityGateRegistry::default(),
            last_profile_save: Instant::now(),
            udp_profiles: std::collections::BTreeMap::new(),
            udp_persisted_new: 0,
        };
        let (telemetry, _) = watch::channel(None);
        let native = NativeServices::for_data_root(root);
        if let Some(device) = config.hud()["audioDeviceId"].as_str() {
            let _ = native.set_audio_device(device);
        }
        let companion = Arc::new(CompanionService::new(root, 8001));
        let persistence = Persistence::new(database.clone()).map_err(database_error)?;
        Ok(Arc::new(Self {
            auto_tune: crate::auto_tune::AutoTune::new(root),
            config,
            tuning_evidence,
            database,
            native,
            companion,
            companion_supported,
            companion_workflow: Mutex::new(crate::companion_workflow::CompanionWorkflow::default()),
            companion_usb_operation: Mutex::new(()),
            metrics: Mutex::new(Metrics::default()),
            telemetry_binding: Mutex::new(crate::platform::TelemetryBinding::default()),
            engine: Mutex::new(engine),
            telemetry,
            epoch: Instant::now(),
            mcp: Mutex::new(crate::mcp::McpServer::default()),
            persistence,
        }))
    }
    pub fn live(&self) -> Option<Arc<Value>> {
        self.telemetry.borrow().clone()
    }
    fn pipeline_metrics(&self) -> Value {
        let mut snapshot = lock(&self.metrics).telemetry();
        snapshot["raceRecorderPersistence"] = self.persistence.snapshot();
        snapshot["roadRecorderPersistence"] = lock(&self.engine).road.persistence_metrics();
        snapshot["profilePersistence"] = self.config.profile_metrics();
        snapshot
    }
    /// Called exclusively by a bounded processing worker, outside UDP/HTTP I/O.
    pub fn process(&self, mut frame: Value) {
        let started = Instant::now();
        // [PERF] In the 60Hz telemetry worker, share settings via Arc to eliminate JSON deep clones on every frame.
        let settings = self.config.settings_arc();
        let mut engine = lock(&self.engine);
        engine.race.update_settings(&settings);
        engine
            .race
            .record_at(&frame, self.epoch.elapsed().as_secs_f64());
        engine.road.observe(&frame);
        let ordinal = frame["CarOrdinal"].as_i64().unwrap_or(0);
        let mut id_buf = [0u8; 24];
        let id = format_i64(ordinal, &mut id_buf);
        let mut cache = lock(&self.config.profiles);
        if ordinal > 0 && !cache.contains_key(id) {
            drop(cache);
            let loaded = match self.config.live_car_params(id) {
                crate::profile_io::Lookup::Ready(val) => Some((val, false)),
                crate::profile_io::Lookup::Missing
                    if settings["race_recording"].as_bool().unwrap_or(true)
                        && frame["IsRaceOn"].as_i64() == Some(1) =>
                {
                    Some((telemetry::create_default_car_params(), true))
                }
                _ => None,
            };
            cache = lock(&self.config.profiles);
            if let Some((val, is_new)) = loaded {
                if !cache.contains_key(id) {
                    cache.insert(id.to_string(), val);
                    if is_new {
                        engine.udp_profiles.insert(id.to_string(), (true, false));
                    }
                }
            }
        }
        // Evict excess cached profiles cleanly; dirty entries are handed off to persistence first
        // so pending dyno updates survive cache eviction.
        while cache.len() > MAX_CACHED_PROFILES {
            let clean_old = cache
                .keys()
                .find(|k| {
                    k.as_str() != id
                        && !(engine.udp_profiles.get(*k).is_some_and(|&(_, dirty)| dirty)
                            && self.config.is_profile_dirty(k))
                })
                .cloned();
            if let Some(old) = clean_old {
                cache.remove(&old);
                engine.dyno.discard(&old);
                engine.udp_profiles.remove(&old);
                self.config.clear_profile_dirty(&old);
                continue;
            }
            let Some(dirty_old) = cache.keys().find(|k| k.as_str() != id).cloned() else {
                break;
            };
            let tracked_new = engine.udp_profiles.get(&dirty_old).is_some_and(|&(e, _)| e);
            if tracked_new && engine.udp_persisted_new >= MAX_UDP_AUTO_CREATED_PROFILES {
                cache.remove(&dirty_old);
                engine.dyno.discard(&dirty_old);
                engine.udp_profiles.remove(&dirty_old);
                self.config.clear_profile_dirty(&dirty_old);
                continue;
            }
            let Some(profile_save) = cache.get(&dirty_old).cloned() else {
                break;
            };
            // Release profiles mutex before ProfileIo::save to uphold lock order:
            // engine -> work.state -> profiles -> dirty_profiles.
            drop(cache);
            let handed_off = self
                .config
                .schedule_car_params(&dirty_old, profile_save)
                .is_ok();
            cache = lock(&self.config.profiles);
            if handed_off {
                cache.remove(&dirty_old);
                engine.dyno.discard(&dirty_old);
                if let Some((was_new, _)) = engine.udp_profiles.remove(&dirty_old) {
                    engine.udp_persisted_new += usize::from(was_new);
                }
                self.config.clear_profile_dirty(&dirty_old);
            } else {
                lock(&self.metrics).profile_failures += 1;
                // Keep dirty_old cached when persistence handoff fails; roll back non-dirty id to preserve bound.
                let id_is_dirty = engine.udp_profiles.get(id).is_some_and(|&(_, dirty)| dirty)
                    && self.config.is_profile_dirty(id);
                if !id_is_dirty {
                    cache.remove(id);
                    engine.dyno.discard(id);
                    engine.udp_profiles.remove(id);
                }
                break;
            }
        }
        engine.udp_profiles.retain(|k, _| cache.contains_key(k));
        // [PERF] In 60Hz steady state, update cached profile in-place to eliminate
        // deep-cloning the entire JSON tree and redundant mutex locks on every frame.
        let profile = (ordinal > 0).then(|| cache.get_mut(id)).flatten();
        let guidance_profile = profile.as_deref().unwrap_or(&Value::Null);
        frame["DynoGuidance"] =
            crate::tuning::dyno_guidance::guidance(&frame, &settings, guidance_profile);
        engine.drag.record(&frame);
        let _ = self.persist_commands(&mut engine.race);
        if let Some(profile) = profile {
            let quality = engine.dyno.observe(id, &frame);
            let reset = telemetry::reconcile_dyno_profile_segment(profile, &quality);
            let changed = telemetry::collect_dyno_sample(
                profile,
                &frame,
                &quality,
                &settings,
                &engine.dyno,
                id,
            );
            let is_new = engine.udp_profiles.get(id).is_some_and(|&(e, _)| e);
            let mut to_save = None;
            // Throttle and require real dyno changes before persisting UDP-discovered cars (CWE-400).
            if (changed || (reset && !is_new))
                && (!is_new || engine.udp_persisted_new < MAX_UDP_AUTO_CREATED_PROFILES)
            {
                match engine.udp_profiles.get_mut(id) {
                    Some((_, d)) => *d = true,
                    None => _ = engine.udp_profiles.insert(id.to_string(), (false, true)),
                }
                self.config.mark_profile_dirty(id);
                to_save =
                    (engine.last_profile_save.elapsed().as_secs() >= 5).then(|| profile.clone());
            }
            drop(cache);
            if let Some(profile_save) = to_save {
                if self.config.schedule_car_params(id, profile_save).is_err() {
                    lock(&self.metrics).profile_failures += 1;
                } else {
                    if let Some((was_new, _)) = engine.udp_profiles.remove(id) {
                        engine.udp_persisted_new += usize::from(was_new);
                    }
                    self.config.clear_profile_dirty(id);
                }
                engine.last_profile_save = Instant::now();
            }
        } else {
            drop(cache);
        }
        drop(engine);
        // [PERF] In the 60Hz telemetry processing loop, bypass Discord presence formatting
        // and avoid deep-cloning the entire 64-field frame when Discord IPC is disabled.
        // Even when enabled, construct a minimal 9-field payload rather than cloning all telemetry arrays.
        if self.native.discord_enabled() {
            let info = &self.config.car_database[id];
            let name = info["display_name"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .map(str::to_owned)
                .unwrap_or_else(|| {
                    let name = ["year", "make", "model"]
                        .iter()
                        .filter_map(|k| info.get(*k))
                        .map(|v| {
                            v.as_str()
                                .map(str::to_owned)
                                .unwrap_or_else(|| v.to_string())
                        })
                        .filter(|s| !s.trim().is_empty())
                        .collect::<Vec<_>>()
                        .join(" ");
                    if name.is_empty() {
                        if id != "0" {
                            format!("Car #{id}")
                        } else {
                            "Unknown Car".into()
                        }
                    } else {
                        name
                    }
                });
            let presence = json!({
                "CarOrdinal": frame.get("CarOrdinal"),
                "CurrentRaceTime": frame.get("CurrentRaceTime"),
                "CurrentLap": frame.get("CurrentLap"),
                "IsRaceOn": frame.get("IsRaceOn"),
                "CarName": name.chars().take(80).collect::<String>(),
                "LastLap": frame.get("LastLap"),
                "BestLap": frame.get("BestLap"),
                "LapNumber": frame.get("LapNumber"),
                "RacePosition": frame.get("RacePosition"),
            });
            self.native.discord_submit(presence);
        }
        self.telemetry.send_replace(Some(Arc::new(frame)));
        let mut metrics = lock(&self.metrics);
        metrics.frames_processed += 1;
        metrics.stage("total", started.elapsed().as_secs_f64() * 1000.0);
    }
    fn persist_commands(&self, recorder: &mut RaceRecorder) -> ApiResult<()> {
        let mut failure = None;
        for command in recorder.drain_commands() {
            let starting = matches!(command, RecorderCommand::CreateSession { .. });
            let samples = matches!(command, RecorderCommand::WritePoints { .. });
            if let Err(error) = self.persistence.submit(command) {
                if starting {
                    recorder.clear();
                }
                // Dropped batches are recorded in final session metadata and diagnostics.
                if !samples {
                    failure = Some(error);
                }
            }
        }
        failure.map_or(Ok(()), |error| Err(database_error(error)))
    }
    pub fn maintain(&self) {
        let mut engine = lock(&self.engine);
        engine.race.tick(self.epoch.elapsed().as_secs_f64());
        engine.road.maintain();
        let _ = self.persist_commands(&mut engine.race);
    }
    pub fn shutdown(&self) {
        let mut engine = lock(&self.engine);
        engine.race.save_latest_and_clear("application-shutdown");
        let _ = self.persist_commands(&mut engine.race);
        engine.road.shutdown();
        let tracked = std::mem::take(&mut engine.udp_profiles);
        let mut n = engine.udp_persisted_new;
        drop(engine);
        if let Err(error) = self.persistence.flush() {
            eprintln!("recorder shutdown flush: {error}");
        }
        if let Err(error) = self.config.flush_profiles() {
            eprintln!("profile shutdown flush: {error}");
        }
        let profiles = lock(&self.config.profiles).clone();
        for (id, profile) in profiles {
            if !self.config.is_profile_dirty(&id) {
                continue;
            }
            let e = match tracked.get(&id) {
                Some(&(e, true)) if !e || n < MAX_UDP_AUTO_CREATED_PROFILES => e,
                _ => continue,
            };
            n += usize::from(e);
            if let Err(e) = self.config.save_car_params(&id, &profile) {
                eprintln!("profile shutdown write: {e}");
            }
        }
        self.native.discord_stop();
    }
    pub fn session_id(&self, id: &str) -> ApiResult<Option<String>> {
        if id != "current" {
            return Ok(Some(id.into()));
        }
        if let Some(id) = lock(&self.engine).race.status().current_session_id {
            return Ok(Some(id));
        }
        Ok(self
            .database
            .list_sessions_page(1, 0)
            .map_err(database_error)?
            .first()
            .and_then(|s| s["session_id"].as_str())
            .map(str::to_owned))
    }
    fn recording_api(&self, request: &ApiRequest, data: &Value) -> ApiResult<Option<Value>> {
        let parts: Vec<&str> = request.path.trim_matches('/').split('/').collect();
        let method = request.method.as_str();
        let value = match (method, parts.as_slice()) {
            ("GET", ["api", "analysis", "status"]) => {
                let engine = lock(&self.engine);
                let s = engine.race.status();
                json!({
                    "isRecording": s.is_recording,
                    "manualMode": s.manual_mode,
                    "recordingMode": s.recording_mode,
                    "armed": s.armed,
                    "armedRouteId": s.armed_route_id,
                    "recordingCount": s.total_count,
                    "recordingSeconds": engine.race.recorded_seconds(),
                    "currentSessionId": s.current_session_id
                })
            }
            ("POST", ["api", "analysis", "clear"]) => {
                let mut engine = lock(&self.engine);
                engine.race.save_latest_and_clear("manual-clear");
                self.persist_commands(&mut engine.race)?;
                drop(engine);
                self.persistence.flush().map_err(database_error)?;
                json!({"message":"Current recording session cleared."})
            }
            ("POST", ["api", "analysis", "recorder", "start"]) => {
                let mut engine = lock(&self.engine);
                let ordinal = data
                    .get("car_ordinal")
                    .or_else(|| data.get("ordinal"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0);
                let car_name = data
                    .get("car_name")
                    .and_then(Value::as_str)
                    .unwrap_or("Manual Session")
                    .to_string();
                let car_class = data.get("car_class").and_then(Value::as_i64).unwrap_or(0);
                let car_pi = data.get("car_pi").and_then(Value::as_i64).unwrap_or(0);
                let mode = data
                    .get("mode")
                    .and_then(Value::as_str)
                    .unwrap_or("circuit");
                if mode != "circuit" {
                    return Err(ApiError::invalid(
                        "Custom recordings must be armed and started by a subsequent gate crossing",
                    ));
                }
                let route_id = data.get("route_id").and_then(Value::as_str);
                let route = if let Some(rid) = route_id {
                    let doc = self
                        .database
                        .get_route(rid)
                        .map_err(database_error)?
                        .ok_or_else(|| ApiError::invalid("Route not found"))?;
                    Some(
                        serde_json::from_value::<crate::telemetry::ActiveRoute>(doc)
                            .map_err(|_| ApiError::invalid("Invalid route"))?,
                    )
                } else {
                    None
                };
                let id = engine
                    .race
                    .start_manual_with_mode(
                        ordinal,
                        car_name,
                        car_class,
                        car_pi,
                        diagnostics::now(),
                        mode,
                        route,
                    )
                    .map_err(ApiError::invalid)?;
                self.persist_commands(&mut engine.race)?;
                drop(engine);
                self.persistence.flush().map_err(database_error)?;
                json!({"message":"Manual recording started successfully","sessionId":id})
            }
            ("POST", ["api", "analysis", "recorder", "stop"]) => {
                let mut engine = lock(&self.engine);
                let s = engine.race.status();
                if !s.is_recording || !s.manual_mode {
                    json!({"error":"Manual recording is not active"})
                } else {
                    engine.race.save_latest_and_clear("manual-stop");
                    self.persist_commands(&mut engine.race)?;
                    drop(engine);
                    self.persistence.flush().map_err(database_error)?;
                    json!({"message":"Manual recording stopped and saved successfully"})
                }
            }
            ("POST", ["api", "analysis", "sessions", "save_latest"]) => {
                let mut engine = lock(&self.engine);
                let status = engine.race.status();
                let id = status
                    .current_session_id
                    .filter(|_| status.is_recording)
                    .ok_or_else(|| ApiError::invalid("No active recording to save"))?;
                engine.race.save_latest_and_clear("manual-save");
                self.persist_commands(&mut engine.race)?;
                drop(engine);
                self.persistence.flush().map_err(database_error)?;
                json!({"message":"Recording stopped and saved successfully", "filename":id, "sessionId":id})
            }
            ("GET", ["api", "analysis", "routes"]) => {
                Value::Array(self.database.list_routes().map_err(database_error)?)
            }
            ("POST", ["api", "analysis", "routes"]) => {
                let mut route_doc = data.clone();
                let route_id = match route_doc.get("route_id") {
                    None | Some(Value::Null) => uuid::Uuid::new_v4().to_string(),
                    Some(Value::String(id)) if uuid::Uuid::parse_str(id).is_ok() => {
                        uuid::Uuid::parse_str(id).unwrap().to_string()
                    }
                    _ => return Err(ApiError::invalid("route_id must be a valid UUID")),
                };
                if let Some(obj) = route_doc.as_object_mut() {
                    obj.insert("route_id".into(), Value::String(route_id.clone()));
                }
                self.database
                    .save_route(&route_doc)
                    .map_err(database_error)?;
                let saved = self
                    .database
                    .get_route(&route_id)
                    .map_err(database_error)?
                    .unwrap_or(route_doc);
                json!({"success": true, "message": "Route saved successfully", "route": saved})
            }
            ("GET", ["api", "analysis", "routes", id]) => {
                match self.database.get_route(id).map_err(database_error)? {
                    Some(r) => r,
                    None => return Err(ApiError::new(404, "Route not found")),
                }
            }
            ("DELETE", ["api", "analysis", "routes", id]) => {
                let deleted = self.database.delete_route(id).map_err(database_error)?;
                if !deleted {
                    return Err(ApiError::new(404, "Route not found"));
                }
                json!({"message": "Route deleted successfully", "success": true})
            }
            ("POST", ["api", "analysis", "routes", "arm"]) => {
                let route_id = data
                    .get("route_id")
                    .and_then(Value::as_str)
                    .ok_or_else(|| ApiError::invalid("route_id is required"))?;
                let route_val = self
                    .database
                    .get_route(route_id)
                    .map_err(database_error)?
                    .ok_or_else(|| ApiError::new(404, "Route not found"))?;
                let route = serde_json::from_value::<crate::telemetry::ActiveRoute>(route_val)
                    .map_err(|e| ApiError::invalid(e.to_string()))?;
                if data
                    .get("mode")
                    .and_then(Value::as_str)
                    .is_some_and(|mode| mode != route.mode)
                {
                    return Err(ApiError::invalid(
                        "Route mode does not match recording mode",
                    ));
                }
                lock(&self.engine)
                    .race
                    .arm_route(route)
                    .map_err(ApiError::invalid)?;
                json!({"success": true, "message": "Route armed successfully", "route_id": route_id})
            }
            ("POST", ["api", "analysis", "routes", "disarm"]) => {
                let mut engine = lock(&self.engine);
                if engine.race.status().is_recording {
                    return Err(ApiError::invalid(
                        "Stop the current recording before disarming a route",
                    ));
                }
                engine.race.disarm_route();
                json!({"success": true, "message": "Disarmed successfully"})
            }
            ("POST", ["api", "analysis", "routes", "import"]) => {
                if data.get("schema").and_then(Value::as_str) != Some("fh6-custom-route/v1") {
                    return Err(ApiError::invalid(
                        "Unsupported or missing route schema; expected fh6-custom-route/v1",
                    ));
                }
                let routes_to_import: Vec<Value> = if let Some(arr) = data.as_array() {
                    arr.clone()
                } else if let Some(routes_arr) = data.get("routes").and_then(Value::as_array) {
                    routes_arr.clone()
                } else if let Some(route_obj) = data.get("route") {
                    vec![route_obj.clone()]
                } else if data.is_object() {
                    vec![data.clone()]
                } else {
                    vec![]
                };
                if routes_to_import.is_empty() {
                    return Err(ApiError::invalid("No route data found in payload"));
                }
                for r in &routes_to_import {
                    r.get("route_id")
                        .and_then(Value::as_str)
                        .and_then(|id| uuid::Uuid::parse_str(id).ok())
                        .ok_or_else(|| {
                            ApiError::invalid("Shared routes must contain a valid route_id UUID")
                        })?;
                    crate::telemetry::validate_custom_route(r).map_err(ApiError::invalid)?;
                }
                let mut prepared_routes = Vec::new();
                let mut batch_ids = std::collections::BTreeSet::new();
                for mut r in routes_to_import {
                    let rid = uuid::Uuid::parse_str(r["route_id"].as_str().unwrap())
                        .unwrap()
                        .to_string();
                    r["route_id"] = Value::String(rid.clone());
                    if !batch_ids.insert(rid.clone()) {
                        return Err(ApiError::invalid("Duplicate route_id in import batch"));
                    }
                    let exists = self
                        .database
                        .get_route(&rid)
                        .map_err(database_error)?
                        .is_some();
                    if exists {
                        return Err(ApiError::invalid("route_id already exists; importing cannot overwrite or relabel an existing route"));
                    }
                    prepared_routes.push(r);
                }
                self.database
                    .save_routes_batch(&prepared_routes)
                    .map_err(database_error)?;
                let mut saved_routes = Vec::new();
                for r in &prepared_routes {
                    let rid = r
                        .get("route_id")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    if let Some(saved) = self.database.get_route(rid).map_err(database_error)? {
                        saved_routes.push(saved);
                    }
                }
                json!({"success": true, "imported": saved_routes.len(), "routes": saved_routes})
            }
            ("GET", ["api", "analysis", "routes", id, "export"]) => {
                let r = self
                    .database
                    .get_route(id)
                    .map_err(database_error)?
                    .ok_or_else(|| ApiError::new(404, "Route not found"))?;
                json!({"schema": "fh6-custom-route/v1", "route": r})
            }
            ("GET", ["api", "analysis", "sessions"]) => Value::Array(
                self.database
                    .list_analysis_sessions()
                    .map_err(database_error)?,
            ),
            ("DELETE", ["api", "analysis", "sessions", id]) => {
                self.database.delete_session(id).map_err(database_error)?;
                json!({"message":"Session deleted successfully"})
            }
            ("GET", ["api", "analysis", "sessions", id, "laps"]) => {
                Value::Array(match self.session_id(id)? {
                    Some(id) => self
                        .database
                        .get_session_laps(&id)
                        .map_err(database_error)?,
                    None => vec![],
                })
            }
            ("GET", ["api", "analysis", "sessions", id, "metadata"]) => {
                match self.session_id(id)? {
                    Some(id) => self
                        .database
                        .get_session_metadata(&id)
                        .map_err(database_error)?,
                    None => serde_json::Value::Null,
                }
            }
            ("GET", ["api", "analysis", "sessions", id, "debrief"]) => {
                // [PERF] Project only the 8 channels consumed by motec::debrief and complete-lap counting.
                static DEBRIEF_CH: std::sync::LazyLock<std::collections::HashSet<String>> =
                    std::sync::LazyLock::new(|| {
                        "TireTemp SuspTravel TireSlipAngle AccelerationX SpeedMetersPerSecond LapNumber CurrentLap LastLap"
                            .split_whitespace().map(str::to_owned).collect()
                    });
                let points = match self.session_id(id)? {
                    Some(id) => self
                        .database
                        .get_telemetry_points_filtered(&id, None, 1, Some(&DEBRIEF_CH))
                        .map_err(database_error)?,
                    None => vec![],
                };
                motec::debrief(&points)
            }
            ("POST", ["api", "drag", "prepare"]) => {
                lock(&self.engine).drag.prepare();
                json!({"message":"Drag recorder prepared, waiting for launch."})
            }
            ("POST", ["api", "drag", "clear"]) => {
                lock(&self.engine).drag.clear();
                json!({"message":"Drag recorder cleared."})
            }
            ("GET", ["api", "drag", "status"]) => {
                let engine = lock(&self.engine);
                json!({"status":engine.drag.status(),"points_count":engine.drag.point_count()})
            }
            ("GET", ["api", "drag", "data"]) => lock(&self.engine).drag.data(),
            ("GET", ["api", "drag", "analysis"]) => lock(&self.engine).drag.analysis(),
            ("POST", ["api", "drag", "sessions", "save"]) => {
                let (points, analysis) = {
                    let engine = lock(&self.engine);
                    (engine.drag.data(), engine.drag.analysis())
                };
                if points.as_array().is_none_or(Vec::is_empty) {
                    json!({"error":"No data to save"})
                } else {
                    let timestamp = diagnostics::now() as i64;
                    let filename = format!("drag_session_{timestamp}.json");
                    let mut payload = json!({"metadata":{"filename":filename,"timestamp":timestamp,"car_id":analysis.get("car_id").unwrap_or(&json!("0")),"car_name":analysis.get("car_name").unwrap_or(&json!("Unknown Car")),"max_speed_kmh":analysis.get("max_speed_kmh").unwrap_or(&json!(0.0)),"duration":analysis.get("duration").unwrap_or(&json!(0.0)),"launch_slip_percent":analysis.get("launch_slip_percent").unwrap_or(&json!(0.0))}});
                    payload["data"] = points;
                    payload["analysis"] = analysis;
                    storage::atomic_json(
                        &self.config.root.join("drag_sessions").join(&filename),
                        &payload,
                    )?;
                    json!({"message":"Drag session saved successfully","filename":filename})
                }
            }
            _ => {
                if let Some(path) = request.path.strip_prefix("/api/road") {
                    return lock(&self.engine)
                        .road
                        .handle(method, path, Some(data))
                        .map(Some)
                        .map_err(|error| {
                            // Python's read-only Road adapter maps missing/wrong-type saved
                            // documents to 422; mutation conflicts retain their 409 contract.
                            if method == "GET" && error.status == 409 {
                                ApiError::invalid("Invalid request parameters")
                            } else {
                                error
                            }
                        });
                }
                return Ok(None);
            }
        };
        Ok(Some(value))
    }
    fn analysis_points_api(&self, request: &ApiRequest) -> ApiResult<Option<ApiResponse>> {
        let parts: Vec<&str> = request.path.trim_matches('/').split('/').collect();
        let target = match (request.method.as_str(), parts.as_slice()) {
            ("GET", ["api", "analysis", "data"]) => "current",
            ("GET", ["api", "analysis", "sessions", id]) => *id,
            _ => return Ok(None),
        };
        let lap = query_integer(request, "lap", 0)?;
        // [PERF] Stream pre-serialized raw_json rows directly instead of building/re-serializing Value trees.
        let bytes = match self.session_id(target)? {
            Some(id) => self
                .database
                .get_telemetry_points_json(&id, (lap > 0).then_some(lap))
                .map_err(database_error)?,
            None => b"[]".to_vec(),
        };
        Ok(Some(ApiResponse::bytes(200, bytes, "application/json")))
    }
    fn motec_api(&self, request: &ApiRequest) -> ApiResult<Option<ApiResponse>> {
        let (requested, open) = if request.method == "GET" {
            match request.path.strip_prefix("/api/analysis/export/motec/") {
                Some(id) => (id, false),
                None => return Ok(None),
            }
        } else if request.method == "POST" {
            match request.path.strip_prefix("/api/analysis/motec/open/") {
                Some(id) => (id, true),
                None => return Ok(None),
            }
        } else {
            return Ok(None);
        };
        let failure = |message: &str| {
            Some(ApiResponse::json(if open {
                json!({"error":message,"success":false})
            } else {
                json!({"error":message})
            }))
        };
        let Some(id) = self.session_id(requested)? else {
            return Ok(failure("Session not found"));
        };
        let Some(metadata) = self.database.get_session(&id).map_err(database_error)? else {
            return Ok(failure("Session not found"));
        };
        let is_raw = request
            .query
            .get("raw")
            .is_some_and(|s| s == "true" || s == "1");
        let format_param = request
            .query
            .get("format")
            .map(|s| s.as_str())
            .unwrap_or("csv");
        let trim_meta = if !is_raw {
            match self.database.get_session_metadata(&id) {
                Ok(meta) => Some(meta),
                Err(error) if format_param == "ld" => return Err(database_error(error)),
                Err(_) => None,
            }
        } else {
            None
        };
        if let (true, Some(meta)) = (format_param == "ld", &trim_meta) {
            if meta
                .get("trim_analysis")
                .and_then(|trim| trim.get("valid_lap_windows"))
                .and_then(Value::as_array)
                .is_some_and(|windows| {
                    windows.windows(2).any(|pair| {
                        pair[0]["end_time"]
                            .as_f64()
                            .zip(pair[1]["start_time"].as_f64())
                            .is_some_and(|(end, start)| start > end)
                    })
                })
            {
                return Err(ApiError::invalid("Valid laps contain a telemetry gap; export CSV or select raw data instead of interpolating across the missing interval"));
            }
        }
        // [PERF] Project only the 36 fields read by trim, MoTeC CSV/LD export, and LDX beacons.
        static MOTEC_CH: std::sync::LazyLock<std::collections::HashSet<String>> =
            std::sync::LazyLock::new(|| {
                "time lap_distance DistanceTraveled LapNumber SpeedMetersPerSecond speed CurrentEngineRpm Gear AccelInput accel_pct BrakeInput brake_pct ClutchInput clutch_pct HandBrakeInput handbrake_pct steer_pct SteerInput AccelerationX AccelerationZ AccelerationY Boost Fuel PowerWatts Power TorqueNewtons Torque SuspTravel NormalizedSuspensionTravel SuspensionTravelMeters TireSlipAngle TireSlipRatio TireTemp PositionZ PositionX PositionY"
                    .split_whitespace().map(str::to_owned).collect()
            });
        let points = self
            .database
            .get_telemetry_points_filtered(&id, None, 1, Some(&MOTEC_CH))
            .map_err(database_error)?;
        if points.is_empty() {
            return Ok(failure("No telemetry data points found in session"));
        }
        let points = if let Some(trim) = trim_meta
            .as_ref()
            .and_then(|meta| meta.get("trim_analysis"))
        {
            if trim.get("trimmed_sample_count").and_then(Value::as_u64) == Some(0) {
                Vec::new()
            } else {
                let start = trim
                    .get("valid_start_time")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                let end = trim
                    .get("valid_end_time")
                    .and_then(Value::as_f64)
                    .unwrap_or(f64::INFINITY);
                let windows: Option<Vec<(f64, f64)>> = trim
                    .get("valid_lap_windows")
                    .and_then(Value::as_array)
                    .map(|ws| {
                        ws.iter()
                            .filter_map(|w| w["start_time"].as_f64().zip(w["end_time"].as_f64()))
                            .collect()
                    });
                points
                    .into_iter()
                    .filter(|p| {
                        p.get("time").and_then(Value::as_f64).is_some_and(|t| {
                            t >= start
                                && t <= end
                                && windows
                                    .as_ref()
                                    .is_none_or(|ws| ws.iter().any(|&(s, e)| t >= s && t <= e))
                        })
                    })
                    .collect()
            }
        } else {
            points
        };
        if points.is_empty() {
            return Err(ApiError::invalid("No valid samples in trimmed session; use raw export to inspect the original recording"));
        }
        if format_param == "ld" {
            let laps = self.database.get_session_laps(&id).unwrap_or_default();
            let (ld_bytes, ldx_bytes) = motec::export_ld(&metadata, &points, &laps)?;
            let ld_filename = format!("{id}.ld")
                .rsplit(['/', '\\'])
                .next()
                .unwrap()
                .to_owned();
            let ldx_filename = format!("{id}.ldx")
                .rsplit(['/', '\\'])
                .next()
                .unwrap()
                .to_owned();
            let sessions_dir = self.config.root.join("sessions");
            let _ = fs::create_dir_all(&sessions_dir);
            let ld_path = match storage::safe_path(&sessions_dir, &ld_filename) {
                Ok(path) => path,
                Err(_) => return Ok(failure("Invalid session export path")),
            };
            let ldx_path = match storage::safe_path(&sessions_dir, &ldx_filename) {
                Ok(path) => path,
                Err(_) => return Ok(failure("Invalid session export path")),
            };
            fs::write(&ld_path, &ld_bytes)?;
            fs::write(&ldx_path, &ldx_bytes)?;
            if open {
                let launched = open_in_viewer(&ld_path);
                return Ok(Some(ApiResponse::json(
                    json!({"success":true,"launched":launched,"filepath":ld_path,"filename":ld_filename,"message":if launched{"File exported successfully and launched in viewer"}else{"File exported successfully"}}),
                )));
            } else {
                use std::io::Write;
                let zip_filename = format!("{id}_motec.zip")
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap()
                    .to_owned();
                let mut archive = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
                archive
                    .start_file(
                        format!("{id}.ld"),
                        zip::write::SimpleFileOptions::default()
                            .compression_method(zip::CompressionMethod::Deflated),
                    )
                    .map_err(|e| ApiError::internal("MoTeC LD export", e))?;
                archive.write_all(&ld_bytes)?;
                archive
                    .start_file(
                        format!("{id}.ldx"),
                        zip::write::SimpleFileOptions::default()
                            .compression_method(zip::CompressionMethod::Deflated),
                    )
                    .map_err(|e| ApiError::internal("MoTeC LDX export", e))?;
                archive.write_all(&ldx_bytes)?;
                let zip_bytes = archive
                    .finish()
                    .map_err(|e| ApiError::internal("MoTeC export zip", e))?
                    .into_inner();
                let encoded = percent_encoding::utf8_percent_encode(
                    &zip_filename,
                    percent_encoding::NON_ALPHANUMERIC,
                );
                return Ok(Some(
                    ApiResponse::bytes(200, zip_bytes, "application/zip").header(
                        "Content-Disposition",
                        format!("attachment; filename*=utf-8''{encoded}"),
                    ),
                ));
            }
        }
        let filename = format!("{id}_motec.csv")
            .rsplit(['/', '\\'])
            .next()
            .unwrap()
            .to_owned();
        let path = match storage::safe_path(&self.config.root.join("sessions"), &filename) {
            Ok(path) => path,
            Err(_) => return Ok(failure("Invalid session export path")),
        };
        let bytes = motec::export(&metadata, &points)?;
        fs::write(&path, &bytes)?;
        if open {
            let launched = open_in_viewer(&path);
            Ok(Some(ApiResponse::json(
                json!({"success":true,"launched":launched,"filepath":path,"filename":filename,"message":if launched{"File exported successfully and launched in viewer"}else{"File exported successfully"}}),
            )))
        } else {
            let encoded = percent_encoding::utf8_percent_encode(
                &filename,
                percent_encoding::NON_ALPHANUMERIC,
            );
            Ok(Some(
                ApiResponse::bytes(200, bytes, "text/csv; charset=utf-8").header(
                    "Content-Disposition",
                    format!("attachment; filename*=utf-8''{encoded}"),
                ),
            ))
        }
    }
    fn static_asset(&self, path: &str) -> ApiResult<Option<ApiResponse>> {
        if path == "/companion/hud/catalog.json" {
            return Ok(Some(ApiResponse::json(serde_json::to_value(
                crate::companion_hud::catalog(),
            )?)));
        }
        if let Some(style) = path
            .strip_prefix("/companion/hud/manifests/")
            .and_then(|s| s.strip_suffix(".json"))
        {
            return Ok(Some(ApiResponse::json(serde_json::to_value(
                crate::companion_hud::manifest(style)?,
            )?)));
        }
        if let Some(relative) = path.strip_prefix("/companion/hud/assets/") {
            let (hash, key) = relative
                .split_once('/')
                .ok_or_else(|| ApiError::new(404, "Unknown instrument asset"))?;
            let bytes = crate::companion_hud::asset(hash, key)?;
            let mime = mime_guess::from_path(key)
                .first_or_octet_stream()
                .to_string();
            return Ok(Some(ApiResponse::bytes(200, bytes.to_vec(), &mime)));
        }
        let (bytes, key) = if let Some(relative) = path.strip_prefix("/hud_user/") {
            let mut target = storage::safe_path(
                &self.config.root.join("hud_overlay"),
                relative.trim_end_matches('/'),
            )?;
            if target.is_dir() {
                target = storage::safe_path(
                    &self.config.root.join("hud_overlay"),
                    &format!("{}/index.html", relative.trim_end_matches('/')),
                )?;
            }
            (
                fs::read(&target).map_err(|_| ApiError::new(404, "Not Found"))?,
                target.to_string_lossy().into_owned(),
            )
        } else if path.starts_with("/hud/")
            || path.starts_with("/companion/")
            || path.starts_with("/assets/")
        {
            let key = path.trim_start_matches('/');
            let key = if assets::get(key).is_some() {
                key.into()
            } else {
                format!("{}/index.html", key.trim_end_matches('/'))
            };
            (
                assets::get(&key)
                    .ok_or_else(|| ApiError::new(404, "Not Found"))?
                    .to_vec(),
                key,
            )
        } else {
            return Ok(None);
        };
        let mime = mime_guess::from_path(&key)
            .first_or_octet_stream()
            .to_string();
        Ok(Some(
            ApiResponse::bytes(200, bytes, &mime)
                .header("Cache-Control", "no-cache, no-store, must-revalidate")
                .header("Pragma", "no-cache")
                .header("Expires", "0"),
        ))
    }
}
fn query_integer(request: &ApiRequest, key: &str, default: i64) -> ApiResult<i64> {
    request
        .query
        .get(key)
        .map(|s| {
            s.parse()
                .map_err(|_| ApiError::invalid(format!("Invalid {key}")))
        })
        .unwrap_or(Ok(default))
}
#[cfg(windows)]
fn open_in_viewer(path: &Path) -> bool {
    if std::env::var_os("FH6_DISABLE_VIEWER").is_some()
        || std::env::var_os("CARGO_MANIFEST_DIR").is_some()
    {
        return true;
    }
    use std::os::windows::ffi::OsStrExt;
    use windows::{
        core::{w, PCWSTR},
        Win32::{
            Foundation::HWND,
            UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
        },
    };
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe {
        ShellExecuteW(
            Some(HWND::default()),
            w!("open"),
            PCWSTR(wide.as_ptr()),
            None,
            None,
            SW_SHOWNORMAL,
        )
        .0 as isize
            > 32
    }
}
#[cfg(not(windows))]
fn open_in_viewer(_path: &Path) -> bool {
    false
}
impl Backend for App {
    fn telemetry(&self) -> watch::Receiver<Option<Arc<Value>>> {
        self.telemetry.subscribe()
    }
    fn overlay(&self) -> broadcast::Receiver<Value> {
        self.config.overlay.subscribe()
    }
    fn initial_overlay(&self) -> Value {
        json!({"type":"hud:config","data":self.config.hud()})
    }
    fn initial_overlay_events(&self) -> Vec<Value> {
        vec![
            self.initial_overlay(),
            json!({"type":"hud:audio","data":self.native.cached_audio_spectrum()}),
            json!({"type":"hud:media","data":self.native.system_media()}),
        ]
    }
    fn client_delta(&self, channel: &str, delta: i64) {
        lock(&self.metrics).client_delta(channel, delta);
    }
    fn companion_usb_enabled(&self) -> bool {
        self.companion_enabled() && self.config.settings()["companion_usb_enabled"] == true
    }
    fn companion_enabled(&self) -> bool {
        self.companion_supported && self.config.settings()["companion_enabled"] == true
    }
    fn request(&self, request: ApiRequest) -> ApiResult<ApiResponse> {
        if (request.path.starts_with("/companion/")
            || (request.path.starts_with("/api/companion/")
                && !matches!(
                    request.path.as_str(),
                    "/api/companion/status" | "/api/companion/usb/kill"
                )))
            && !self.companion_enabled()
        {
            return Err(ApiError::new(403, "Companion APP is disabled in settings."));
        }
        // Serialize setting transitions with ADB operations so an in-flight scan
        // cannot restart the daemon after a disable has completed.
        let _settings_operation = ((request.method == "POST" && request.path == "/api/settings")
            || matches!(
                request.path.as_str(),
                "/api/companion/lan/pairing"
                    | "/api/companion/qr"
                    | "/api/companion/pair"
                    | "/api/companion/workflow"
                    | "/api/companion/commands"
                    | "/api/companion/host"
            ))
        .then(|| lock(&self.companion_usb_operation));
        let previous_companion = (request.method == "POST" && request.path == "/api/settings")
            .then(|| self.config.settings());
        if _settings_operation.is_some()
            && request.path.starts_with("/api/companion/")
            && !self.companion_enabled()
        {
            return Err(ApiError::new(403, "Companion APP is disabled in settings."));
        }
        if request
            .path
            .strip_prefix("/api/road")
            .is_some_and(|p| p.starts_with("/api/road"))
        {
            return Err(ApiError::invalid(
                "Repeated Road API prefixes are unsupported",
            ));
        }
        let road_path = request.path.strip_prefix("/api/road").map(|p| {
            p.split('/')
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("/")
        });
        if request.method == "POST"
            && road_path
                .as_deref()
                .is_some_and(|p| ["workflows", "compatibility"].contains(&p))
        {
            let body = request.json()?;
            let rec = &body["recommendation"];
            crate::tuning::archive::ensure_active(rec)?;
            if rec["formulaVersion"]
                .as_str()
                .is_some_and(|v| v.starts_with("rust/"))
            {
                let workflow = road_path.as_deref() == Some("workflows");
                crate::road::validate_request(
                    if workflow {
                        "workflow"
                    } else {
                        "compatibility"
                    },
                    &body,
                )?;
                let identity = workflow.then(|| &body["identity"]);
                // Bounded raw replay and SQLite reads finish before the telemetry engine lock.
                let verified = self.tuning_evidence.verify_for_road(rec, identity)?;
                let result = lock(&self.engine).road.handle_verified(
                    "POST",
                    request.path.strip_prefix("/api/road").unwrap(),
                    Some(&body),
                    Some(&verified),
                )?;
                return Ok(ApiResponse::json(result));
            }
        }
        if let Some(response) = crate::tuning::api::request(&request, &self.tuning_evidence)? {
            return Ok(response);
        }
        if request.method == "GET" && request.path == "/api/health" {
            return Ok(ApiResponse::json(
                json!({"status":"ready","version":env!("CARGO_PKG_VERSION")}),
            ));
        }
        if request.method == "GET" && request.path == "/api/runtime" {
            let mut capabilities = json!(crate::platform::capabilities());
            capabilities["companion"] = json!(self.companion_supported);
            return Ok(ApiResponse::json(json!({
                "platform": std::env::consts::OS,
                "capabilities": capabilities,
                "telemetry": *lock(&self.telemetry_binding),
            })));
        }
        if !crate::platform::HUD_ENABLED {
            if request.path.starts_with("/api/overlay/")
                || request.path.starts_with("/api/audio/")
                || request.path.starts_with("/api/hud/")
                || request.path == "/api/diagnostics/overlay"
            {
                return Err(ApiError::new(
                    501,
                    "unsupported: HUD is not included in this build",
                ));
            }
            if request.path.starts_with("/hud/") || request.path.starts_with("/hud_user/") {
                return Err(ApiError::new(
                    404,
                    "HUD assets are not included in this build",
                ));
            }
        }
        match (request.method.as_str(), request.path.as_str()) {
            ("GET", "/api/companion/usb/devices") => {
                let _operation = lock(&self.companion_usb_operation);
                let settings = self.config.settings();
                if !self.companion_enabled() || settings["companion_usb_enabled"] != true {
                    return Err(ApiError::new(
                        403,
                        "USB companion feature is disabled in settings.",
                    ));
                }
                let client = crate::companion_usb_runtime::packaged_client(&self.config.root)?;
                let devices = client
                    .list_devices()
                    .map_err(|e| ApiError::unavailable("USB list devices", e))?;
                return Ok(ApiResponse::json(json!({"devices": devices})));
            }
            ("POST", "/api/companion/usb/connect") => {
                let _operation = lock(&self.companion_usb_operation);
                let settings = self.config.settings();
                if !self.companion_enabled() || settings["companion_usb_enabled"] != true {
                    return Err(ApiError::new(
                        403,
                        "USB companion feature is disabled in settings.",
                    ));
                }
                let body = request.json()?;
                let serial = body["serial"]
                    .as_str()
                    .ok_or_else(|| ApiError::invalid("Choose a USB device first."))?;
                let client = crate::companion_usb_runtime::packaged_client(&self.config.root)?;
                let port = self
                    .companion
                    .get_usb_port()
                    .ok_or_else(|| ApiError::new(503, "Companion USB listener is unavailable"))?;
                let result = client
                    .connect(serial, port)
                    .map_err(|e| ApiError::unavailable("USB connect", e))?;
                return Ok(ApiResponse::json(serde_json::to_value(result)?));
            }
            ("POST", "/api/companion/usb/kill") => {
                let _operation = lock(&self.companion_usb_operation);
                let client = crate::companion_usb_runtime::packaged_client(&self.config.root)?;
                client
                    .kill_server()
                    .map_err(|e| ApiError::unavailable("USB kill server", e))?;
                return Ok(ApiResponse::json(json!({"status": "killed"})));
            }
            ("GET", "/api/auto-tune/status") => {
                return Ok(ApiResponse::json(
                    self.auto_tune.status().map_err(|e| ApiError::new(503, e))?,
                ));
            }
            ("POST", "/api/auto-tune/enabled") => {
                let body = request.json()?;
                let value = body["value"]
                    .as_bool()
                    .ok_or_else(|| ApiError::invalid("Expected boolean value"))?;
                self.auto_tune
                    .set_enabled(value)
                    .map_err(|e| ApiError::new(400, e))?;
                return Ok(ApiResponse::json(
                    json!({"enabled":self.auto_tune.enabled()}),
                ));
            }
            ("POST", "/api/auto-tune/start") => {
                let input = serde_json::from_value(request.json()?)
                    .map_err(|e| ApiError::invalid(format!("Invalid auto tune request: {e}")))?;
                let run_id = self
                    .auto_tune
                    .start(input, false)
                    .map_err(|e| ApiError::new(409, e))?;
                return Ok(ApiResponse::json(json!({"runId":run_id})));
            }
            ("POST", "/api/auto-tune/stop") => {
                let body = request.json()?;
                let id = body["runId"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| ApiError::invalid("runId is required"))?;
                self.auto_tune
                    .stop(Some(id))
                    .map_err(|e| ApiError::new(409, e))?;
                return Ok(ApiResponse::json(
                    self.auto_tune.status().map_err(|e| ApiError::new(503, e))?,
                ));
            }
            ("GET", "/api/auto-tune/image") => {
                let id = request
                    .query
                    .get("runId")
                    .ok_or_else(|| ApiError::invalid("runId is required"))?;
                return Ok(ApiResponse::bytes(
                    200,
                    self.auto_tune
                        .image(id)
                        .map_err(|e| ApiError::new(404, e))?,
                    "image/png",
                )
                .header("cache-control", "no-store"));
            }
            ("GET", "/api/companion/preferences") => {
                let settings = self.config.settings();
                return Ok(ApiResponse::json(
                    json!({"language":settings["language"],"units":settings["units"]}),
                ));
            }
            ("GET", "/api/companion/workflow") => {
                let mut workflow = lock(&self.companion_workflow);
                workflow.touch_client(request.query.get("clientId").map(String::as_str));
                let mut state = workflow.state();
                // Independent of the desktop lease, snapshot and tuning revision.
                if let Some(theme) = self.config.companion_visual_theme() {
                    state["visualTheme"] = serde_json::to_value(theme)?;
                }
                return Ok(ApiResponse::json(state));
            }
            ("POST", "/api/companion/commands") => {
                return Ok(ApiResponse::json(
                    lock(&self.companion_workflow).enqueue(request.json()?)?,
                ))
            }
            ("POST", "/api/companion/host") => {
                return Ok(ApiResponse::json(
                    lock(&self.companion_workflow).exchange(request.json()?)?,
                ))
            }
            _ => {}
        }
        if (request.method == "POST" && request.path == "/api/companion/lan/pairing")
            || (request.method == "GET" && request.path == "/api/companion/qr")
        {
            if self.config.settings()["companion_enabled"] == false {
                return Err(ApiError::new(403, "Companion APP is disabled in settings."));
            }
            let port = self
                .companion
                .get_lan_port()
                .ok_or_else(|| ApiError::new(503, "Companion LAN listener is unavailable"))?;
            if CompanionService::detect_lan_ips().is_empty() {
                return Err(ApiError::new(
                    503,
                    "No LAN address is available for pairing",
                ));
            }
            let qr = self.companion.generate_qr_payload(Some(port));
            return Ok(ApiResponse::json(
                serde_json::to_value(&qr).unwrap_or_default(),
            ));
        }
        if request.method == "POST" && request.path == "/api/companion/pair" {
            if self.config.settings()["companion_enabled"] == false {
                return Err(ApiError::new(403, "Companion APP is disabled in settings."));
            }
            let body = request.json()?;
            let token = body["token"].as_str().unwrap_or_default();
            let device_name = body["device_name"].as_str().unwrap_or_default();
            let device_id = body["device_id"].as_str().unwrap_or_default();
            let (device, session_token) = self.companion.pair(token, device_name, device_id)?;
            return Ok(ApiResponse::json(serde_json::json!({
                "device": device,
                "session_token": session_token,
                "server_version": env!("CARGO_PKG_VERSION"),
            })));
        }
        if request.method == "GET" && request.path == "/api/companion/devices" {
            let devices = self.companion.list_devices();
            return Ok(ApiResponse::json(serde_json::json!({
                "devices": devices
            })));
        }
        if request.method == "DELETE" && request.path.starts_with("/api/companion/devices/") {
            let id = &request.path["/api/companion/devices/".len()..];
            let removed = self.companion.remove_device(id);
            return Ok(ApiResponse::json(serde_json::json!({
                "success": removed
            })));
        }
        if request.method == "GET" && request.path == "/api/companion/status" {
            let enabled = self.companion_enabled();
            let mut status = self.companion.get_status(None);
            status.enabled = enabled;
            status.active_connections = if enabled {
                lock(&self.companion_workflow).client_count()
            } else {
                0
            };
            return Ok(ApiResponse::json(
                serde_json::to_value(&status).unwrap_or_default(),
            ));
        }
        if request.method == "GET" && request.path == "/api/hud/manifest" {
            let manifest = self.companion.generate_hud_manifest();
            return Ok(ApiResponse::json(serde_json::json!({
                "manifest": manifest
            })));
        }
        if request.method == "GET" && request.path == "/api/mcp/status" {
            return Ok(ApiResponse::json(
                lock(&self.mcp).status(&self.config.settings()),
            ));
        }
        if request.method == "POST" && request.path == "/mcp" {
            if let Some(origin) = request
                .headers
                .get("origin")
                .and_then(|s| s.to_str().ok())
                .filter(|s| !s.is_empty())
            {
                if !url::Url::parse(origin).ok().is_some_and(|u| {
                    matches!(u.scheme(), "http" | "https")
                        && matches!(
                            u.host_str(),
                            Some("localhost" | "127.0.0.1" | "tauri.localhost")
                        )
                }) {
                    return Err(ApiError::new(403, "MCP Origin is not allowed"));
                }
            }
            if self.config.settings()["mcp_enabled"] == false {
                return Err(ApiError::new(403, "MCP Server is disabled in settings"));
            }
            let body: Value = serde_json::from_slice(&request.body)
                .map_err(|_| ApiError::new(400, "Invalid JSON payload"))?;
            if !body.is_object() {
                return Err(ApiError::new(400, "MCP payload must be a JSON object"));
            }
            return Ok(match lock(&self.mcp).handle(self, &body)? {
                Some(value) => ApiResponse::json(value),
                None => ApiResponse::bytes(202, vec![], ""),
            });
        }
        if request.method == "GET" {
            if let Some(response) = self.static_asset(&request.path)? {
                return Ok(response);
            }
        }
        if request.method == "POST" && request.path == "/api/analysis/import/motec" {
            let value = match motec::import(&request.body) {
                Ok((metadata, points)) if !points.is_empty() => {
                    json!({"metadata":{"filename":request.upload_filename,"car_name":metadata["car_name"],"session_id":metadata["session_id"]},"data":points})
                }
                Ok(_) => json!({"error":"Failed to parse MoTeC CSV or file is empty"}),
                Err(_) => json!({"error":"Failed to import MoTeC CSV"}),
            };
            return Ok(ApiResponse::json(value));
        }
        if let Some(response) = self.motec_api(&request)? {
            return Ok(response);
        }
        let data = request.json()?;
        let requires_object = request.method == "POST"
            && (matches!(
                request.path.as_str(),
                "/api/settings"
                    | "/api/analysis/config"
                    | "/api/overlay/config"
                    | "/api/overlay/layout"
                    | "/api/overlay/car_learning"
                    | "/api/audio/device"
            ) || request.path.starts_with("/api/car_params/")
                || request.path.starts_with("/api/tunings/"));
        if requires_object {
            if request.body.is_empty() || data.is_null() {
                return Err(ApiError::body_validation(
                    "missing",
                    "Field required",
                    Value::Null,
                ));
            }
            if !data.is_object() {
                return Err(ApiError::body_validation(
                    "dict_type",
                    "Input should be a valid dictionary",
                    data,
                ));
            }
        }
        let config_result = {
            // Serialize explicit profile edits with dyno snapshots; an older scheduled
            // automatic save must not overwrite the user's completed API update.
            let _profile_edit = (request.method != "GET"
                && request.path.starts_with("/api/car_params/"))
            .then(|| lock(&self.engine));
            self.config.handle(&request.method, &request.path, &data)
        };
        if let Some(result) = config_result {
            let value = result?;
            if let Some(previous) = &previous_companion {
                let current = self.config.settings();
                let disabled =
                    previous["companion_enabled"] == true && current["companion_enabled"] != true;
                let usb_disabled = previous["companion_usb_enabled"] == true
                    && current["companion_usb_enabled"] != true;
                if disabled {
                    self.companion.close_transports();
                    *lock(&self.companion_workflow) =
                        crate::companion_workflow::CompanionWorkflow::default();
                } else if usb_disabled {
                    self.companion.close_usb_transport();
                }
                if usb_disabled {
                    if let Ok(client) =
                        crate::companion_usb_runtime::packaged_client(&self.config.root)
                    {
                        let _ = client.kill_server();
                    }
                }
            }
            if matches!(
                request.path.as_str(),
                "/api/overlay/config" | "/api/overlay/layout" | "/api/overlay/reset"
            ) {
                if let Some(device) = self.config.hud()["audioDeviceId"].as_str() {
                    let _ = self.native.set_audio_device(device);
                }
            }
            return Ok(ApiResponse::json(value));
        }
        if let Some(response) = self.analysis_points_api(&request)? {
            return Ok(response);
        }
        if let Some(value) = self.recording_api(&request, &data)? {
            return Ok(ApiResponse::json(value));
        }
        let value = match (request.method.as_str(), request.path.as_str()) {
            ("GET", "/api/audio/devices") => self.native.get_audio_devices(),
            ("POST", "/api/audio/device") => {
                let device = data
                    .get("device_id")
                    .or_else(|| data.get("audioDeviceId"))
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("default");
                self.native
                    .set_audio_device(device)
                    .map_err(|e| ApiError::internal("Audio device selection", e))?;
                json!({"message":"Audio capture device set successfully","device_id":device,"success":true})
            }
            ("GET", "/api/overlay/audio_spectrum") => self.native.audio_spectrum(),
            ("GET", "/api/overlay/system_media") => self.native.system_media(),
            ("GET", "/api/overlay/media/thumbnail") => {
                let Some((content_type, bytes, hash)) = self.native.thumbnail_metadata() else {
                    return Err(ApiError::new(404, "No media thumbnail available"));
                };
                if request.query.get("v").is_some_and(|v| v != &hash) {
                    return Err(ApiError::new(404, "Media thumbnail version expired"));
                }
                if request
                    .headers
                    .get("if-none-match")
                    .and_then(|v| v.to_str().ok())
                    .is_some_and(|v| v.trim_matches('"') == hash)
                {
                    return Ok(ApiResponse::bytes(304, vec![], ""));
                }
                return thumbnail_response(
                    &content_type,
                    bytes,
                    &hash,
                    request.query.contains_key("v"),
                );
            }
            ("GET", "/api/diagnostics/telemetry-pipeline") => self.pipeline_metrics(),
            ("GET", "/api/diagnostics/overlay") => {
                let mut overlay = lock(&self.metrics).overlay();
                overlay["native"] = self.native.diagnostics();
                overlay
            }
            ("GET", "/api/diagnostics/discord-presence") => self.native.discord_status(),
            ("POST", "/api/diagnostics/support-bundle") => {
                let pipeline = self.pipeline_metrics();
                let mut overlay = lock(&self.metrics).overlay();
                overlay["native"] = self.native.diagnostics();
                let snapshots = json!({"telemetryPipeline":pipeline,"overlay":overlay,"discordPresence":self.native.discord_status()});
                let bytes = diagnostics::support_bundle(
                    &self.config.root.join("logs/backend.log"),
                    &snapshots,
                    &data,
                )?;
                return Ok(ApiResponse::bytes(200, bytes, "application/zip")
                    .header(
                        "Content-Disposition",
                        "attachment; filename=\"fh6-diagnostic-support.zip\"",
                    )
                    .header("Cache-Control", "no-store"));
            }
            ("GET", "/api/logs") => diagnostics::logs(
                &self.config.root.join("logs/backend.log"),
                request.query.get("level").map(String::as_str),
                query_integer(&request, "limit", 300)?,
            ),
            ("DELETE", "/api/logs") => {
                let path = self.config.root.join("logs/backend.log");
                if path.exists() {
                    fs::write(path, "")?;
                    json!({"message":"Logs cleared successfully"})
                } else {
                    json!({"message":"Log file does not exist"})
                }
            }
            ("GET", "/api/analysis/motec/template") => {
                return Ok(ApiResponse::bytes(
                    200,
                    motec::WORKSPACE.as_bytes().to_vec(),
                    "application/xml",
                )
                .header(
                    "Content-Disposition",
                    "attachment; filename=FH6_HorizonTuner_MoTeC_Workspace.xml",
                ))
            }
            _ => return Err(ApiError::new(404, "Not Found")),
        };
        Ok(ApiResponse::json(value))
    }
}

fn thumbnail_response(
    content_type: &str,
    bytes: Vec<u8>,
    hash: &str,
    immutable: bool,
) -> ApiResult<ApiResponse> {
    let safe_type = crate::native::validate_thumbnail(Some(content_type), &bytes)
        .ok_or_else(|| ApiError::new(415, "Unsupported media thumbnail type"))?;
    Ok(ApiResponse::bytes(200, bytes, safe_type)
        // Sandbox active content execution if the thumbnail URL is ever opened directly.
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .header("ETag", format!("\"{hash}\""))
        .header(
            "Cache-Control",
            if immutable {
                "public, max-age=3600, immutable"
            } else {
                "public, max-age=30"
            },
        ))
}

#[cfg(test)]
mod tests {
    use super::thumbnail_response;

    #[test]
    fn thumbnail_response_enforces_raster_mime_and_sandbox_csp() {
        let ok = thumbnail_response(
            "IMAGE/PNG; charset=binary",
            b"\x89PNG\r\n\x1a\n".to_vec(),
            "abc",
            true,
        )
        .unwrap();
        assert_eq!(ok.status, 200);
        assert!(ok
            .headers
            .iter()
            .any(|(k, v)| k == "content-type" && v == "image/png"));
        assert!(ok
            .headers
            .iter()
            .any(|(k, v)| k == "Content-Security-Policy" && v == "default-src 'none'; sandbox"));
        assert!(ok
            .headers
            .iter()
            .any(|(k, v)| k == "ETag" && v == "\"abc\""));
        for rejected in [
            "image/svg+xml",
            "text/html",
            "application/xhtml+xml",
            "image/png\r\nX-Test: 1",
            "",
        ] {
            assert_eq!(
                thumbnail_response(rejected, vec![1], "abc", false)
                    .err()
                    .unwrap()
                    .status,
                415
            );
        }
        let png = b"\x89PNG\r\n\x1a\n";
        for (declared, bytes) in [
            ("text/html", png.to_vec()),
            ("image/jpeg", png.to_vec()),
            ("image/png", b"not-an-image".to_vec()),
            (
                "image/png",
                [b" ".repeat(64), b"<svg onload=alert(1)>".to_vec()].concat(),
            ),
        ] {
            assert_eq!(
                thumbnail_response(declared, bytes, "abc", false)
                    .err()
                    .unwrap()
                    .status,
                415
            );
        }
        let uncached = thumbnail_response("image/png", png.to_vec(), "abc", false).unwrap();
        assert!(uncached
            .headers
            .iter()
            .any(|(key, value)| key == "Cache-Control" && value == "public, max-age=30"));
    }
}
