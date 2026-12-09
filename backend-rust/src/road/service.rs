use super::{
    analysis::summarize_road_observations, comparison::compare_road_runs, models::validate_request,
    store::RoadStore, tuning_capture::export_road_capture,
};
use crate::error::{ApiError, ApiResult};
use crate::{persistence::Persistence, telemetry::RecorderCommand};
use serde_json::{json, Value};
use std::{
    sync::Arc,
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

/// Implemented by the telemetry worker.  Methods mirror Python TelemetrySQLite
/// to keep the migration free of an adapter layer.
use crate::telemetry::TelemetryStore;
pub struct RoadService {
    pub database: Arc<TelemetryStore>,
    pub store: RoadStore,
    active: Option<Value>,
    latest_identity: Option<Value>,
    latest_raw_identity: Option<(i64, i64, i64)>,
    latest_timestamp: Option<u32>,
    latest_class: i64,
    progress_at: Option<Instant>,
    stable_frames: u32,
    sequence: u64,
    last_error: Option<String>,
    pending: Vec<Value>,
    recorded_count: usize,
    max_run_samples: usize,
    writer: Persistence,
}
impl RoadService {
    /// Hard sample cap and pending batch flush cap against unauthenticated UDP floods (CWE-400).
    pub const MAX_RUN_SAMPLES: usize = 200_000;
    pub const MAX_PENDING_SAMPLES: usize = 512;
    pub fn new(database: Arc<TelemetryStore>, store: RoadStore) -> Self {
        let writer =
            Persistence::new(database.clone()).expect("Road persistence worker must start");
        Self {
            database,
            store,
            active: None,
            latest_identity: None,
            latest_raw_identity: None,
            latest_timestamp: None,
            latest_class: 0,
            progress_at: None,
            stable_frames: 0,
            sequence: 0,
            last_error: None,
            pending: Vec::new(),
            recorded_count: 0,
            max_run_samples: Self::MAX_RUN_SAMPLES,
            writer,
        }
    }
    pub fn set_max_run_samples(&mut self, n: usize) {
        let cap = Self::MAX_RUN_SAMPLES;
        self.max_run_samples = if n == 0 { cap } else { n.min(cap) };
    }
    pub fn pending_len(&self) -> usize {
        self.pending.len()
    }
    fn finish_active(&mut self, reason: &str) {
        self.flush_pending();
        if let Some(run) = self.active.take() {
            if let Err(error) = self.finish_run(run, reason) {
                self.last_error = Some(error.to_string());
            }
        }
    }
    // [PERF] Parse identity into a Copy (i64, i64, i64) tuple to avoid heap-allocating
    // a serde_json::Map and 3 String keys on every frame in the 60Hz telemetry loop.
    fn raw_identity(frame: &Value) -> Option<(i64, i64, i64)> {
        let o = frame.as_object()?;
        let ord = o.get("CarOrdinal")?.as_f64()?;
        let pi = o.get("CarPerformanceIndex")?.as_f64()?;
        let dt = o.get("DrivetrainType")?.as_f64()?;
        if !ord.is_finite()
            || ord <= 0.0
            || ord.fract() != 0.0
            || !pi.is_finite()
            || pi.fract() != 0.0
            || !(0.0..=2.0).contains(&dt)
            || dt.fract() != 0.0
        {
            return None;
        }
        Some((ord as i64, pi as i64, dt as i64))
    }
    fn identity_value(raw: (i64, i64, i64)) -> Value {
        json!({"ordinal": raw.0, "performanceIndex": raw.1, "drivetrain": raw.2})
    }
    #[allow(dead_code)]
    pub(crate) fn identity(frame: &Value) -> Option<Value> {
        Self::raw_identity(frame).map(Self::identity_value)
    }
    pub fn observe(&mut self, frame: &Value) {
        let raw_id = Self::raw_identity(frame);
        let ts = frame
            .get("TimestampMS")
            .and_then(Value::as_f64)
            .filter(|v| (0.0..=f64::from(u32::MAX)).contains(v) && v.fract() == 0.0)
            .map(|v| v as u32);
        let advanced = ts.is_some_and(|c| {
            self.latest_timestamp
                .is_none_or(|p| matches!(c.wrapping_sub(p), 1..=0x7fff_ffff))
        });
        // Enforce monotonic 32-bit timestamps during active runs; idle resets recover after restarts.
        let progressed = ts.is_some()
            && if self.active.is_some() {
                advanced
            } else {
                ts != self.latest_timestamp
            };
        if let Some(raw) = raw_id {
            if progressed {
                let same_identity = self.latest_raw_identity == Some(raw);
                self.stable_frames = if same_identity && advanced {
                    self.stable_frames.saturating_add(1)
                } else {
                    1
                };
                // [PERF] Only construct and allocate the JSON Value when vehicle identity actually changes.
                // In steady-state 60Hz telemetry, this eliminates redundant Map deep-clones per frame.
                if !same_identity {
                    self.latest_raw_identity = Some(raw);
                    self.latest_identity = Some(Self::identity_value(raw));
                }
                self.latest_timestamp = ts;
                self.latest_class = frame.get("CarClass").and_then(Value::as_i64).unwrap_or(0);
                self.progress_at = Some(Instant::now());
                self.sequence = self.sequence.saturating_add(1);
            }
        }
        let armed = self
            .active
            .as_ref()
            .and_then(Value::as_object)
            .and_then(|a| a.get("armedSequence"))
            .and_then(Value::as_u64);
        let Some(armed) = armed else { return };
        if self.sequence <= armed || !progressed {
            return;
        }
        if let Some(raw) = raw_id {
            // [PERF] Borrow expected identity directly; avoid cloning the JSON object on every frame.
            let expected = self
                .active
                .as_ref()
                .and_then(Value::as_object)
                .and_then(|a| a.get("identity"));
            let matches_expected = if self.latest_raw_identity == Some(raw) {
                self.latest_identity.as_ref() == expected
            } else {
                Some(&Self::identity_value(raw)) == expected
            };
            if !matches_expected {
                self.finish_active("identity-changed");
                return;
            }
        } else {
            return;
        }
        if frame
            .get("CurrentRaceTime")
            .and_then(Value::as_f64)
            .is_some_and(|x| x.is_finite() && x > 0.0)
        {
            if self.recorded_count.saturating_add(self.pending.len()) < self.max_run_samples {
                self.pending.push(frame.clone());
            }
            if self.recorded_count.saturating_add(self.pending.len()) >= self.max_run_samples {
                self.finish_active("sample-limit");
            } else if self.pending.len() >= Self::MAX_PENDING_SAMPLES {
                self.flush_pending();
            }
        }
    }
    pub fn live(&self) -> Value {
        let fresh = self
            .progress_at
            .is_some_and(|t| t.elapsed().as_secs_f64() < 2.0)
            && self.stable_frames >= 2;
        let count = self.recorded_count + self.pending.len();
        json!({"identity":self.latest_identity,"fresh":fresh,"source":if fresh{"measured"}else{"unknown"},"activeRun":self.active,"sampleCount":count,"state":if self.active.as_ref().is_some_and(|_|count>0){"recording"}else if self.active.is_some(){"waiting-for-race"}else{"idle"},"error":self.last_error})
    }
    pub fn record(&mut self, frame: &Value) {
        self.observe(frame)
    }
    pub fn create(&self, request: Value) -> ApiResult<Value> {
        self.create_verified(request, None)
    }
    fn create_verified(
        &self,
        request: Value,
        verified: Option<&crate::tuning::evidence::VerifiedRecommendation>,
    ) -> ApiResult<Value> {
        crate::tuning::archive::ensure_active(&request["recommendation"])?;
        validate_request("workflow", &request)?;
        let id = Uuid::new_v4().simple().to_string();
        let mut payload = request.as_object().cloned().unwrap_or_default();
        payload.insert(
            "identitySource".into(),
            Value::String(
                if self.live()["fresh"].as_bool() == Some(true) {
                    "measured"
                } else {
                    "game-confirmed"
                }
                .into(),
            ),
        );
        let workflow = RoadStore::document("workflow", &id, &Value::Object(payload), Some(&id));
        let rec = request.get("recommendation");
        if let Some(rec) = rec.filter(|v| !v.is_null()) {
            if !verified.is_some_and(|v| v.matches(rec, request.get("identity"))) {
                self.validate_recommendation(rec, request.get("identity"))?;
            }
        }
        let mut fields = serde_json::Map::new();
        if let Some(rec) = rec.and_then(|v| v.get("fields")).and_then(Value::as_object) {
            for (key, value) in rec {
                let mut field = value.as_object().cloned().unwrap_or_default();
                field.insert("source".into(), Value::String("estimate".into()));
                fields.insert(key.clone(), Value::Object(field));
            }
        }
        let mut setup = json!({"label":"A","fields":fields,"confirmationScope":if rec.is_some_and(|v|!v.is_null()){"partial"}else{"observation-only"},"formulaVersion":rec.and_then(|v|v.get("formulaVersion")),"source":if rec.is_some_and(|v|!v.is_null()){"recommendation"}else{"unknown"},"inputSnapshot":rec.and_then(|v|v.get("inputSnapshot")),"baselineSetupId":null});
        setup = RoadStore::document("setup", &id, &setup, None);
        self.store.append_documents(&[workflow.clone(), setup])?;
        Ok(workflow)
    }
    fn validate_recommendation(
        &self,
        recommendation: &Value,
        identity: Option<&Value>,
    ) -> ApiResult<()> {
        crate::tuning::archive::ensure_active(recommendation)?;
        crate::tuning::evidence::EvidenceService {
            store: self.store.clone(),
        }
        .verify_recommendation(recommendation, identity)
    }

    pub fn handle(&mut self, method: &str, path: &str, body: Option<&Value>) -> ApiResult<Value> {
        self.handle_verified(method, path, body, None)
    }
    pub(crate) fn handle_verified(
        &mut self,
        method: &str,
        path: &str,
        body: Option<&Value>,
        verified: Option<&crate::tuning::evidence::VerifiedRecommendation>,
    ) -> ApiResult<Value> {
        let b = body.cloned().unwrap_or_else(|| json!({}));
        let normalized = path.strip_prefix("/api/road").unwrap_or(path);
        let p = normalized
            .trim_matches('/')
            .split('/')
            .filter(|x| !x.is_empty())
            .collect::<Vec<_>>();
        if method == "GET" && p == ["live"] {
            return Ok(self.live());
        }
        if method == "GET" && p == ["engine-observations"] {
            return Ok(Value::Array(
                self.store
                    .list(None, Some("engine-observation"), true)?
                    .into_iter()
                    .filter_map(|x| x.get("observation").cloned())
                    .collect(),
            ));
        }
        if method == "POST" && p == ["engine-observations"] {
            validate_request("engine", &b)?;
            return self.store.save_engine(&b);
        }
        if method == "GET" && p.len() == 3 && p[0] == "engine-observations" && p[2] == "capture" {
            return Ok(self.store.get(p[1], Some("engine-observation"), None)?["capture"].clone());
        }
        if method == "GET" && p == ["archives"] {
            return crate::tuning::archive::list(&self.store);
        }
        if method == "GET" && p == ["compatibility"] {
            return Ok(Value::Array(
                self.store
                    .list(None, Some("compatibility"), false)?
                    .into_iter()
                    .filter(|record| !crate::tuning::archive::is_retired(&record["recommendation"]))
                    .collect(),
            ));
        }
        if method == "POST" && p == ["compatibility"] {
            crate::tuning::archive::ensure_active(&b["recommendation"])?;
            validate_request("compatibility", &b)?;
            if !verified.is_some_and(|v| v.matches(&b["recommendation"], None)) {
                self.validate_recommendation(&b["recommendation"], None)?;
            }
            let mut x = b.as_object().cloned().unwrap_or_default();
            x.insert("status".into(), Value::String("compatibility-only".into()));
            return self
                .store
                .append("compatibility", "compatibility", &Value::Object(x), None);
        }
        if method == "POST" && p == ["stop"] {
            self.stop()?;
            return Ok(json!({"saved":true}));
        }
        if method == "GET" && p == ["workflows"] {
            return Ok(Value::Array(
                self.store
                    .list(None, Some("workflow"), false)?
                    .into_iter()
                    .filter(|record| !crate::tuning::archive::is_retired(&record["recommendation"]))
                    .collect(),
            ));
        }
        if method == "POST" && p == ["workflows"] {
            return self.create_verified(b, verified);
        }
        if p.len() >= 2 && p[0] == "workflows" {
            let wf = p[1];
            if method != "GET" {
                let record = self.store.get(wf, Some("workflow"), None)?;
                crate::tuning::archive::ensure_active(&record["recommendation"])?;
            }
            if method == "GET" && p.len() == 2 {
                let _ = self.store.get(wf, Some("workflow"), None)?;
                return Ok(Value::Array(self.store.list(Some(wf), None, false)?));
            }
            if method == "POST" && p.len() == 3 && p[2] == "runs" {
                return self.start_run(wf, &b);
            }
            if method == "POST" && p.len() == 3 && p[2] == "candidates" {
                validate_request("candidate", &b)?;
                let run = self.store.get(
                    b["baselineRunId"].as_str().unwrap_or(""),
                    Some("run"),
                    Some(wf),
                )?;
                if self
                    .store
                    .list(Some(wf), Some("summary"), false)?
                    .iter()
                    .all(|x| x["runId"] != run["id"])
                {
                    return Err(ApiError::conflict(
                        "Save the baseline run before preparing a candidate",
                    ));
                }
                let basis = self.store.get(
                    run["setupId"].as_str().unwrap_or(""),
                    Some("setup"),
                    Some(wf),
                )?;
                if basis["baselineSetupId"].is_string() {
                    return Err(ApiError::conflict(
                        "Keep a candidate as the new baseline before preparing another change",
                    ));
                }
                let parameter = b["parameter"].as_str().unwrap_or("");
                let mut fields = basis["fields"].as_object().cloned().unwrap_or_default();
                if let Some(existing) = fields.get(parameter) {
                    if existing["unit"] != b["baseline"]["unit"]
                        || existing["value"]
                            .as_f64()
                            .zip(b["baseline"]["value"].as_f64())
                            .is_some_and(|(x, y)| (x - y).abs() > 1e-6)
                    {
                        return Err(ApiError::conflict("Use the same saved unit and value for A, or record a new baseline after changing them"));
                    }
                }
                fields.insert(parameter.into(), b["baseline"].clone());
                let baseline=self.store.append("setup",wf,&json!({"label":"A","fields":fields,"confirmationScope":"partial","source":"game-confirmed","baselineSetupId":null,"basisSetupId":basis["id"],"basisRunId":run["id"],"readbackTiming":"after-run-unchanged","formulaVersion":basis["formulaVersion"]}),None)?;
                let mut proposal = b.as_object().cloned().unwrap_or_default();
                proposal.insert("baselineSetupId".into(), baseline["id"].clone());
                proposal.insert(
                    "methodVersion".into(),
                    Value::String("road-exploration/v1".into()),
                );
                proposal.insert("evidenceLevel".into(), Value::String("exploratory".into()));
                proposal.insert("status".into(), Value::String("draft".into()));
                let proposal = self
                    .store
                    .append("feedback", wf, &Value::Object(proposal), None)?;
                let mut candidate_fields =
                    baseline["fields"].as_object().cloned().unwrap_or_default();
                let mut setting = b["baseline"].clone();
                if let Some(s) = setting.as_object_mut() {
                    s.insert("value".into(), b["candidateValue"].clone());
                    s.insert("source".into(), Value::String("estimate".into()));
                }
                candidate_fields.insert(parameter.into(), setting);
                let candidate = json!({"label":"B","fields":candidate_fields,"confirmationScope":"partial","source":b["source"],"baselineSetupId":baseline["id"],"feedbackId":proposal["id"],"targetParameter":parameter,"formulaVersion":null,"status":"draft"});
                return self.store.append("setup", wf, &candidate, None);
            }
            if method == "POST" && p.len() == 3 && p[2] == "stop" {
                self.stop()?;
                return Ok(json!({"saved":true}));
            }
            if method == "POST" && p.len() == 5 && p[2] == "runs" && p[4] == "finish" {
                validate_request("finish", &b)?;
                let _ = self.store.get(p[3], Some("run"), Some(wf))?;
                if self
                    .store
                    .list(Some(wf), Some("summary"), false)?
                    .iter()
                    .all(|x| x["runId"] != p[3])
                {
                    return Err(ApiError::conflict(
                        "Save the recorded run before confirming its result",
                    ));
                }
                return self.store.append(
                    "finish",
                    wf,
                    &{
                        let mut x = b.as_object().cloned().unwrap_or_default();
                        x.insert("runId".into(), Value::String(p[3].into()));
                        Value::Object(x)
                    },
                    None,
                );
            }
            if method == "GET" && p.len() == 5 && p[2] == "runs" && p[4] == "capture" {
                return export_road_capture(self.database.as_ref(), &self.store, wf, p[3]);
            }
            if method == "POST" && p.len() == 3 && p[2] == "comparisons" {
                return compare_road_runs(&self.store, self.database.as_ref(), wf, &b);
            }
            if method == "POST" && p.len() == 3 && p[2] == "decisions" {
                validate_request("decision", &b)?;
                let report = self.store.get(
                    b["reportId"].as_str().unwrap_or(""),
                    Some("comparison"),
                    Some(wf),
                )?;
                let choice = b["choice"].as_str().unwrap_or("");
                let selected_id = if choice == "keep-candidate" {
                    report["candidateSetupId"].as_str().unwrap_or("")
                } else {
                    report["baselineSetupId"].as_str().unwrap_or("")
                };
                let selected = self.store.get(selected_id, Some("setup"), Some(wf))?;
                let promoted = if choice == "keep-candidate" {
                    let mut x = selected.as_object().cloned().unwrap_or_default();
                    for k in [
                        "id",
                        "createdAt",
                        "schema",
                        "workflowId",
                        "kind",
                        "feedbackId",
                        "targetParameter",
                    ] {
                        x.remove(k);
                    }
                    x.insert("label".into(), Value::String("A".into()));
                    x.insert("baselineSetupId".into(), Value::Null);
                    x.insert("basisSetupId".into(), Value::String(selected_id.into()));
                    x.insert(
                        "source".into(),
                        Value::String("user-selected-candidate".into()),
                    );
                    x.insert("status".into(), Value::String("draft".into()));
                    x.insert("reportId".into(), b["reportId"].clone());
                    Some(RoadStore::document("setup", wf, &Value::Object(x), None))
                } else {
                    None
                };
                let setup = promoted.as_ref().unwrap_or(&selected);
                let decision = RoadStore::document(
                    "decision",
                    wf,
                    &json!({"reportId":b["reportId"],"choice":choice,"setupId":setup["id"],"selectedSetupId":selected_id,"draft":setup,"status":"awaiting-game-confirmation"}),
                    None,
                );
                let mut docs = Vec::new();
                if let Some(p) = promoted {
                    docs.push(p)
                }
                docs.push(decision.clone());
                self.store.append_documents(&docs)?;
                return Ok(decision);
            }
        }
        Err(ApiError::new(404, "Road endpoint not found"))
    }
    pub fn maintain(&mut self) {
        self.flush_pending();
    }
    pub fn shutdown(&mut self) {
        self.flush_pending();
        if let Err(error) = self.writer.flush() {
            self.last_error = Some(error);
        }
    }
    pub fn persistence_metrics(&self) -> Value {
        self.writer.snapshot()
    }
    fn flush_pending(&mut self) {
        if self.pending.is_empty() {
            return;
        }
        let sid = self
            .active
            .as_ref()
            .and_then(Value::as_object)
            .and_then(|a| a.get("sessionId"))
            .and_then(Value::as_str)
            .map(str::to_owned);
        if let Some(sid) = sid {
            let points = std::mem::take(&mut self.pending);
            self.recorded_count += points.len();
            if let Err(e) = self.writer.submit(RecorderCommand::WritePoints {
                session_id: sid,
                points,
            }) {
                self.last_error = Some(e);
            }
        }
    }
    pub fn start_run(&mut self, workflow_id: &str, request: &Value) -> ApiResult<Value> {
        validate_request("start", request)?;
        if self.active.is_some() {
            return Err(ApiError::conflict(
                "Save the current Road run before starting another",
            ));
        }
        let workflow = self.store.get(workflow_id, Some("workflow"), None)?;
        crate::tuning::archive::ensure_active(&workflow["recommendation"])?;
        let setup_id = request["setupId"]
            .as_str()
            .ok_or_else(|| ApiError::invalid("setupId is required"))?;
        let setup = self.store.get(setup_id, Some("setup"), Some(workflow_id))?;
        if let Some(rec) = workflow.get("recommendation") {
            if !rec.is_null() && rec.get("inputSnapshot") != request.get("inputSnapshot") {
                return Err(ApiError::conflict("Vehicle inputs changed. Create a new baseline and confirm the game settings again."));
            }
        }
        if !self.live()["fresh"].as_bool().unwrap_or(false)
            || self.latest_identity != Some(workflow["identity"].clone())
        {
            return Err(ApiError::conflict(
                "Fresh progressing telemetry from the selected car and configuration is required",
            ));
        }
        let session_id = Uuid::new_v4().simple().to_string();
        self.writer
            .submit(RecorderCommand::CreateSession {
                session_id: session_id.clone(),
                car_ordinal: workflow["identity"]["ordinal"].as_i64().unwrap_or(0),
                car_name: workflow["carName"].as_str().unwrap_or("").to_owned(),
                car_class: self.latest_class,
                car_pi: workflow["identity"]["performanceIndex"]
                    .as_i64()
                    .unwrap_or(0),
                start_time: SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs_f64(),
            })
            .map_err(|e| ApiError::internal("Operation failed", e))?;
        if let Err(error) = self.writer.flush() {
            self.cancel_start(&session_id);
            return Err(ApiError::internal("Operation failed", error));
        }
        self.pending.clear();
        self.recorded_count = 0;
        let mut payload = request.as_object().cloned().unwrap_or_default();
        payload.insert("sessionId".into(), Value::String(session_id.clone()));
        payload.insert("identity".into(), workflow["identity"].clone());
        payload.insert(
            "setupConfirmationScope".into(),
            setup["confirmationScope"].clone(),
        );
        payload.insert("event".into(), workflow["event"].clone());
        payload.insert(
            "settingsSource".into(),
            Value::String("game-confirmed".into()),
        );
        payload.insert(
            "armedTimestamp".into(),
            self.latest_timestamp
                .map_or(Value::Null, |x| json!(f64::from(x))),
        );
        let mut applied = serde_json::Map::new();
        for (key, value) in setup["fields"].as_object().into_iter().flatten() {
            let mut field = value.as_object().cloned().unwrap_or_default();
            field.insert("source".into(), Value::String("game-confirmed".into()));
            applied.insert(key.clone(), Value::Object(field));
        }
        payload.insert("appliedSetup".into(), Value::Object(applied));
        let run = match self
            .store
            .append("run", workflow_id, &Value::Object(payload), None)
        {
            Ok(run) => run,
            Err(error) => {
                self.cancel_start(&session_id);
                return Err(error);
            }
        };
        self.active = Some(
            json!({"id":run["id"],"workflowId":workflow_id,"sessionId":session_id,"identity":workflow["identity"],"armedSequence":self.sequence}),
        );
        Ok(run)
    }
    fn cancel_start(&self, session_id: &str) {
        // A failed HTTP start must also release the reserved finalizer slot.
        let _ = self.writer.submit(RecorderCommand::Finalize {
            session_id: session_id.to_owned(),
            metadata: json!({"endReason":"start-failed","incompletePersistence":true}),
        });
        let _ = self.writer.flush();
    }
    pub fn stop(&mut self) -> ApiResult<()> {
        self.flush_pending();
        if let Some(active) = self.active.take() {
            self.finish_run(active, "manual-stop")?;
        }
        self.writer
            .flush()
            .map_err(|e| ApiError::internal("Operation failed", e))?;
        Ok(())
    }
    fn finish_run(&self, run: Value, reason: &str) -> ApiResult<()> {
        let database = self.database.clone();
        let store = self.store.clone();
        let reason = reason.to_owned();
        self.writer
            .finalize(
                run["sessionId"].as_str().unwrap_or("").to_owned(),
                json!({"endReason":reason,"incompletePersistence":false}),
                move || {
                    Self::summarize_saved(&database, &store, &run, &reason)
                        .map(|_| ())
                        .map_err(|e| e.to_string())
                },
            )
            .map_err(|e| ApiError::internal("Operation failed", e))
    }
    pub fn recover(&mut self) -> ApiResult<()> {
        let retired = self
            .store
            .list(None, Some("workflow"), true)?
            .into_iter()
            .filter(|workflow| crate::tuning::archive::is_retired(&workflow["recommendation"]))
            .filter_map(|workflow| workflow["id"].as_str().map(str::to_owned))
            .collect::<std::collections::HashSet<_>>();
        for d in self.store.list(None, Some("run"), true)? {
            if retired.contains(d["workflowId"].as_str().unwrap_or("")) {
                continue;
            }
            if self
                .store
                .list(
                    Some(d["workflowId"].as_str().unwrap_or("")),
                    Some("summary"),
                    false,
                )?
                .iter()
                .all(|x| x["runId"] != d["id"])
            {
                let _ = self.summarize_with_reason(&d, "application-interrupted")?;
            }
        }
        Ok(())
    }
    fn summarize_with_reason(&self, run: &Value, reason: &str) -> ApiResult<Value> {
        Self::summarize_saved(&self.database, &self.store, run, reason)
    }
    fn summarize_saved(
        database: &TelemetryStore,
        store: &RoadStore,
        run: &Value,
        reason: &str,
    ) -> ApiResult<Value> {
        let sid = run["sessionId"].as_str().unwrap_or("");
        // [PERF] Project only the 25 fields consumed by road summary, lap summary, and race coverage.
        static SUMMARY_CH: std::sync::LazyLock<std::collections::HashSet<String>> =
            std::sync::LazyLock::new(|| {
                "CurrentRaceTime sourceSchema TimestampMS time SpeedMetersPerSecond CurrentEngineRpm PowerWatts TorqueNewtons AccelerationX AccelerationY AccelerationZ AngularVelocityY AccelInput BrakeInput SteerInput ClutchInput HandBrakeInput TireTemp NormalizedSuspensionTravel SuspTravel TireSlipRatio TireSlipAngle LapNumber LastLap CurrentLap"
                    .split_whitespace().map(str::to_owned).collect()
            });
        let points = database
            .get_telemetry_points_filtered(sid, None, 1, Some(&SUMMARY_CH))
            .map_err(|e| ApiError::internal("Operation failed", e))?;
        let mut meta = database
            .get_session_metadata(sid)
            .map_err(|e| ApiError::internal("Operation failed", e))?;
        if meta["state"] != "finalized" {
            let _self_result=database.finalize_session(sid,json!({"endReason":reason,"incompletePersistence":reason=="application-interrupted"})).map_err(|e| ApiError::internal("Operation failed", e))?;
            meta = database
                .get_session_metadata(sid)
                .map_err(|e| ApiError::internal("Operation failed", e))?;
        }
        let race: Vec<f64> = points
            .iter()
            .filter_map(|p| p.get("CurrentRaceTime").and_then(Value::as_f64))
            .collect();
        let schemas = points
            .iter()
            .map(|p| {
                p.get("sourceSchema")
                    .and_then(Value::as_str)
                    .unwrap_or("unknown")
                    .to_owned()
            })
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .map(Value::String)
            .collect::<Vec<_>>();
        store.append("summary",run["workflowId"].as_str().unwrap_or(""),&json!({"runId":run["id"],"sessionId":sid,"observations":summarize_road_observations(&points),"recording":meta,"raceTimeCoverage":{"firstSeconds":race.first(),"lastSeconds":race.last()},"sourceSchemas":schemas}),None)
    }
}
