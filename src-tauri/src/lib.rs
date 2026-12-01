mod assistant_cli;
mod hardware;
mod pricing;
mod storage;
mod window;
#[cfg(test)]
mod storage_tests;

use assistant_cli::runtime;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(pricing::PricingService::new())
        .manage(runtime::CliRuntime::default())
        .setup(|app| window::create_main_window(app))
        .invoke_handler(tauri::generate_handler![
            pricing::pricing_search,
            pricing::pricing_product,
            pricing::pricing_history,
            pricing::pricing_events,
            storage::builds_list,
            storage::build_save,
            storage::build_delete,
            storage::settings_get,
            storage::settings_save,
            runtime::assistant_cli_status,
            runtime::assistant_cli_login,
            runtime::assistant_cli_start,
            runtime::assistant_cli_cancel,
            runtime::assistant_cli_tool_result,
            hardware::hardware_detect,
            window::window_chrome,
            window::app_restart,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
