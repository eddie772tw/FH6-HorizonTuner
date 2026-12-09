use fh6_backend::auto_tune::{read_bounded, AutoTune, StartRequest};
use std::fs;
fn req(car: &str, id: &str) -> StartRequest {
    StartRequest {
        goal: "Road".into(),
        season: "Winter".into(),
        expected_car_name: Some(car.into()),
        request_id: Some(id.into()),
    }
}
#[test]
fn rejects_cli_flag_injection_control_chars_and_oversized_inputs() {
    let root = tempfile::tempdir().unwrap();
    let s = AutoTune::new(root.path());
    let (long_car, long_id) = ("a".repeat(161), "r".repeat(81));
    for car in ["--output=x", " -h", "DB5\n--x", "DB5\0", " ", &long_car] {
        assert!(s.start(req(car, "1"), true).is_err() && s.start(req(car, "1"), false).is_err());
    }
    for id in ["r\nid", "r\0", " ", &long_id] {
        assert!(s.start(req("DB5", id), true).is_err() && s.start(req("DB5", id), false).is_err());
    }
    assert!(!root.path().join("auto-tune").exists());
}
#[test]
fn read_bounded_and_junction_containment_block_escapes_and_oom() {
    let base = tempfile::tempdir().unwrap();
    let (out, root) = (base.path().join("out"), base.path().join("root"));
    let run = root.join("run");
    fs::create_dir_all(&out).unwrap();
    fs::create_dir_all(run.join("sub")).unwrap();
    fs::write(out.join("developer-options"), b"keep").unwrap();
    fs::write(out.join("state.json"), b"{}").unwrap();
    fs::write(run.join("ok.bin"), [b'x'; 16]).unwrap();
    fs::write(run.join("big.bin"), [b'x'; 17]).unwrap();
    assert_eq!(read_bounded(&run, "none.json", 16).unwrap(), None);
    assert_eq!(read_bounded(&run, "ok.bin", 16).unwrap().unwrap().len(), 16);
    for name in ["big.bin", "../out/state.json", "sub", "CON"] {
        let err = read_bounded(&run, name, 16).unwrap_err();
        assert!(!err.contains(&*base.path().to_string_lossy()));
    }
    let link = root.join("auto-tune");
    #[cfg(windows)]
    {
        let mut cmd = std::process::Command::new("cmd");
        cmd.args(["/C", "mklink", "/J"]).args([&link, &out]);
        assert!(cmd.status().unwrap().success());
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(&out, &link).unwrap();
    let svc = AutoTune::new(&root);
    assert!(read_bounded(&link, "state.json", 64).is_err());
    assert!(!svc.enabled());
    #[cfg(windows)]
    {
        assert!(svc.set_enabled(true).is_err() && svc.set_enabled(false).is_err());
        assert_eq!(fs::read(out.join("developer-options")).unwrap(), b"keep");
    }
}
