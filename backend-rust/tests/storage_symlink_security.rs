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
    let req = |m: &str, p: &str, b: &Value| svc.handle(m, p, b).unwrap();
    let get = req("GET", "/api/tunings", &Value::Null).unwrap();
    assert_eq!(get, json!({"tunings":[]}));
    let post = req("POST", "/api/tunings/1/pwn", &json!({"x":1}));
    assert_eq!(post.unwrap_err().status, 400);
    assert!(!out.join("1-pwn.json").exists());
    assert_eq!(fs::read(out.join("secret.json")).unwrap(), secret);

    fs::write(
        out.join("leak-lang.json"),
        br#"{"__language_name__":"Leak","secret":"1"}"#,
    )
    .unwrap();
    fs::remove_dir_all(root.join("lang")).unwrap();
    link_dir(&out, &root.join("lang"));
    let langs = req("GET", "/api/languages", &Value::Null).unwrap();
    assert!(!langs
        .as_array()
        .unwrap()
        .iter()
        .any(|l| l["code"] == "leak-lang"));
    assert_eq!(
        req("GET", "/api/languages/leak-lang", &Value::Null).unwrap(),
        json!({"error": "Language not found"})
    );

    fs::create_dir_all(out.join("ext_hud")).unwrap();
    fs::write(out.join("ext_hud/index.html"), b"<html></html>").unwrap();
    fs::create_dir_all(root.join("hud_overlay/ok_hud")).unwrap();
    fs::write(root.join("hud_overlay/ok_hud/index.html"), b"<html></html>").unwrap();
    link_dir(
        &out.join("ext_hud"),
        &root.join("hud_overlay").join("linked_hud"),
    );
    #[cfg(unix)]
    {
        fs::create_dir_all(root.join("hud_overlay/link_index")).unwrap();
        std::os::unix::fs::symlink(
            out.join("ext_hud/index.html"),
            root.join("hud_overlay/link_index/index.html"),
        )
        .unwrap();
    }
    let user_styles: Vec<_> = req("GET", "/api/hud/styles", &Value::Null).unwrap()["styles"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|s| s["source"] == "user")
        .filter_map(|s| s["id"].as_str().map(str::to_owned))
        .collect();
    assert_eq!(user_styles, vec!["ok_hud"]);
}
