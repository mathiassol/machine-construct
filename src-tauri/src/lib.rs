mod pricing;
mod storage;
#[cfg(test)]
mod storage_tests;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(pricing::PricingService::new())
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
