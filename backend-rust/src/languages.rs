use crate::{assets, storage};
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::SystemTime,
};

const MAX_LANGUAGE_FILE_BYTES: u64 = 2 * 1024 * 1024;

fn regular_meta(path: &Path, expect_dir: bool) -> Option<fs::Metadata> {
    // Reject symlinks/junctions and oversized language files (CWE-59, CWE-400).
    let meta = fs::symlink_metadata(path).ok()?;
    let valid = !meta.file_type().is_symlink()
        && if expect_dir {
            meta.is_dir()
        } else {
            meta.is_file() && meta.len() <= MAX_LANGUAGE_FILE_BYTES
        };
    valid.then_some(meta)
}

static EMBEDDED_LANGUAGES: OnceLock<BTreeMap<String, Value>> = OnceLock::new();

fn embedded_languages() -> &'static BTreeMap<String, Value> {
    EMBEDDED_LANGUAGES.get_or_init(assets::languages)
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct FileVersion {
    modified: Option<SystemTime>,
    len: u64,
}

struct CachedOverride {
    path: PathBuf,
    version: FileVersion,
    value: Option<Value>,
}

pub(crate) struct Languages {
    root: PathBuf,
    overrides: Mutex<HashMap<String, CachedOverride>>,
}

impl Languages {
    pub(crate) fn new(root: PathBuf) -> Self {
        Self {
            root,
            overrides: Mutex::new(HashMap::new()),
        }
    }

    pub(crate) fn list(&self) -> Value {
        let mut languages = Map::new();
        languages.insert("en-us".to_owned(), json!("English (US)"));
        let mut local_codes = HashSet::new();
        let mut cache = self
            .overrides
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        let lang_dir = self.root.join("lang");
        if let Some(entries) =
            regular_meta(&lang_dir, true).and_then(|_| fs::read_dir(&lang_dir).ok())
        {
            let mut paths: Vec<_> = entries.flatten().map(|entry| entry.path()).collect();
            paths.sort();
            for path in paths {
                if path.extension().is_none_or(|ext| ext != "json") {
                    continue;
                }
                let Some(code) = path
                    .file_stem()
                    .map(|stem| stem.to_string_lossy().to_lowercase())
                else {
                    continue;
                };
                if code == "iso639" || code == "en-us" {
                    continue;
                }
                let Some(metadata) = regular_meta(&path, false) else {
                    continue;
                };
                local_codes.insert(code.clone());
                let version = FileVersion {
                    modified: metadata.modified().ok(),
                    len: metadata.len(),
                };
                if let Some(value) = self.cached_override(&mut cache, &code, &path, version) {
                    if let Some(object) = value.as_object() {
                        languages.insert(
                            code.clone(),
                            object
                                .get("__language_name__")
                                .cloned()
                                .unwrap_or_else(|| json!(code)),
                        );
                    }
                }
            }
        }
        cache.retain(|code, _| local_codes.contains(code));
        drop(cache);

        for (code, value) in embedded_languages() {
            languages.entry(code.clone()).or_insert_with(|| {
                value
                    .get("__language_name__")
                    .cloned()
                    .unwrap_or_else(|| json!(code))
            });
        }

        json!(languages
            .into_iter()
            .map(|(code, name)| json!({"code": code, "name": name}))
            .collect::<Vec<_>>())
    }

    pub(crate) fn get(&self, code: &str) -> Value {
        let code = code.to_ascii_lowercase();
        let lang_dir = self.root.join("lang");
        let target_path = regular_meta(&lang_dir, true)
            .and_then(|_| storage::safe_path(&lang_dir, &format!("{code}.json")).ok());
        let mut cache = self
            .overrides
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        match target_path.as_deref().and_then(|p| regular_meta(p, false)) {
            Some(metadata) => {
                let version = FileVersion {
                    modified: metadata.modified().ok(),
                    len: metadata.len(),
                };
                let value =
                    self.cached_override(&mut cache, &code, target_path.as_ref().unwrap(), version);
                value
                    .or_else(|| embedded_languages().get(&code).cloned())
                    .unwrap_or_else(|| json!({"error": "Language not found"}))
            }
            _ => {
                cache.remove(&code);
                embedded_languages()
                    .get(&code)
                    .cloned()
                    .unwrap_or_else(|| json!({"error": "Language not found"}))
            }
        }
    }

    fn cached_override(
        &self,
        cache: &mut HashMap<String, CachedOverride>,
        code: &str,
        path: &std::path::Path,
        version: FileVersion,
    ) -> Option<Value> {
        if let Some(entry) = cache
            .get(code)
            .filter(|entry| entry.path == path && entry.version == version)
        {
            return entry.value.clone();
        }
        let value = read_json(path).ok();
        cache.insert(
            code.to_owned(),
            CachedOverride {
                path: path.to_owned(),
                version,
                value: value.clone(),
            },
        );
        value
    }
}

fn read_json(path: &Path) -> Result<Value, ()> {
    regular_meta(path, false).ok_or(())?;
    let file = fs::File::open(path).map_err(|_| ())?;
    if file.metadata().map_err(|_| ())?.len() > MAX_LANGUAGE_FILE_BYTES {
        return Err(());
    }
    let mut bytes = Vec::new();
    file.take(MAX_LANGUAGE_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| ())?;
    if bytes.len() as u64 > MAX_LANGUAGE_FILE_BYTES {
        return Err(());
    }
    serde_json::from_slice(&bytes).map_err(|_| ())
}

#[cfg(test)]
mod tests {
    use super::{Languages, MAX_LANGUAGE_FILE_BYTES};
    use serde_json::{json, Value};
    use std::{fs, path::Path};
    use tempfile::tempdir;

    fn write_language(path: &Path, value: serde_json::Value) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, serde_json::to_vec(&value).unwrap()).unwrap();
    }

    #[test]
    fn overrides_update_and_delete_fall_back_to_embedded_translation() {
        let temp = tempdir().unwrap();
        let languages = Languages::new(temp.path().to_owned());
        let embedded = languages.get("zh-tw");
        let path = temp.path().join("lang/zh-tw.json");

        write_language(&path, json!({"__language_name__":"Local","value":"first"}));
        assert_eq!(languages.get("zh-tw")["value"], "first");

        write_language(
            &path,
            json!({"__language_name__":"Updated local name","value":"updated override"}),
        );
        assert_eq!(languages.get("zh-tw")["value"], "updated override");

        fs::remove_file(path).unwrap();
        assert_eq!(languages.get("zh-tw"), embedded);
    }

    #[test]
    fn list_keeps_english_first_and_reflects_added_and_removed_overrides() {
        let temp = tempdir().unwrap();
        let languages = Languages::new(temp.path().to_owned());
        assert_eq!(languages.list()[0]["code"], "en-us");

        let path = temp.path().join("lang/zz-test.json");
        write_language(&path, json!({"__language_name__":"Test language"}));
        write_language(
            &temp.path().join("lang/aa-test.json"),
            json!({"__language_name__":"Earlier alphabetically"}),
        );
        let list = languages.list();
        assert_eq!(list[0]["code"], "en-us");
        let codes: Vec<_> = list
            .as_array()
            .unwrap()
            .iter()
            .map(|entry| entry["code"].as_str().unwrap())
            .collect();
        assert_eq!(codes, ["en-us", "aa-test", "zz-test", "ja-jp", "zh-tw"]);
        assert!(list
            .as_array()
            .unwrap()
            .iter()
            .any(|entry| { entry["code"] == "zz-test" && entry["name"] == "Test language" }));

        write_language(&path, json!({"__language_name__":"Updated test language"}));
        let updated = languages.list();
        assert!(updated.as_array().unwrap().iter().any(|entry| {
            entry["code"] == "zz-test" && entry["name"] == "Updated test language"
        }));

        fs::remove_file(path).unwrap();
        assert!(!languages
            .list()
            .as_array()
            .unwrap()
            .iter()
            .any(|entry| entry["code"] == "zz-test"));
    }

    #[test]
    fn lookup_is_case_insensitive_and_unknown_codes_are_not_cached_as_missing() {
        let temp = tempdir().unwrap();
        let languages = Languages::new(temp.path().to_owned());
        assert_eq!(languages.get("ZH-TW"), languages.get("zh-tw"));
        assert_eq!(
            languages.get("zz-test"),
            json!({"error":"Language not found"})
        );

        let path = temp.path().join("lang/zz-test.json");
        write_language(&path, json!({"value":"appeared later"}));
        assert_eq!(languages.get("zz-test")["value"], "appeared later");
    }

    #[test]
    fn lookup_rejects_windows_reserved_names_and_path_traversal() {
        let temp = tempdir().unwrap();
        let lang_dir = temp.path().join("lang");
        fs::create_dir_all(&lang_dir).unwrap();
        let languages = Languages::new(temp.path().to_owned());

        for reserved in [
            "con", "aux", "prn", "nul", "com1", "lpt1", "clock$", "conin$", "conout$",
        ] {
            assert_eq!(
                languages.get(reserved),
                json!({"error":"Language not found"}),
                "reserved name {reserved} must not access device"
            );
        }
        for traversal in ["../escape", "sub/dir", "not/allowed"] {
            assert_eq!(
                languages.get(traversal),
                json!({"error":"Language not found"}),
                "traversal {traversal} must be rejected"
            );
        }
    }

    #[test]
    fn rejects_symlinks_and_oversized_language_files() {
        let (outside, temp) = (tempdir().unwrap(), tempdir().unwrap());
        let leak = outside.path().join("leak.json");
        write_language(&leak, json!({"__language_name__":"Leak","secret":"1"}));
        let has =
            |l: &Languages, c: &str| l.list().as_array().unwrap().iter().any(|e| e["code"] == c);
        let not_found = json!({"error":"Language not found"});
        #[cfg(unix)]
        {
            let linked = tempdir().unwrap();
            std::os::unix::fs::symlink(outside.path(), linked.path().join("lang")).unwrap();
            let linked_langs = Languages::new(linked.path().to_owned());
            assert_eq!(linked_langs.get("leak"), not_found);
            assert!(!has(&linked_langs, "leak"));
            fs::create_dir_all(temp.path().join("lang")).unwrap();
            std::os::unix::fs::symlink(&leak, temp.path().join("lang/leak.json")).unwrap();
            std::os::unix::fs::symlink(&leak, temp.path().join("lang/zh-tw.json")).unwrap();
        }
        fs::create_dir_all(temp.path().join("lang")).unwrap();
        fs::File::create(temp.path().join("lang/huge.json"))
            .unwrap()
            .set_len(MAX_LANGUAGE_FILE_BYTES + 1)
            .unwrap();
        let langs = Languages::new(temp.path().to_owned());
        assert_eq!(langs.get("leak"), not_found);
        assert_eq!(langs.get("huge"), not_found);
        assert_eq!(langs.get("zh-tw")["secret"], Value::Null);
        assert!(!has(&langs, "leak") && !has(&langs, "huge"));
    }
}
