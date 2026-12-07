use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{
    atomic::{AtomicU16, Ordering},
    Mutex,
};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

type Result<T> = std::result::Result<T, String>;

pub struct AutoTune {
    slot: Mutex<Option<Run>>,
    root: PathBuf,
    runtime: Option<PathBuf>,
    port: AtomicU16,
}

struct Run {
    dir: PathBuf,
    child: Child,
    goal: String,
    season: String,
    request: StartRequest,
    from_agent: bool,
    started: Instant,
    started_at: SystemTime,
    finished_ms: Option<u64>,
    timing_written: bool,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Snapshot {
    status: String,
    step: u8,
    elapsed_ms: u64,
    observed: BTreeMap<String, Value>,
    recommended: BTreeMap<String, Value>,
    logs: Vec<Log>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Log {
    elapsed_ms: u64,
    message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    #[serde(flatten)]
    state: Snapshot,
    pub run_id: String,
    image_revision: Option<String>,
    pub active: bool,
    source: &'static str,
    goal: String,
    season: String,
}

// Security: reject symlinks/junctions, non-regular files, oversized reads, and CLI flag args.
fn safe_path(d: &Path, name: &str) -> Result<PathBuf> {
    match (fs::symlink_metadata(d), name.is_empty()) {
        (Ok(m), true) if !m.file_type().is_symlink() && m.is_dir() => return Ok(d.into()),
        (Err(e), true) if e.kind() == ErrorKind::NotFound => return Ok(d.into()),
        (Ok(m), false) if !m.file_type().is_symlink() && m.is_dir() => {}
        _ => return Err("Unsafe path.".into()),
    }
    let p = crate::storage::safe_path(d, name).map_err(|_| "Unsafe path.")?;
    match fs::symlink_metadata(d.join(name)) {
        Ok(m) if m.file_type().is_symlink() || !m.is_file() => Err("Unsafe path.".into()),
        Err(e) if e.kind() != ErrorKind::NotFound => Err("Unsafe path.".into()),
        _ => Ok(p),
    }
}
pub fn read_bounded(d: &Path, name: &str, m: u64) -> Result<Option<Vec<u8>>> {
    let mut b = Vec::new();
    match fs::File::open(safe_path(d, name)?).and_then(|f| f.take(m + 1).read_to_end(&mut b)) {
        Ok(n) if (n as u64) <= m => Ok(Some(b)),
        Ok(_) => Err("Too large.".into()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Read failed.".into()),
    }
}
fn bad(v: &Option<String>, m: usize, d: bool) -> bool {
    let Some(s) = v else { return false };
    let t = s.trim();
    t.is_empty() || s.len() > m || s.chars().any(char::is_control) || d && t.starts_with('-')
}

fn request_stop(run: &mut Run) -> Result<()> {
    if run.child.try_wait().map_err(|e| e.to_string())?.is_none() {
        fs::write(safe_path(&run.dir, "STOP")?, []).map_err(|_| "Auto-tune stop failed.")?;
    }
    Ok(())
}

fn set_enabled(base: &Path, value: bool, run: Option<&mut Run>) -> Result<()> {
    safe_path(base, "")?;
    if value {
        fs::create_dir_all(base).map_err(|_| "Options update failed.")?;
        fs::write(safe_path(base, "developer-options")?, []).map_err(|_| "Update failed.".into())
    } else {
        if let Some(run) = run {
            request_stop(run)?;
        }
        if !base.exists() {
            return Ok(());
        }
        match fs::remove_file(safe_path(base, "developer-options")?) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("Options update failed.".into()),
        }
    }
}

fn quiet(command: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command.stdin(Stdio::null())
}

fn create_run_dir(base: &Path) -> Result<PathBuf> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_micros();
    create_run_dir_at(base, stamp)
}

fn create_run_dir_at(base: &Path, stamp: u128) -> Result<PathBuf> {
    // Windows clock resolution can give concurrent runs the same timestamp.
    // Claim each directory atomically and never reuse another run's files.
    for attempt in 0..128 {
        let dir = base.join(format!("run-{stamp}-{}-{attempt}", std::process::id()));
        match fs::create_dir(&dir) {
            Ok(()) => return Ok(dir),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Unable to allocate a unique auto-tuning run directory".into())
}

fn validate_goal(goal: &str, season: &str) -> Result<()> {
    if goal == "Drift" {
        return Err("Drift requires manual gear, RPM and wheel-speed targets.".into());
    }
    if !matches!(goal, "Road" | "Rally" | "Drag")
        || !matches!(season, "Spring" | "Summer" | "Autumn" | "Winter")
    {
        return Err("Unknown goal or season.".into());
    }
    Ok(())
}

fn revision(dir: &Path) -> Option<String> {
    let meta = fs::metadata(safe_path(dir, "latest.png").ok()?).ok()?;
    Some(format!(
        "{}-{}",
        meta.modified()
            .ok()?
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_nanos(),
        meta.len()
    ))
}

/// Usage disclosure is an agent instruction, not a separate feature gate.
pub const EXPERIMENTAL_NOTICE: &str = "Before starting, tell the user that automated tuning is experimental and may be less efficient than the agent's native computer-use capability, if available. Developer options only control tab visibility; MCP does not require them. This tool changes in-game tuning and drives the selected car. Keep FH6 in the foreground in its festival garage; use status and screenshot tools to monitor, and stop to cancel.";

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartRequest {
    pub goal: String,
    pub season: String,
    pub expected_car_name: Option<String>,
    pub request_id: Option<String>,
}

impl AutoTune {
    pub fn new(root: &Path) -> Self {
        Self {
            slot: Mutex::new(None),
            root: root.join("auto-tune"),
            runtime: std::env::var_os("FH6_AUTO_TUNE_RUNTIME").map(PathBuf::from),
            port: AtomicU16::new(0),
        }
    }
    pub fn set_port(&self, port: u16) {
        self.port.store(port, Ordering::Relaxed);
    }
    pub fn enabled(&self) -> bool {
        cfg!(windows) && safe_path(&self.root, "developer-options").is_ok_and(|p| p.is_file())
    }
    pub fn set_enabled(&self, value: bool) -> Result<()> {
        if !cfg!(windows) {
            return Err("Game control requires Windows.".into());
        }
        let mut slot = self.slot.lock().map_err(|e| e.to_string())?;
        set_enabled(
            &self.root,
            value,
            slot.as_mut().filter(|run| !run.from_agent),
        )
    }
    pub fn available(&self) -> bool {
        cfg!(windows)
            && self.runtime.as_ref().is_some_and(|p| {
                p.join("python/python.exe").is_file() && p.join("auto_tune/worker.py").is_file()
            })
    }
    pub fn start(&self, request: StartRequest, agent: bool) -> Result<String> {
        validate_goal(&request.goal, &request.season)?;
        if bad(&request.expected_car_name, 160, true) || bad(&request.request_id, 80, false) {
            return Err("Invalid expectedCarName or requestId.".into());
        }
        if agent {
            if request.expected_car_name.is_none() || request.request_id.is_none() {
                return Err("MCP start requires expectedCarName and a unique requestId.".into());
            }
        } else if !self.enabled() {
            return Err("Enable developer options to start from the desktop tab.".into());
        }
        let mut slot = self.slot.lock().map_err(|e| e.to_string())?;
        if let Some(run) = slot.as_mut() {
            if request.request_id.is_some() && request.request_id == run.request.request_id {
                if request != run.request {
                    return Err("Request ID already used with different arguments.".into());
                }
                return Ok(run.dir.file_name().unwrap().to_string_lossy().into_owned());
            }
            if run.child.try_wait().map_err(|e| e.to_string())?.is_none() {
                return Err("A tuning run is already active. Poll or stop it first.".into());
            }
        }
        if !self.available() {
            return Err("Open the packaged Windows HorizonTuner desktop to provide the embedded controller runtime.".into());
        }
        let port = self.port.load(Ordering::Relaxed);
        if port == 0 {
            return Err("Backend HTTP listener is not ready.".into());
        }
        let bundle = self.runtime.as_ref().unwrap();
        let started = Instant::now();
        let started_at = SystemTime::now();
        safe_path(&self.root, "")?;
        fs::create_dir_all(&self.root).map_err(|_| "Auto-tune start failed.")?;
        let dir = create_run_dir(&self.root)?;
        let start_ms = started_at
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_millis() as u64;
        fs::write(dir.join("desktop-start.json"), serde_json::json!({"startedAtUnixMs":start_ms,"goal":request.goal,"season":request.season,"source":if agent {"mcp"}else{"desktop"},"requestId":request.request_id}).to_string()).map_err(|e| e.to_string())?;
        let mut command = Command::new(bundle.join("python/python.exe"));
        command
            .args(["-I", "-B", "-X", "utf8"])
            .arg(bundle.join("auto_tune/worker.py"))
            .args(["--ocr-engine", "onnx", "--ocr-runtime"])
            .arg(bundle.join("auto_tune/native"))
            .arg("--output")
            .arg(&dir)
            .arg("--port")
            .arg(port.to_string())
            .arg("--goal")
            .arg(&request.goal)
            .arg("--season")
            .arg(&request.season)
            .arg("--parent-pid")
            .arg(std::process::id().to_string())
            .current_dir(bundle.join("auto_tune"))
            .stdout(Stdio::null())
            .stderr(fs::File::create(dir.join("worker.stderr")).map_err(|e| e.to_string())?);
        if let Some(name) = &request.expected_car_name {
            command.arg(format!("--expected-car-name={}", name.trim()));
        }
        let child = quiet(&mut command).spawn().map_err(|e| e.to_string())?;
        #[cfg(windows)]
        unsafe {
            let _ = windows::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow(child.id());
        }
        let run_id = dir.file_name().unwrap().to_string_lossy().into_owned();
        *slot = Some(Run {
            dir,
            child,
            goal: request.goal.clone(),
            season: request.season.clone(),
            request,
            from_agent: agent,
            started,
            started_at,
            finished_ms: None,
            timing_written: false,
        });
        Ok(run_id)
    }
    pub fn stop(&self, run_id: Option<&str>) -> Result<()> {
        let mut slot = self.slot.lock().map_err(|e| e.to_string())?;
        if let Some(run) = slot.as_mut() {
            if run_id.is_some_and(|id| run.dir.file_name().and_then(|s| s.to_str()) != Some(id)) {
                return Err("Tuning run changed.".into());
            }
            request_stop(run)?;
        }
        Ok(())
    }
    pub fn image(&self, run_id: &str) -> Result<Vec<u8>> {
        let slot = self.slot.lock().map_err(|e| e.to_string())?;
        let run = slot.as_ref().ok_or("No tuning run.")?;
        if run.dir.file_name().and_then(|s| s.to_str()) != Some(run_id) {
            return Err("Tuning run changed.".into());
        }
        read_bounded(&run.dir, "latest.png", 16 << 20)?.ok_or_else(|| "No screenshot.".into())
    }
    pub fn status(&self) -> Result<Value> {
        Ok(
            serde_json::json!({"available":self.available(),"developerOptions":self.enabled(),"experimental":true,"instructions":EXPERIMENTAL_NOTICE,"run":self.poll()?}),
        )
    }
    pub fn poll(&self) -> Result<Option<View>> {
        let mut slot = self.slot.lock().map_err(|e| e.to_string())?;
        let Some(run) = slot.as_mut() else {
            return Ok(None);
        };
        let exit = run.child.try_wait().map_err(|e| e.to_string())?;
        let elapsed = run.started.elapsed().as_millis() as u64;
        let end = if exit.is_some() {
            *run.finished_ms.get_or_insert(elapsed)
        } else {
            elapsed
        };
        let mut view: Snapshot = match read_bounded(&run.dir, "state.json", 2 << 20)? {
            Some(bytes) => serde_json::from_slice(&bytes).map_err(|_| "Invalid state.")?,
            None => Snapshot::default(),
        };
        let terminal = matches!(view.status.as_str(), "failed" | "stopped" | "completed");
        if let Some(exit) = exit {
            if !terminal || (view.status == "completed" && !exit.success()) {
                let raw = read_bounded(&run.dir, "worker.stderr", 65_536).unwrap_or(None);
                let text = String::from_utf8_lossy(raw.as_deref().unwrap_or_default());
                let reason = text
                    .lines()
                    .rev()
                    .find(|s| !s.trim().is_empty())
                    .unwrap_or("Controller exited before completing the run.");
                view.status = "failed".into();
                view.logs.push(Log {
                    elapsed_ms: end,
                    message: format!("{reason} ({exit})"),
                });
            }
        } else if !terminal {
            view.status = if safe_path(&run.dir, "STOP").is_ok_and(|p| p.is_file()) {
                "stopping"
            } else {
                "running"
            }
            .into();
        }
        // Terminal state is atomically written by the worker. Its timestamp includes
        // desktop startup overhead even if the tab was closed halfway through.
        view.elapsed_ms = if terminal {
            safe_path(&run.dir, "state.json")
                .ok()
                .and_then(|path| fs::symlink_metadata(path).ok())
                .filter(|meta| meta.is_file())
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(run.started_at).ok())
                .map(|duration| duration.as_millis() as u64)
                .unwrap_or(end)
        } else {
            end
        };
        if exit.is_some() && !run.timing_written {
            let timing = serde_json::json!({ "elapsedMs": view.elapsed_ms, "status": view.status });
            let dst = safe_path(&run.dir, "desktop-timing.json")?;
            fs::write(dst, timing.to_string()).map_err(|_| "Timing write failed.")?;
            run.timing_written = true;
        }
        Ok(Some(View {
            state: view,
            active: exit.is_none(),
            source: if run.from_agent { "mcp" } else { "desktop" },
            goal: run.goal.clone(),
            season: run.season.clone(),
            run_id: run.dir.file_name().unwrap().to_string_lossy().into_owned(),
            image_revision: revision(&run.dir),
        }))
    }
}
impl Drop for AutoTune {
    fn drop(&mut self) {
        let _ = self.stop(None);
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn same_timestamp_runs_do_not_share_or_overwrite_files() {
        use super::*;
        let root = create_run_dir(&std::env::temp_dir()).unwrap();
        let first = create_run_dir_at(&root, 42).unwrap();
        fs::write(first.join("state.json"), "original").unwrap();
        let second = create_run_dir_at(&root, 42).unwrap();
        assert_ne!(first, second);
        assert!(!second.join("state.json").exists());
        assert_eq!(
            fs::read_to_string(first.join("state.json")).unwrap(),
            "original"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn agent_run_shares_exclusion_and_cancellation_without_a_developer_gate() {
        use super::*;
        let root = create_run_dir(&std::env::temp_dir()).unwrap();
        let service = AutoTune::new(&root);
        fs::create_dir_all(&service.root).unwrap();
        let dir = create_run_dir(&service.root).unwrap();
        let id = dir.file_name().unwrap().to_string_lossy().into_owned();
        let request = StartRequest {
            goal: "Road".into(),
            season: "Winter".into(),
            expected_car_name: Some("1964 Aston Martin DB5".into()),
            request_id: Some("agent-request".into()),
        };
        let child = quiet(Command::new("cmd.exe").args(["/D", "/Q", "/C", "set /p ignored="]))
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        *service.slot.lock().unwrap() = Some(Run {
            dir: dir.clone(),
            child,
            goal: request.goal.clone(),
            season: request.season.clone(),
            request: request.clone(),
            from_agent: true,
            started: Instant::now(),
            started_at: SystemTime::now(),
            finished_ms: None,
            timing_written: false,
        });
        assert_eq!(service.start(request.clone(), true).unwrap(), id);
        let mut different = request.clone();
        different.request_id = Some("second-request".into());
        assert!(service
            .start(different, true)
            .unwrap_err()
            .contains("already active"));
        let mut conflicting = request;
        conflicting.season = "Summer".into();
        assert!(service
            .start(conflicting, true)
            .unwrap_err()
            .contains("different arguments"));
        service.set_enabled(true).unwrap();
        service.set_enabled(false).unwrap();
        assert!(!service.enabled());
        assert!(!dir.join("STOP").exists());
        assert!(service.stop(Some("stale-run")).is_err());
        service.stop(Some(&id)).unwrap();
        assert!(dir.join("STOP").is_file());
        let mut run = service.slot.lock().unwrap().take().unwrap();
        drop(run.child.stdin.take());
        run.child.wait().unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_goals_with_missing_manual_inputs_before_spawning_a_worker() {
        for goal in ["Road", "Rally", "Drag"] {
            assert!(super::validate_goal(goal, "Winter").is_ok());
        }
        assert!(super::validate_goal("Drift", "Winter").is_err());
        assert!(super::validate_goal("Road", "Wnter").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn disabling_options_stops_the_active_child_and_removes_the_gate() {
        use super::*;
        let dir = create_run_dir(&std::env::temp_dir()).unwrap();
        set_enabled(&dir, true, None).unwrap();
        assert!(dir.join("developer-options").is_file());
        let child = quiet(Command::new("cmd.exe").args(["/D", "/Q", "/C", "set /p ignored="]))
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut run = Run {
            dir: dir.clone(),
            child,
            goal: "Road".into(),
            season: "Winter".into(),
            request: StartRequest::default(),
            from_agent: false,
            started: Instant::now(),
            started_at: SystemTime::now(),
            finished_ms: None,
            timing_written: false,
        };
        assert!(run.child.try_wait().unwrap().is_none());
        set_enabled(&dir, false, Some(&mut run)).unwrap();
        drop(run.child.stdin.take());
        run.child.wait().unwrap();
        assert!(!dir.join("developer-options").is_file());
        assert!(dir.join("STOP").is_file());
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn polling_allows_atomic_replacement_while_the_previous_file_is_open() {
        use super::*;
        use std::io::Read;
        let dir = create_run_dir(&std::env::temp_dir()).unwrap();
        let path = dir.join("state.json");
        fs::write(&path, "running").unwrap();
        // This is also the default share mode used by fs::read in auto_tune_poll.
        let mut previous = fs::File::open(&path).unwrap();
        fs::write(dir.join("state.tmp"), "completed").unwrap();
        fs::rename(dir.join("state.tmp"), &path).unwrap();
        assert_eq!(fs::read_to_string(path).unwrap(), "completed");
        let mut text = String::new();
        previous.read_to_string(&mut text).unwrap();
        assert_eq!(text, "running");
        drop(previous);
        fs::remove_dir_all(dir).unwrap();
    }
}
