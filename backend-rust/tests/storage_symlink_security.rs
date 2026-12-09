use fh6_backend::{
    config_service::{json_files, ConfigService},
    storage,
};
use serde_json::{json, Value};
use std::{fs, path::Path};

fn link_dir(target: &Path, link: &Path) {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, link).unwrap();
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .args([link, target])
        .status()
        .unwrap()
        .success());
}

#[test]
fn safe_path_and_json_files_block_base_junctions_symlinks_and_non_dir_segments() {
    let tmp = tempfile::tempdir().unwrap();
    let (out, root) = (tmp.path().join("out"), tmp.path().join("root"));
    let secret = br#"{"secret":1}"#;
    fs::create_dir_all(&out).unwrap();
    fs::create_dir_all(root.join("sub")).unwrap();
    fs::write(out.join("secret.json"), secret).unwrap();
    fs::write(root.join("file.json"), br#"{"ok":true}"#).unwrap();
    let bad = |b: &Path, r: &str| assert_eq!(storage::safe_path(b, r).unwrap_err().status, 400);

    let linked_base = tmp.path().join("linked_base");
    link_dir(&out, &linked_base);
    bad(&linked_base, "secret.json");
    assert!(json_files(&linked_base).is_empty());
    bad(&root, "file.json/sub.json");

    #[cfg(unix)]
    {
        use std::os::unix::fs::symlink;
        symlink(root.join("sub"), root.join("inner_link")).unwrap();
        symlink(out.join("missing.json"), root.join("dangling.json")).unwrap();
        symlink(out.join("secret.json"), root.join("leak.json")).unwrap();
        for r in ["inner_link/a.json", "dangling.json", "leak.json"] {
            bad(&root, r);
        }
    }
    assert_eq!(json_files(&root), vec![root.join("file.json")]);

    let svc = ConfigService::new(&root).unwrap();
    fs::remove_dir(root.join("tunings")).unwrap();
    link_dir(&out, &root.join("tunings"));
    let req = |m, p, b| svc.handle(m, p, b).unwrap();
    let get = req("GET", "/api/tunings", &Value::Null).unwrap();
    assert_eq!(get, json!({"tunings":[]}));
    let post = req("POST", "/api/tunings/1/pwn", &json!({"x":1}));
    assert_eq!(post.unwrap_err().status, 400);
    assert!(!out.join("1-pwn.json").exists());
    assert_eq!(fs::read(out.join("secret.json")).unwrap(), secret);
}
