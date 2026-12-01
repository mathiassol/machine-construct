use super::storage::Store;
use serde_json::json;

#[test]
fn save_then_list_roundtrip() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::new(dir.path().to_path_buf());
    store.save_build(&json!({"id": "b1", "name": "Gaming"})).unwrap();
    store.save_build(&json!({"id": "b2", "name": "NAS"})).unwrap();
    let mut names: Vec<String> = store
        .list_builds()
        .unwrap()
        .iter()
        .map(|b| b["name"].as_str().unwrap().to_string())
        .collect();
    names.sort();
    assert_eq!(names, vec!["Gaming", "NAS"]);
    store.delete_build("b1").unwrap();
    assert_eq!(store.list_builds().unwrap().len(), 1);
}

#[test]
fn list_skips_corrupt() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::new(dir.path().to_path_buf());
    store.save_build(&json!({"id": "ok", "name": "fine"})).unwrap();
    std::fs::write(dir.path().join("builds").join("bad.json"), "{ not json").unwrap();
    let builds = store.list_builds().unwrap();
    assert_eq!(builds.len(), 1);
    assert_eq!(builds[0]["id"], "ok");
}

#[test]
fn rejects_bad_id() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::new(dir.path().to_path_buf());
    assert!(store.save_build(&json!({"id": "../escape"})).is_err());
    assert!(store.save_build(&json!({"name": "no id"})).is_err());
    assert!(store.delete_build("a/b").is_err());
}

#[test]
fn settings_default_to_empty_object() {
    let dir = tempfile::tempdir().unwrap();
    let store = Store::new(dir.path().to_path_buf());
    assert_eq!(store.get_settings().unwrap(), json!({}));
    store.save_settings(&json!({"theme": "dark"})).unwrap();
    assert_eq!(store.get_settings().unwrap()["theme"], "dark");
}
