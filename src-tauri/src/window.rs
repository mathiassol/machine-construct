//! Main window creation: custom title bar unless the user asked for the system one.
//! The choice is read once at startup, so changing it needs a restart.
use serde_json::{json, Value};
use tauri::{App, AppHandle, Manager, WebviewWindowBuilder};

/// The system title bar is opt-in via settings.json `nativeTitlebar: true`.
pub fn native_from_settings(settings: &Value) -> bool {
    settings.get("nativeTitlebar").and_then(|v| v.as_bool()).unwrap_or(false)
}

/// What the running window actually uses (may differ from the saved setting until restart).
pub struct Chrome {
    pub custom: bool,
}

pub fn create_main_window(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let settings = app
        .path()
        .app_data_dir()
        .ok()
        .and_then(|d| std::fs::read_to_string(d.join("settings.json")).ok())
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .unwrap_or(json!({}));
    let native = native_from_settings(&settings);

    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .ok_or("main window config missing")?;
    let builder = WebviewWindowBuilder::from_config(app.handle(), &config)?;

    #[cfg(target_os = "macos")]
    let builder = if native {
        builder
    } else {
        // Keep the native traffic lights, drawn over our own title bar.
        builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
    };
    #[cfg(not(target_os = "macos"))]
    let builder = builder.decorations(native).shadow(true);

    builder.build()?;
    app.manage(Chrome { custom: !native });
    Ok(())
}

#[tauri::command]
pub fn window_chrome(state: tauri::State<'_, Chrome>) -> Value {
    let platform = if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(windows) {
        "windows"
    } else {
        "linux"
    };
    json!({ "custom": state.custom, "platform": platform })
}

#[tauri::command]
pub fn app_restart(app: AppHandle) {
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn custom_title_bar_is_the_default() {
        assert!(!native_from_settings(&json!({})));
        assert!(!native_from_settings(&json!({ "nativeTitlebar": false })));
        assert!(native_from_settings(&json!({ "nativeTitlebar": true })));
        assert!(!native_from_settings(&json!({ "nativeTitlebar": "yes" })));
    }
}
