use super::contract::{DecodedRow, LEGACY_POINT_SCHEMA};
use rusqlite::{params, Connection, OptionalExtension};
use serde::de::{Deserialize, DeserializeSeed, Deserializer, MapAccess, SeqAccess, Visitor};
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};

const TELEMETRY_ROW_COLUMNS: &str = "relative_time,lap_number,lap_distance,speed,rpm,gear,accel_pct,brake_pct,steer_pct,accel_x,accel_y,accel_z,pos_x,pos_y,pos_z,susp_fl,susp_fr,susp_rl,susp_rr,slip_angle_fl,slip_angle_fr,slip_angle_rl,slip_angle_rr,slip_ratio_fl,slip_ratio_fr,slip_ratio_rl,slip_ratio_rr,temp_fl,temp_fr,temp_rl,temp_rr,clutch_pct,handbrake_pct,susp_meters_fl,susp_meters_fr,susp_meters_rl,susp_meters_rr,power_watts,torque_newtons,boost,fuel,raw_json";

pub struct TelemetryStore {
    path: PathBuf,
}
impl TelemetryStore {
    pub fn new(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?
        }
        let s = Self {
            path: path.to_path_buf(),
        };
        s.init()?;
        Ok(s)
    }
    fn conn(&self) -> Result<Connection, String> {
        let c = Connection::open(&self.path).map_err(|e| e.to_string())?;
        c.execute_batch(
            "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;",
        )
        .map_err(|e| e.to_string())?;
        Ok(c)
    }
    fn init(&self) -> Result<(), String> {
        let c = self.conn()?;
        c.execute_batch(r#"CREATE TABLE IF NOT EXISTS sessions(session_id TEXT PRIMARY KEY,car_ordinal INTEGER DEFAULT 0,car_name TEXT DEFAULT 'Unknown Car',car_class INTEGER DEFAULT 0,car_pi INTEGER DEFAULT 0,start_time REAL NOT NULL,total_laps INTEGER DEFAULT 0,best_lap_time REAL DEFAULT 0.0,total_distance REAL DEFAULT 0.0,metadata_json TEXT);CREATE TABLE IF NOT EXISTS laps(session_id TEXT NOT NULL,lap_number INTEGER NOT NULL,lap_time REAL DEFAULT 0.0,start_distance REAL DEFAULT 0.0,end_distance REAL DEFAULT 0.0,max_speed_kmh REAL DEFAULT 0.0,avg_speed_kmh REAL DEFAULT 0.0,lap_time_source TEXT DEFAULT 'sample-span-estimate',complete INTEGER DEFAULT 0,observed_span REAL,PRIMARY KEY(session_id,lap_number),FOREIGN KEY(session_id) REFERENCES sessions(session_id) ON DELETE CASCADE);CREATE TABLE IF NOT EXISTS telemetry_channels(id INTEGER PRIMARY KEY AUTOINCREMENT,session_id TEXT NOT NULL,lap_number INTEGER NOT NULL,relative_time REAL NOT NULL,lap_distance REAL DEFAULT 0.0,speed REAL DEFAULT 0.0,rpm REAL DEFAULT 0.0,gear INTEGER DEFAULT 0,accel_pct REAL DEFAULT 0.0,brake_pct REAL DEFAULT 0.0,steer_pct REAL DEFAULT 0.0,clutch_pct REAL DEFAULT 0.0,handbrake_pct REAL DEFAULT 0.0,accel_x REAL DEFAULT 0.0,accel_y REAL DEFAULT 0.0,accel_z REAL DEFAULT 0.0,yaw REAL DEFAULT 0.0,pitch REAL DEFAULT 0.0,roll REAL DEFAULT 0.0,pos_x REAL DEFAULT 0.0,pos_y REAL DEFAULT 0.0,pos_z REAL DEFAULT 0.0,susp_fl REAL DEFAULT 0.0,susp_fr REAL DEFAULT 0.0,susp_rl REAL DEFAULT 0.0,susp_rr REAL DEFAULT 0.0,slip_angle_fl REAL DEFAULT 0.0,slip_angle_fr REAL DEFAULT 0.0,slip_angle_rl REAL DEFAULT 0.0,slip_angle_rr REAL DEFAULT 0.0,slip_ratio_fl REAL DEFAULT 0.0,slip_ratio_fr REAL DEFAULT 0.0,slip_ratio_rl REAL DEFAULT 0.0,slip_ratio_rr REAL DEFAULT 0.0,temp_fl REAL DEFAULT 0.0,temp_fr REAL DEFAULT 0.0,temp_rl REAL DEFAULT 0.0,temp_rr REAL DEFAULT 0.0,susp_meters_fl REAL DEFAULT 0.0,susp_meters_fr REAL DEFAULT 0.0,susp_meters_rl REAL DEFAULT 0.0,susp_meters_rr REAL DEFAULT 0.0,power_watts REAL DEFAULT 0.0,torque_newtons REAL DEFAULT 0.0,boost REAL DEFAULT 0.0,fuel REAL DEFAULT 1.0,raw_json TEXT,FOREIGN KEY(session_id) REFERENCES sessions(session_id) ON DELETE CASCADE);CREATE TABLE IF NOT EXISTS custom_routes(route_id TEXT PRIMARY KEY,name TEXT NOT NULL,mode TEXT NOT NULL,start_x REAL NOT NULL,start_y REAL NOT NULL,start_z REAL NOT NULL,start_radius REAL NOT NULL,end_x REAL,end_y REAL,end_z REAL,end_radius REAL,metadata_json TEXT,created_at REAL NOT NULL,updated_at REAL NOT NULL);CREATE INDEX IF NOT EXISTS idx_telemetry_session_lap ON telemetry_channels(session_id,lap_number);CREATE INDEX IF NOT EXISTS idx_telemetry_distance ON telemetry_channels(session_id,lap_distance);"#).map_err(|e|e.to_string())?;
        for (table, columns) in [
            ("sessions", vec![("metadata_json", "TEXT")]),
            (
                "laps",
                vec![
                    ("lap_time_source", "TEXT DEFAULT 'sample-span-estimate'"),
                    ("complete", "INTEGER DEFAULT 0"),
                    ("observed_span", "REAL"),
                ],
            ),
            (
                "telemetry_channels",
                vec![
                    ("raw_json", "TEXT"),
                    ("susp_meters_fl", "REAL DEFAULT 0.0"),
                    ("susp_meters_fr", "REAL DEFAULT 0.0"),
                    ("susp_meters_rl", "REAL DEFAULT 0.0"),
                    ("susp_meters_rr", "REAL DEFAULT 0.0"),
                    ("power_watts", "REAL DEFAULT 0.0"),
                    ("torque_newtons", "REAL DEFAULT 0.0"),
                    ("boost", "REAL DEFAULT 0.0"),
                    ("fuel", "REAL DEFAULT 1.0"),
                ],
            ),
        ] {
            let sql = format!("PRAGMA table_info({table})");
            let existing = c
                .prepare(&sql)
                .map_err(|e| e.to_string())?
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect::<std::collections::HashSet<_>>();
            for (name, definition) in columns {
                if !existing.contains(name) {
                    c.execute(
                        &format!("ALTER TABLE {table} ADD COLUMN {name} {definition}"),
                        [],
                    )
                    .map_err(|e| e.to_string())?;
                }
            }
        }
        c.execute_batch("CREATE INDEX IF NOT EXISTS idx_telemetry_session_lap ON telemetry_channels(session_id,lap_number);CREATE INDEX IF NOT EXISTS idx_telemetry_distance ON telemetry_channels(session_id,lap_distance);CREATE INDEX IF NOT EXISTS idx_telemetry_session_id ON telemetry_channels(session_id,id);").map_err(|e| e.to_string())
    }
    pub fn create_session(
        &self,
        session_id: &str,
        car_ordinal: i64,
        car_name: &str,
        car_class: i64,
        car_pi: i64,
        start_time: f64,
    ) -> Result<(), String> {
        let c = self.conn()?;
        c.execute("INSERT OR REPLACE INTO sessions(session_id,car_ordinal,car_name,car_class,car_pi,start_time) VALUES(?,?,?,?,?,?)",params![session_id,car_ordinal,car_name,car_class,car_pi,start_time]).map_err(|e|e.to_string()).map(|_|())
    }
    pub fn insert_points_batch(&self, session_id: &str, points: &[Value]) -> Result<(), String> {
        if points.is_empty() {
            return Ok(());
        }
        let mut c = self.conn()?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        let mut insert = tx
            .prepare("INSERT INTO telemetry_channels(session_id,lap_number,relative_time,lap_distance,speed,rpm,gear,accel_pct,brake_pct,steer_pct,clutch_pct,handbrake_pct,accel_x,accel_y,accel_z,yaw,pitch,roll,pos_x,pos_y,pos_z,susp_fl,susp_fr,susp_rl,susp_rr,slip_angle_fl,slip_angle_fr,slip_angle_rl,slip_angle_rr,slip_ratio_fl,slip_ratio_fr,slip_ratio_rl,slip_ratio_rr,temp_fl,temp_fr,temp_rl,temp_rr,susp_meters_fl,susp_meters_fr,susp_meters_rl,susp_meters_rr,power_watts,torque_newtons,boost,fuel,raw_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
            .map_err(|e| e.to_string())?;
        // [PERF] Stream canonical raw_json into a reused buffer and read stack columns without 66-key IndexMap allocs.
        let mut raw_buf = Vec::with_capacity(2048);
        for source in points {
            let p = DecodedRow::encode(source, &mut raw_buf).map_err(|e| e.to_string())?;
            let (a, arr) = (|k| p.f64(k), |k, i| p.vec_f64(k, i));
            insert
                .execute(params![
                    session_id,
                    p.i64("LapNumber"),
                    a("time").unwrap_or(0.0),
                    a("DistanceTraveled"),
                    a("SpeedMetersPerSecond").map(|x| x * 3.6),
                    a("CurrentEngineRpm"),
                    p.i64("Gear"),
                    a("accel_pct"),
                    a("brake_pct"),
                    a("steer_pct"),
                    a("clutch_pct"),
                    a("handbrake_pct"),
                    a("AccelerationX").map(|x| x / 9.81),
                    a("AccelerationY").map(|x| x / 9.81),
                    a("AccelerationZ").map(|x| x / 9.81),
                    a("Yaw"),
                    a("Pitch"),
                    a("Roll"),
                    a("PositionX"),
                    a("PositionY"),
                    a("PositionZ"),
                    arr("NormalizedSuspensionTravel", 0),
                    arr("NormalizedSuspensionTravel", 1),
                    arr("NormalizedSuspensionTravel", 2),
                    arr("NormalizedSuspensionTravel", 3),
                    arr("TireSlipAngle", 0).map(|x| x * 57.29578),
                    arr("TireSlipAngle", 1).map(|x| x * 57.29578),
                    arr("TireSlipAngle", 2).map(|x| x * 57.29578),
                    arr("TireSlipAngle", 3).map(|x| x * 57.29578),
                    arr("TireSlipRatio", 0),
                    arr("TireSlipRatio", 1),
                    arr("TireSlipRatio", 2),
                    arr("TireSlipRatio", 3),
                    arr("TireTemp", 0),
                    arr("TireTemp", 1),
                    arr("TireTemp", 2),
                    arr("TireTemp", 3),
                    arr("SuspensionTravelMeters", 0),
                    arr("SuspensionTravelMeters", 1),
                    arr("SuspensionTravelMeters", 2),
                    arr("SuspensionTravelMeters", 3),
                    a("PowerWatts"),
                    a("TorqueNewtons"),
                    a("Boost"),
                    a("Fuel").unwrap_or(1.0),
                    std::str::from_utf8(&raw_buf).map_err(|e| e.to_string())?
                ])
                .map_err(|e| e.to_string())?;
        }
        drop(insert);
        tx.commit().map_err(|e| e.to_string())
    }
    pub fn get_session_metadata(&self, id: &str) -> Result<Value, String> {
        let c = self.conn()?;
        let raw: Option<String> = c
            .query_row(
                "SELECT metadata_json FROM sessions WHERE session_id=?",
                params![id],
                |r| r.get::<_, Option<String>>(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .flatten();
        Ok(raw
            .and_then(|x| serde_json::from_str(&x).ok())
            .unwrap_or_else(|| Value::Object(Map::new())))
    }
    pub fn get_session_laps(&self, id: &str) -> Result<Vec<Value>, String> {
        let c = self.conn()?;
        let mut st = c.prepare("SELECT lap_number,lap_time,start_distance,end_distance,max_speed_kmh,avg_speed_kmh,lap_time_source,complete,observed_span FROM laps WHERE session_id=? ORDER BY lap_number ASC").map_err(|e| e.to_string())?;
        let rows = st.query_map(params![id], |r| Ok(serde_json::json!({
            "lap_number": r.get::<_, i64>(0)?, "lap_time": r.get::<_, Option<f64>>(1)?,
            "start_distance": r.get::<_, Option<f64>>(2)?, "end_distance": r.get::<_, Option<f64>>(3)?,
            "max_speed_kmh": r.get::<_, Option<f64>>(4)?, "avg_speed_kmh": r.get::<_, Option<f64>>(5)?,
            "lap_time_source": r.get::<_, Option<String>>(6)?.unwrap_or_else(|| "sample-span-estimate".into()),
            "complete": r.get::<_, i64>(7)?, "observed_span": r.get::<_, Option<f64>>(8)?
        }))).map_err(|e| e.to_string())?;
        rows.map(|r| r.map_err(|e| e.to_string())).collect()
    }
    pub fn set_session_metadata(&self, id: &str, metadata: &Value) -> Result<(), String> {
        let c = self.conn()?;
        c.execute(
            "UPDATE sessions SET metadata_json=? WHERE session_id=?",
            params![
                serde_json::to_string(metadata).map_err(|e| e.to_string())?,
                id
            ],
        )
        .map_err(|e| e.to_string())
        .map(|_| ())
    }
    pub fn get_telemetry_points(&self, id: &str, lap: Option<i64>) -> Result<Vec<Value>, String> {
        self.get_telemetry_points_filtered(id, lap, 1, None)
    }
    /// [PERF] Stream validated `raw_json` rows directly into a JSON array byte buffer,
    /// avoiding 10k+ per-row `IndexMap` deserialization/re-serialization round-trips.
    pub fn get_telemetry_points_json(&self, id: &str, lap: Option<i64>) -> Result<Vec<u8>, String> {
        let c = self.conn()?;
        (|| -> rusqlite::Result<Vec<u8>> {
            let lap_filter = if lap.is_some() { " AND lap_number=?" } else { "" };
            let mut st = c.prepare(&format!("SELECT id, raw_json FROM telemetry_channels WHERE session_id=?{lap_filter} ORDER BY id ASC"))?;
            let mut rows = match lap {
                Some(l) => st.query(params![id, l])?,
                None => st.query(params![id])?,
            };
            let (mut fb, mut out) = (None, Vec::with_capacity(64 * 1024));
            out.push(b'[');
            while let Some(row) = rows.next()? {
                if out.len() > 1 {
                    out.push(b',');
                }
                if let Some(s) = str_col(&row, 1)?.filter(|s| serde_json::from_str::<ValidatedJson>(s).is_ok()) {
                    out.extend_from_slice(s.trim().as_bytes());
                } else {
                    if fb.is_none() {
                        fb = Some(c.prepare(&format!("SELECT {TELEMETRY_ROW_COLUMNS} FROM telemetry_channels WHERE id=?"))?);
                    }
                    let val = fb.as_mut().unwrap().query_row(params![row.get::<_, i64>(0)?], row_value)?;
                    serde_json::to_writer(&mut out, &val).map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                }
            }
            out.push(b']');
            Ok(out)
        })()
        .map_err(|e| e.to_string())
    }
    pub fn get_latest_telemetry_point(&self, id: &str) -> Result<Option<Value>, String> {
        let c = self.conn()?;
        let mut st = c.prepare(&format!("SELECT {TELEMETRY_ROW_COLUMNS} FROM telemetry_channels WHERE session_id=? ORDER BY id DESC LIMIT 1")).map_err(|e| e.to_string())?;
        st.query_row(params![id], row_value)
            .optional()
            .map_err(|e| e.to_string())
    }
    pub fn get_telemetry_points_filtered(
        &self,
        id: &str,
        lap: Option<i64>,
        downsample: usize,
        channels: Option<&std::collections::HashSet<String>>,
    ) -> Result<Vec<Value>, String> {
        let c = self.conn()?;
        let mut q = "SELECT id, raw_json FROM telemetry_channels WHERE session_id=?".to_owned();
        if lap.is_some() {
            q.push_str(" AND lap_number=?")
        }
        q.push_str(" ORDER BY id ASC");
        let mut st = c.prepare(&q).map_err(|e| e.to_string())?;
        let mut rows = if let Some(l) = lap {
            st.query(params![id, l]).map_err(|e| e.to_string())?
        } else {
            st.query(params![id]).map_err(|e| e.to_string())?
        };
        let (mut fb, mut out) = (None, Vec::new());
        let step = downsample.max(1);
        let mut ordinal = 0usize;
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            if ordinal % step != 0 {
                ordinal += 1;
                continue;
            }
            // [PERF] Project only requested JSON channels via zero-alloc visitor; lazily read legacy columns on fallback.
            out.push(read_filtered(&c, &mut fb, &row, channels).map_err(|e| e.to_string())?);
            ordinal += 1;
        }
        Ok(out)
    }
    pub fn finalize_session(&self, id: &str, metadata: Value) -> Result<Value, String> {
        // [PERF] Reuse one connection and project only the 9 scalar fields needed
        // for finalization instead of materializing full 66-key Value objects per row.
        let mut c = self.conn()?;
        let points: Vec<FinalizePoint> = c
            .prepare("SELECT relative_time,lap_number,lap_distance,speed,accel_pct,raw_json FROM telemetry_channels WHERE session_id=? ORDER BY id ASC")
            .and_then(|mut st| st.query_map(params![id], finalize_row)?.collect())
            .map_err(|e| e.to_string())?;
        let (mut dist_min, mut dist_max) = (f64::INFINITY, f64::NEG_INFINITY);
        let mut complete = 0;
        let mut best = f64::INFINITY;
        #[derive(Default)]
        struct LapAgg {
            first_point_time: Option<Option<f64>>,
            time_first: Option<f64>,
            time_prev: Option<f64>,
            time_bounds: Option<(f64, f64)>,
            has_exposure: bool,
            speed_sum: f64,
            speed_max: Option<f64>,
            speed_count: usize,
            start_observed: bool,
            lap_time: Option<f64>,
        }
        let mut laps = std::collections::BTreeMap::<i64, LapAgg>::new();
        let mut previous_lap: Option<i64> = None;
        let mut pending_lap: Option<i64> = None;
        let mut previous_last: Option<f64> = None;
        let recording_mode = metadata
            .get("recording_mode")
            .and_then(Value::as_str)
            .unwrap_or("circuit");
        let is_time_trial = recording_mode == "time_trial";
        let is_roaming = recording_mode == "roaming";
        let invalid_laps = metadata.get("invalid_laps").and_then(Value::as_array);

        for p in &points {
            let lap = p.lap_number.unwrap_or(0);
            if let Some(previous) = previous_lap {
                if lap < previous {
                    break;
                }
                if lap == previous + 1 {
                    pending_lap = Some(previous);
                } else if lap > previous + 1 {
                    pending_lap = None;
                }
            }
            if let Some(pending) = pending_lap {
                if let Some(last) = p.last_lap {
                    if last > 0.0 && Some(last) != previous_last {
                        laps.entry(pending).or_default().lap_time = Some(last);
                        pending_lap = None;
                    }
                }
            }
            if p.last_lap.is_some() {
                previous_last = p.last_lap;
            }
            previous_lap = Some(lap);
            let entry = laps.entry(lap).or_default();
            entry.first_point_time.get_or_insert(p.time);
            if let Some(current) = p.current_lap {
                if (0.0..=5.0).contains(&current) {
                    entry.start_observed = true;
                }
            }
            // Stream lap stats and bounds in one pass to avoid full-session Vec<f64> allocations.
            let t_sec = p.timestamp_ms.map(|t| t / 1000.0).or(p.time);
            if let Some(t) = t_sec {
                entry.time_first.get_or_insert(t);
                entry.has_exposure |= entry.time_prev.is_some_and(|prev| t > prev);
                entry.time_prev = Some(t);
                entry.time_bounds = Some(match entry.time_bounds {
                    Some((min, max)) => (min.min(t), max.max(t)),
                    None => (t, t),
                });
            }
            if let Some(speed) = p.speed_meters_per_second {
                let kmh = speed * 3.6;
                entry.speed_sum += kmh;
                entry.speed_count += 1;
                entry.speed_max = Some(entry.speed_max.map_or(kmh, |m| m.max(kmh)));
            }
            if let Some(d) = p.lap_distance {
                dist_min = dist_min.min(d);
                dist_max = dist_max.max(d);
            }
        }
        let max_lap_number = laps.keys().copied().max().unwrap_or(1);

        let mut lap_rows = Vec::new();
        for (lap_number, entry) in &laps {
            let observed_span = entry.time_bounds.map(|(min, max)| max - min);
            let continuity_valid = !invalid_laps
                .is_some_and(|invalid| invalid.iter().any(|v| v.as_i64() == Some(*lap_number)));
            let (is_complete, lap_time, source) = if is_time_trial {
                if continuity_valid && *lap_number < max_lap_number {
                    let lap_start = entry.time_first;
                    let next_start = laps.get(&(lap_number + 1)).and_then(|n| n.time_first);
                    let duration = match (next_start, lap_start) {
                        (Some(n), Some(s)) if n > s => Some(((n - s) * 1000.0).round() / 1000.0),
                        _ => None,
                    };
                    (duration.is_some(), duration, "gate-crossing")
                } else {
                    // Final unfinished lap cut off by stop
                    (false, None, "gate-crossing")
                }
            } else if is_roaming {
                let reached = metadata.get("endReason").and_then(Value::as_str)
                    == Some("destination-reached");
                if reached && continuity_valid {
                    (true, observed_span, "gate-crossing")
                } else {
                    (false, None, "gate-crossing")
                }
            } else {
                let comp = entry.start_observed && entry.lap_time.is_some();
                let src = if entry.lap_time.is_some() {
                    "game-lastlap"
                } else {
                    "unavailable"
                };
                (comp, entry.lap_time, src)
            };

            if is_complete {
                complete += 1;
                if let Some(t) = lap_time {
                    best = best.min(t);
                }
            }
            let max_speed = entry.speed_max;
            let avg_speed = if entry.speed_count < 2 || !entry.has_exposure {
                None
            } else {
                Some(entry.speed_sum / entry.speed_count as f64)
            };
            lap_rows.push((
                *lap_number,
                lap_time,
                observed_span,
                max_speed,
                avg_speed,
                is_complete,
                source,
            ));
        }
        let total = if dist_min.is_finite() {
            dist_max - dist_min
        } else {
            0.0
        };

        // Post-stop trimming analysis (non-destructive)
        let mut raw_windows = Vec::new();
        let valid_lap_windows: Vec<Value> = if is_time_trial || is_roaming {
            let roaming_end = points.last().and_then(|p| p.time);
            lap_rows
                .iter()
                .filter(|(_, _, _, _, _, is_complete, _)| *is_complete)
                .filter_map(|(lap, _, _, _, _, _, _)| {
                    // Reuse O(log L) lap entry lookups instead of rescanning all telemetry points per lap.
                    let start = laps.get(lap).and_then(|e| e.first_point_time).flatten()?;
                    let end = if is_time_trial {
                        laps.get(&(lap + 1))
                            .and_then(|e| e.first_point_time)
                            .flatten()?
                    } else {
                        roaming_end?
                    };
                    raw_windows.push((start, end));
                    Some(serde_json::json!({"lap_number":lap,"start_time":start,"end_time":end}))
                })
                .collect()
        } else {
            Vec::new()
        };
        let trim_analysis = if points.is_empty() {
            serde_json::json!({
                "head_trim_seconds": 0.0,
                "head_trim_samples": 0,
                "tail_trim_seconds": 0.0,
                "tail_trim_samples": 0,
                "valid_start_time": 0.0,
                "valid_end_time": 0.0,
                "raw_sample_count": 0,
                "trimmed_sample_count": 0
            })
        } else {
            let first_time = points.first().and_then(|p| p.time).unwrap_or(0.0);
            let last_time = points.last().and_then(|p| p.time).unwrap_or(0.0);
            let mut first_active_idx = points
                .iter()
                .position(|p| {
                    let accel = p.accel_pct.or_else(|| p.accel_input.map(|x| x / 2.55));
                    p.speed_meters_per_second.unwrap_or(0.0) >= 1.0 || accel.unwrap_or(0.0) >= 5.0
                })
                .unwrap_or(0);
            let mut last_active_idx = points
                .iter()
                .rposition(|p| p.speed_meters_per_second.unwrap_or(0.0) >= 1.0)
                .unwrap_or(points.len().saturating_sub(1));

            if is_time_trial || is_roaming {
                // The first sample is the starting gate boundary, even at low speed.
                first_active_idx = 0;
                if complete > 0 {
                    let start = raw_windows.first().map_or(first_time, |w| w.0);
                    let end = raw_windows.last().map_or(last_time, |w| w.1);
                    first_active_idx = points
                        .iter()
                        .position(|p| p.time.is_some_and(|t| t >= start))
                        .unwrap_or(0);
                    last_active_idx = points
                        .iter()
                        .rposition(|p| p.time.is_some_and(|t| t <= end))
                        .unwrap_or(first_active_idx);
                } else {
                    last_active_idx = first_active_idx;
                }
            }

            let valid_start_time = points
                .get(first_active_idx)
                .and_then(|p| p.time)
                .unwrap_or(first_time);
            let valid_end_time = points
                .get(last_active_idx)
                .and_then(|p| p.time)
                .unwrap_or(last_time);
            let head_trim_samples = first_active_idx;
            let head_trim_seconds = (valid_start_time - first_time).max(0.0);
            let tail_trim_samples = if last_active_idx < points.len().saturating_sub(1) {
                points.len() - 1 - last_active_idx
            } else {
                0
            };
            let tail_trim_seconds = (last_time - valid_end_time).max(0.0);
            let trimmed_sample_count = if is_time_trial || is_roaming {
                // Binary-search disjoint monotonic windows in O(log L) instead of O(L) JSON scans per sample.
                let sorted_disjoint = raw_windows.iter().all(|&(s, e)| s <= e)
                    && raw_windows.windows(2).all(|w| w[0].1 <= w[1].0);
                points
                    .iter()
                    .filter(|p| {
                        p.time.is_some_and(|t| {
                            if sorted_disjoint {
                                let idx = raw_windows.partition_point(|w| w.0 <= t);
                                idx > 0 && t <= raw_windows[idx - 1].1
                            } else {
                                raw_windows.iter().any(|&(s, e)| t >= s && t <= e)
                            }
                        })
                    })
                    .count()
            } else if last_active_idx >= first_active_idx {
                last_active_idx - first_active_idx + 1
            } else {
                points.len()
            };
            let mut trim = serde_json::json!({
                "head_trim_seconds": (head_trim_seconds * 1000.0).round() / 1000.0,
                "head_trim_samples": head_trim_samples,
                "tail_trim_seconds": (tail_trim_seconds * 1000.0).round() / 1000.0,
                "tail_trim_samples": tail_trim_samples,
                "valid_start_time": (valid_start_time * 1000.0).round() / 1000.0,
                "valid_end_time": (valid_end_time * 1000.0).round() / 1000.0,
                "raw_sample_count": points.len(),
                "trimmed_sample_count": trimmed_sample_count
            });
            if is_time_trial || is_roaming {
                trim["valid_lap_windows"] = serde_json::json!(valid_lap_windows);
            }
            trim
        };

        let mut summary = metadata.as_object().cloned().unwrap_or_default();
        summary.insert("state".into(), Value::from("finalized"));
        summary.insert(
            "lapTimingVersion".into(),
            Value::from("road-observations/v1"),
        );
        summary.insert("completeLaps".into(), Value::from(complete));
        summary.insert("observedLaps".into(), Value::from(laps.len()));
        if metadata.get("endReason").and_then(Value::as_str) != Some("fixture") {
            summary.insert("trim_analysis".into(), trim_analysis);
            if is_time_trial || is_roaming {
                summary.insert("lap_time_source".into(), Value::from("gate-crossing"));
            }
        }
        let summary_json =
            serde_json::to_string(&Value::Object(summary)).map_err(|e| e.to_string())?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        let mut insert = tx
            .prepare("INSERT OR REPLACE INTO laps(session_id,lap_number,lap_time,start_distance,end_distance,max_speed_kmh,avg_speed_kmh,lap_time_source,complete,observed_span) VALUES(?,?,?,?,?,?,?,?,?,?)")
            .map_err(|e| e.to_string())?;
        for (lap_number, lap_time, observed_span, max_speed, avg_speed, is_complete, source) in
            lap_rows
        {
            insert
                .execute(params![
                    id,
                    lap_number,
                    lap_time,
                    None::<f64>,
                    None::<f64>,
                    max_speed,
                    avg_speed,
                    source,
                    if is_complete { 1 } else { 0 },
                    observed_span
                ])
                .map_err(|e| e.to_string())?;
        }
        drop(insert);
        tx.execute(
            "UPDATE sessions SET metadata_json=? WHERE session_id=?",
            params![summary_json, id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE sessions SET total_laps=?,best_lap_time=?,total_distance=? WHERE session_id=?",
            params![
                complete,
                if best.is_finite() { best } else { 0.0 },
                total,
                id
            ],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(
            serde_json::json!({"session_id":id,"total_laps":complete,"best_lap_time":if best.is_finite(){best}else{0.0},"total_distance":total}),
        )
    }
    pub fn list_all_sessions(&self) -> Result<Vec<Value>, String> {
        let c = self.conn()?;
        let mut st=c.prepare("SELECT session_id,car_ordinal,car_name,car_class,car_pi,start_time,total_laps,best_lap_time,total_distance FROM sessions ORDER BY start_time DESC").map_err(|e|e.to_string())?;
        let rows=st.query_map([],|r|Ok(serde_json::json!({"session_id":r.get::<_,String>(0)?,"car_ordinal":r.get::<_,i64>(1)?,"car_name":r.get::<_,String>(2)?,"car_class":r.get::<_,i64>(3)?,"car_pi":r.get::<_,i64>(4)?,"start_time":r.get::<_,f64>(5)?,"total_laps":r.get::<_,i64>(6)?,"best_lap_time":r.get::<_,f64>(7)?,"total_distance":r.get::<_,f64>(8)?}))).map_err(|e|e.to_string())?;
        rows.map(|x| x.map_err(|e| e.to_string())).collect()
    }
    pub fn list_analysis_sessions(&self) -> Result<Vec<Value>, String> {
        let conn = self.conn()?;
        let mut query = conn.prepare(
            "SELECT session_id, car_name, total_laps, best_lap_time, total_distance, start_time,
                    CASE WHEN json_valid(metadata_json)
                         THEN CAST(json_extract(metadata_json, '$.recording_mode') AS TEXT) END
             FROM sessions ORDER BY start_time DESC"
        ).map_err(|error| error.to_string())?;
        let rows = query
            .query_map([], |row| {
                let id: String = row.get(0)?;
                Ok(serde_json::json!({
                    "filename": id, "session_id": id, "car_name": row.get::<_, String>(1)?,
                    "total_laps": row.get::<_, i64>(2)?, "best_lap_time": row.get::<_, f64>(3)?,
                    "total_distance": row.get::<_, f64>(4)?, "mtime": row.get::<_, f64>(5)?,
                    "recording_mode": row.get::<_, Option<String>>(6)?, "size": 0
                }))
            })
            .map_err(|error| error.to_string())?;
        rows.map(|row| row.map_err(|error| error.to_string()))
            .collect()
    }
    pub fn list_sessions_page(&self, limit: i64, offset: i64) -> Result<Vec<Value>, String> {
        let c = self.conn()?;
        let mut st = c.prepare("SELECT session_id,car_ordinal,car_name,car_class,car_pi,start_time,total_laps,best_lap_time,total_distance FROM sessions ORDER BY start_time DESC LIMIT ? OFFSET ?").map_err(|e| e.to_string())?;
        let rows = st
            .query_map(params![limit.max(0), offset.max(0)], |r| {
                Ok(serde_json::json!({
                    "session_id": r.get::<_, String>(0)?, "car_ordinal": r.get::<_, i64>(1)?,
                    "car_name": r.get::<_, String>(2)?, "car_class": r.get::<_, i64>(3)?,
                    "car_pi": r.get::<_, i64>(4)?, "start_time": r.get::<_, f64>(5)?,
                    "total_laps": r.get::<_, i64>(6)?, "best_lap_time": r.get::<_, f64>(7)?,
                    "total_distance": r.get::<_, f64>(8)?
                }))
            })
            .map_err(|e| e.to_string())?;
        rows.map(|x| x.map_err(|e| e.to_string())).collect()
    }
    pub fn get_session(&self, id: &str) -> Result<Option<Value>, String> {
        let c = self.conn()?;
        c.query_row("SELECT session_id,car_ordinal,car_name,car_class,car_pi,start_time,total_laps,best_lap_time,total_distance FROM sessions WHERE session_id=?", params![id], |r| Ok(serde_json::json!({
            "session_id": r.get::<_, String>(0)?, "car_ordinal": r.get::<_, i64>(1)?,
            "car_name": r.get::<_, String>(2)?, "car_class": r.get::<_, i64>(3)?,
            "car_pi": r.get::<_, i64>(4)?, "start_time": r.get::<_, f64>(5)?,
            "total_laps": r.get::<_, i64>(6)?, "best_lap_time": r.get::<_, f64>(7)?,
            "total_distance": r.get::<_, f64>(8)?
        }))).optional().map_err(|e| e.to_string())
    }
    pub fn session_count_and_latest(&self) -> Result<(usize, Option<String>), String> {
        let c = self.conn()?;
        c.query_row("SELECT COUNT(*), (SELECT session_id FROM sessions ORDER BY start_time DESC LIMIT 1) FROM sessions", [], |r| Ok((r.get::<_, i64>(0)? as usize, r.get::<_, Option<String>>(1)?))).map_err(|e| e.to_string())
    }
    pub fn delete_session(&self, id: &str) -> Result<bool, String> {
        let mut c = self.conn()?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM telemetry_channels WHERE session_id=?",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM laps WHERE session_id=?", params![id])
            .map_err(|e| e.to_string())?;
        let deleted = tx
            .execute("DELETE FROM sessions WHERE session_id=?", params![id])
            .map_err(|e| e.to_string())?
            > 0;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(deleted)
    }
    pub fn list_routes(&self) -> Result<Vec<Value>, String> {
        let c = self.conn()?;
        let mut st = c
            .prepare(
                "SELECT route_id, name, mode, start_x, start_y, start_z, start_radius, \
                 end_x, end_y, end_z, end_radius, metadata_json, created_at, updated_at \
                 FROM custom_routes ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = st
            .query_map([], |r| {
                let meta_str: Option<String> = r.get(11)?;
                let metadata = meta_str
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or(Value::Null);
                Ok(serde_json::json!({
                    "route_id": r.get::<_, String>(0)?,
                    "name": r.get::<_, String>(1)?,
                    "mode": r.get::<_, String>(2)?,
                    "start_x": r.get::<_, f64>(3)?,
                    "start_y": r.get::<_, f64>(4)?,
                    "start_z": r.get::<_, f64>(5)?,
                    "start_radius": r.get::<_, f64>(6)?,
                    "end_x": r.get::<_, Option<f64>>(7)?,
                    "end_y": r.get::<_, Option<f64>>(8)?,
                    "end_z": r.get::<_, Option<f64>>(9)?,
                    "end_radius": r.get::<_, Option<f64>>(10)?,
                    "metadata": metadata,
                    "created_at": r.get::<_, f64>(12)?,
                    "updated_at": r.get::<_, f64>(13)?,
                }))
            })
            .map_err(|e| e.to_string())?;
        rows.map(|x| x.map_err(|e| e.to_string())).collect()
    }
    pub fn get_route(&self, route_id: &str) -> Result<Option<Value>, String> {
        let c = self.conn()?;
        let mut st = c
            .prepare(
                "SELECT route_id, name, mode, start_x, start_y, start_z, start_radius, \
                 end_x, end_y, end_z, end_radius, metadata_json, created_at, updated_at \
                 FROM custom_routes WHERE route_id=?",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = st
            .query_map(params![route_id], |r| {
                let meta_str: Option<String> = r.get(11)?;
                let metadata = meta_str
                    .and_then(|s| serde_json::from_str(&s).ok())
                    .unwrap_or(Value::Null);
                Ok(serde_json::json!({
                    "route_id": r.get::<_, String>(0)?,
                    "name": r.get::<_, String>(1)?,
                    "mode": r.get::<_, String>(2)?,
                    "start_x": r.get::<_, f64>(3)?,
                    "start_y": r.get::<_, f64>(4)?,
                    "start_z": r.get::<_, f64>(5)?,
                    "start_radius": r.get::<_, f64>(6)?,
                    "end_x": r.get::<_, Option<f64>>(7)?,
                    "end_y": r.get::<_, Option<f64>>(8)?,
                    "end_z": r.get::<_, Option<f64>>(9)?,
                    "end_radius": r.get::<_, Option<f64>>(10)?,
                    "metadata": metadata,
                    "created_at": r.get::<_, f64>(12)?,
                    "updated_at": r.get::<_, f64>(13)?,
                }))
            })
            .map_err(|e| e.to_string())?;
        match rows.next() {
            Some(Ok(v)) => Ok(Some(v)),
            Some(Err(e)) => Err(e.to_string()),
            None => Ok(None),
        }
    }
    pub fn validate_custom_route(route: &Value) -> Result<(), String> {
        validate_custom_route(route)
    }
    pub fn save_route(&self, route: &Value) -> Result<(), String> {
        self.save_routes_batch(std::slice::from_ref(route))
    }
    pub fn save_routes_batch(&self, routes: &[Value]) -> Result<(), String> {
        for r in routes {
            validate_custom_route(r)?;
        }
        let mut c = self.conn()?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        for route in routes {
            let route_id = route
                .get("route_id")
                .and_then(Value::as_str)
                .ok_or_else(|| "route_id is required".to_string())?;
            let name = route
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("Untitled Route");
            let mode = route
                .get("mode")
                .and_then(Value::as_str)
                .unwrap_or("circuit");
            let start_x = route
                .get("start_x")
                .and_then(Value::as_f64)
                .ok_or_else(|| "start_x is required".to_string())?;
            let start_y = route
                .get("start_y")
                .and_then(Value::as_f64)
                .ok_or_else(|| "start_y is required".to_string())?;
            let start_z = route
                .get("start_z")
                .and_then(Value::as_f64)
                .ok_or_else(|| "start_z is required".to_string())?;
            let start_radius = route
                .get("start_radius")
                .and_then(Value::as_f64)
                .unwrap_or(15.0);
            let end_x = route.get("end_x").and_then(Value::as_f64);
            let end_y = route.get("end_y").and_then(Value::as_f64);
            let end_z = route.get("end_z").and_then(Value::as_f64);
            let end_radius = route.get("end_radius").and_then(Value::as_f64).or_else(|| {
                if mode == "roaming" {
                    Some(15.0)
                } else {
                    None
                }
            });
            let metadata_json = route
                .get("metadata")
                .map(|m| serde_json::to_string(m).unwrap_or_default());
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs_f64())
                .unwrap_or(0.0);
            let created_at = route
                .get("created_at")
                .and_then(Value::as_f64)
                .unwrap_or(now);
            let updated_at = now;

            tx.execute(
                "INSERT INTO custom_routes (route_id, name, mode, start_x, start_y, start_z, start_radius, \
                 end_x, end_y, end_z, end_radius, metadata_json, created_at, updated_at) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
                 ON CONFLICT(route_id) DO UPDATE SET \
                 name=excluded.name, mode=excluded.mode, \
                 start_x=excluded.start_x, start_y=excluded.start_y, start_z=excluded.start_z, start_radius=excluded.start_radius, \
                 end_x=excluded.end_x, end_y=excluded.end_y, end_z=excluded.end_z, end_radius=excluded.end_radius, \
                 metadata_json=excluded.metadata_json, updated_at=excluded.updated_at",
                params![
                    route_id,
                    name,
                    mode,
                    start_x,
                    start_y,
                    start_z,
                    start_radius,
                    end_x,
                    end_y,
                    end_z,
                    end_radius,
                    metadata_json,
                    created_at,
                    updated_at,
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }
    pub fn delete_route(&self, route_id: &str) -> Result<bool, String> {
        let c = self.conn()?;
        let affected = c
            .execute(
                "DELETE FROM custom_routes WHERE route_id=?",
                params![route_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(affected > 0)
    }
}
#[derive(Clone, Copy, Default, serde::Deserialize)]
#[serde(default, rename_all = "PascalCase")]
struct FinalizePoint {
    lap_number: Option<i64>,
    last_lap: Option<f64>,
    current_lap: Option<f64>,
    #[serde(rename = "TimestampMS")]
    timestamp_ms: Option<f64>,
    #[serde(rename = "time")]
    time: Option<f64>,
    speed_meters_per_second: Option<f64>,
    #[serde(rename = "lap_distance")]
    lap_distance: Option<f64>,
    #[serde(rename = "accel_pct")]
    accel_pct: Option<f64>,
    accel_input: Option<f64>,
}
fn finalize_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<FinalizePoint> {
    let raw = str_col(r, 5)?;
    if let Some(s) = raw {
        if let Ok(p) = serde_json::from_str::<FinalizePoint>(s) {
            return Ok(p);
        }
        if let Ok(v) = serde_json::from_str::<Value>(s) {
            let f = |k| v.get(k).and_then(Value::as_f64);
            return Ok(FinalizePoint {
                lap_number: Some(i64v(&v, "LapNumber", 0)),
                last_lap: f("LastLap"),
                current_lap: f("CurrentLap"),
                timestamp_ms: f("TimestampMS"),
                time: f("time"),
                speed_meters_per_second: f("SpeedMetersPerSecond"),
                lap_distance: f("lap_distance"),
                accel_pct: f("accel_pct"),
                accel_input: f("AccelInput"),
            });
        }
    }
    let fin = |v: Option<f64>| v.filter(|x| x.is_finite());
    let accel_pct = fin(r.get(4)?);
    Ok(FinalizePoint {
        lap_number: Some(r.get(1)?),
        time: fin(Some(r.get(0)?)),
        lap_distance: fin(r.get(2)?),
        speed_meters_per_second: fin(r.get::<_, Option<f64>>(3)?.map(|x| x / 3.6)),
        accel_pct,
        accel_input: Some((((accel_pct.unwrap_or(0.0) / 100.0) * 255.0) as i64) as f64),
        ..Default::default()
    })
}
fn str_col<'a>(r: &'a rusqlite::Row<'_>, idx: usize) -> rusqlite::Result<Option<&'a str>> {
    r.get_ref(idx)?.as_str_or_null().map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(idx, rusqlite::types::Type::Text, Box::new(e))
    })
}
// IgnoredAny skips checks on values such as out-of-range floats and escaped
// Unicode. Use the regular JSON parser without building a Value tree.
struct ValidatedJson;

impl<'de> Deserialize<'de> for ValidatedJson {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(Self)
    }
}

impl<'de> Visitor<'de> for ValidatedJson {
    type Value = Self;

    fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("a JSON value")
    }

    fn visit_unit<E>(self) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_bool<E>(self, _: bool) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_i64<E>(self, _: i64) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_u64<E>(self, _: u64) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_f64<E>(self, _: f64) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_str<E>(self, _: &str) -> Result<Self, E> {
        Ok(self)
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Self, A::Error> {
        while seq.next_element::<Self>()?.is_some() {}
        Ok(self)
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self, A::Error> {
        while map.next_entry::<Self, Self>()?.is_some() {}
        Ok(self)
    }
}

fn read_filtered<'c>(
    c: &'c Connection,
    fb: &mut Option<rusqlite::Statement<'c>>,
    row: &rusqlite::Row<'_>,
    channels: Option<&std::collections::HashSet<String>>,
) -> rusqlite::Result<Value> {
    let raw = str_col(row, 1)?;
    if let (Some(s), Some(set)) = (raw, channels) {
        let mut de = serde_json::Deserializer::from_str(s);
        let res = FilteredPoint(set)
            .deserialize(&mut de)
            .and_then(|v| de.end().map(|()| v));
        if let Ok(v) = res {
            return Ok(v);
        }
    }
    let mut point = if let Some(v) = raw.and_then(|s| serde_json::from_str::<Value>(s).ok()) {
        v
    } else {
        let sql = format!("SELECT {TELEMETRY_ROW_COLUMNS} FROM telemetry_channels WHERE id=?");
        let st = match fb {
            Some(st) => st,
            None => fb.insert(c.prepare(&sql)?),
        };
        st.query_row(params![row.get::<_, i64>(0)?], row_value)?
    };
    if let Some(set) = channels {
        match point.as_object_mut() {
            Some(object) => object.retain(|key, _| set.contains(key)),
            None => point = Value::Null,
        }
    }
    Ok(point)
}

// [PERF] Deserialize only requested channels from raw_json while validating skipped fields with zero allocs.
struct FilteredPoint<'a>(&'a std::collections::HashSet<String>);
impl<'de> DeserializeSeed<'de> for FilteredPoint<'_> {
    type Value = Value;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<Value, D::Error> {
        d.deserialize_map(self)
    }
}
impl<'de> Visitor<'de> for FilteredPoint<'_> {
    type Value = Value;
    fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("a JSON object")
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Value, A::Error> {
        let mut out = Map::with_capacity(self.0.len().min(64));
        while let Some(key) = map.next_key::<&str>()? {
            if self.0.contains(key) {
                out.insert(key.to_owned(), map.next_value()?);
            } else {
                map.next_value::<ValidatedJson>()?;
            }
        }
        Ok(Value::Object(out))
    }
}

fn row_value(r: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    if let Some(s) = str_col(r, 41)? {
        if let Ok(v) = serde_json::from_str(s) {
            return Ok(v);
        }
    }
    let mut m = Map::new();
    m.insert("sourceSchema".into(), Value::from(LEGACY_POINT_SCHEMA));
    m.insert("time".into(), Value::from(r.get::<_, f64>(0)?));
    m.insert("LapNumber".into(), Value::from(r.get::<_, i64>(1)?));
    m.insert("lap_distance".into(), rf(r, 2)?);
    m.insert("SpeedMetersPerSecond".into(), rfo(r, 3, |x| x / 3.6)?);
    m.insert("CurrentEngineRpm".into(), rf(r, 4)?);
    m.insert("Gear".into(), ri(r, 5)?);
    m.insert("accel_pct".into(), rf(r, 6)?);
    m.insert("brake_pct".into(), rf(r, 7)?);
    m.insert("steer_pct".into(), rf(r, 8)?);
    let accel_pct = r.get::<_, Option<f64>>(6)?.unwrap_or(0.0);
    let brake_pct = r.get::<_, Option<f64>>(7)?.unwrap_or(0.0);
    let clutch_pct = r.get::<_, Option<f64>>(31)?.unwrap_or(0.0);
    let handbrake_pct = r.get::<_, Option<f64>>(32)?.unwrap_or(0.0);
    m.insert(
        "AccelInput".into(),
        Value::from(((accel_pct / 100.0) * 255.0) as i64),
    );
    m.insert(
        "BrakeInput".into(),
        Value::from(((brake_pct / 100.0) * 255.0) as i64),
    );
    m.insert(
        "ClutchInput".into(),
        Value::from(((clutch_pct / 100.0) * 255.0) as i64),
    );
    m.insert(
        "HandBrakeInput".into(),
        Value::from(((handbrake_pct / 100.0) * 255.0) as i64),
    );
    m.insert("clutch_pct".into(), Value::from(clutch_pct));
    m.insert("handbrake_pct".into(), Value::from(handbrake_pct));
    m.insert("AccelerationX".into(), rfo(r, 9, |x| x * 9.81)?);
    m.insert("AccelerationY".into(), rfo(r, 10, |x| x * 9.81)?);
    m.insert("AccelerationZ".into(), rfo(r, 11, |x| x * 9.81)?);
    for (k, idx) in [("PositionX", 12), ("PositionY", 13), ("PositionZ", 14)] {
        m.insert(k.into(), rf(r, idx)?);
    }
    for (k, start) in [
        ("SuspTravel", 15),
        ("TireSlipAngle", 19),
        ("TireSlipRatio", 23),
        ("TireTemp", 27),
        ("SuspensionTravelMeters", 33),
    ] {
        let a: Vec<Value> = (0..4)
            .map(|i| {
                let value = rf(r, start + i).unwrap_or(Value::Null);
                if k == "TireSlipAngle" {
                    value
                        .as_f64()
                        .map(|x| Value::from(x / 57.29578))
                        .unwrap_or(Value::Null)
                } else {
                    value
                }
            })
            .collect();
        m.insert(k.into(), Value::Array(a));
    }
    m.insert("PowerWatts".into(), rf(r, 37)?);
    m.insert("Power".into(), rf(r, 37)?);
    m.insert("TorqueNewtons".into(), rf(r, 38)?);
    m.insert("Torque".into(), rf(r, 38)?);
    m.insert("Boost".into(), rf(r, 39)?);
    m.insert(
        "Fuel".into(),
        rfo(r, 40, |x| x).map(|v| if v.is_null() { Value::from(1.0) } else { v })?,
    );
    Ok(Value::Object(m))
}
fn rf(r: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Value> {
    Ok(r.get::<_, Option<f64>>(index)?
        .map(Value::from)
        .unwrap_or(Value::Null))
}
fn ri(r: &rusqlite::Row<'_>, index: usize) -> rusqlite::Result<Value> {
    Ok(r.get::<_, Option<i64>>(index)?
        .map(Value::from)
        .unwrap_or(Value::Null))
}
fn rfo<F: FnOnce(f64) -> f64>(
    r: &rusqlite::Row<'_>,
    index: usize,
    f: F,
) -> rusqlite::Result<Value> {
    Ok(r.get::<_, Option<f64>>(index)?
        .map(f)
        .map(Value::from)
        .unwrap_or(Value::Null))
}
fn i64v(v: &Value, k: &str, d: i64) -> i64 {
    v.get(k)
        .and_then(Value::as_i64)
        .or_else(|| v.get(k).and_then(Value::as_f64).map(|x| x as i64))
        .unwrap_or(d)
}

pub fn validate_custom_route(route: &Value) -> Result<(), String> {
    if let Some(schema) = route.get("schema") {
        if schema.as_str() != Some("fh6-custom-route/v1") {
            return Err(format!("Unsupported schema: {schema}"));
        }
    }
    if let Some(rid_val) = route.get("route_id") {
        if let Some(rid) = rid_val.as_str() {
            if rid.trim().is_empty() {
                return Err("route_id cannot be empty".to_string());
            }
        } else if !rid_val.is_null() {
            return Err("route_id must be a string".to_string());
        }
    }
    let name = route.get("name").and_then(Value::as_str).unwrap_or("");
    if name.trim().is_empty() {
        return Err("Route name is required".to_string());
    }
    let mode = route.get("mode").and_then(Value::as_str).unwrap_or("");
    if !["circuit", "time_trial", "roaming"].contains(&mode) {
        return Err(format!("Invalid route mode: {mode}"));
    }
    let sx = route.get("start_x").and_then(Value::as_f64);
    let sy = route.get("start_y").and_then(Value::as_f64);
    let sz = route.get("start_z").and_then(Value::as_f64);
    if sx.is_none_or(|v| !v.is_finite())
        || sy.is_none_or(|v| !v.is_finite())
        || sz.is_none_or(|v| !v.is_finite())
    {
        return Err(
            "Start coordinates (start_x, start_y, start_z) are required and must be finite numbers"
                .to_string(),
        );
    }
    if let Some(sr_val) = route.get("start_radius") {
        if !sr_val.is_null() {
            let Some(sr) = sr_val.as_f64() else {
                return Err("start_radius must be a number".to_string());
            };
            if !sr.is_finite() || sr < 5.0 || sr > 50.0 {
                return Err("start_radius must be between 5.0 and 50.0".to_string());
            }
        }
    }
    if mode == "roaming" {
        let ex = route.get("end_x").and_then(Value::as_f64);
        let ey = route.get("end_y").and_then(Value::as_f64);
        let ez = route.get("end_z").and_then(Value::as_f64);
        if ex.is_none_or(|v| !v.is_finite())
            || ey.is_none_or(|v| !v.is_finite())
            || ez.is_none_or(|v| !v.is_finite())
        {
            return Err(
                "End coordinates (end_x, end_y, end_z) are required for roaming mode".to_string(),
            );
        }
        if let Some(er_val) = route.get("end_radius") {
            if !er_val.is_null() {
                let Some(er) = er_val.as_f64() else {
                    return Err("end_radius must be a number".to_string());
                };
                if !er.is_finite() || er < 5.0 || er > 50.0 {
                    return Err("end_radius must be between 5.0 and 50.0".to_string());
                }
            }
        }
    }
    Ok(())
}
