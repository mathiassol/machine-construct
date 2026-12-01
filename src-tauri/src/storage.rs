//! Local JSON document storage: one file per build plus a settings file.
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

pub struct Store {
    root: PathBuf,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn write_atomic(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

impl Store {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    fn builds_dir(&self) -> PathBuf {
        self.root.join("builds")
    }

    pub fn list_builds(&self) -> Result<Vec<Value>, String> {
        let dir = self.builds_dir();
        if !dir.exists() {
            return Ok(vec![]);
        }
        let mut out = vec![];
        for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
            let path = entry.map_err(|e| e.to_string())?.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            match fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
                Some(v) if v.get("id").and_then(|i| i.as_str()).is_some() => out.push(v),
                _ => eprintln!("skipping unreadable build file {}", path.display()),
            }
        }
        Ok(out)
    }

    pub fn save_build(&self, build: &Value) -> Result<(), String> {
        let id = build
            .get("id")
            .and_then(|i| i.as_str())
            .filter(|i| valid_id(i))
            .ok_or("build needs a valid id")?;
        write_atomic(&self.builds_dir().join(format!("{id}.json")), build)
    }

    pub fn delete_build(&self, id: &str) -> Result<(), String> {
        if !valid_id(id) {
            return Err("invalid id".into());
        }
        let path = self.builds_dir().join(format!("{id}.json"));
        if path.exists() {
            fs::remove_file(path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn get_settings(&self) -> Result<Value, String> {
        let path = self.root.join("settings.json");
        Ok(fs::read_to_string(path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_else(|| serde_json::json!({})))
    }

    pub fn save_settings(&self, settings: &Value) -> Result<(), String> {
        write_atomic(&self.root.join("settings.json"), settings)
    }
}

fn store(app: &tauri::AppHandle) -> Result<Store, String> {
    Ok(Store::new(app.path().app_data_dir().map_err(|e| e.to_string())?))
}

#[tauri::command]
pub fn builds_list(app: tauri::AppHandle) -> Result<Vec<Value>, String> {
    store(&app)?.list_builds()
}

#[tauri::command]
pub fn build_save(app: tauri::AppHandle, build: Value) -> Result<(), String> {
    store(&app)?.save_build(&build)
}

#[tauri::command]
pub fn build_delete(app: tauri::AppHandle, id: String) -> Result<(), String> {
    store(&app)?.delete_build(&id)
}

#[tauri::command]
pub fn settings_get(app: tauri::AppHandle) -> Result<Value, String> {
    store(&app)?.get_settings()
}

#[tauri::command]
pub fn settings_save(app: tauri::AppHandle, settings: Value) -> Result<(), String> {
    store(&app)?.save_settings(&settings)
}
