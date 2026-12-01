mod pricing;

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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
