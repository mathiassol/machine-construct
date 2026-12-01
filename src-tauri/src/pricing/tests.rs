use super::cache::TtlCache;
use super::prisjakt::*;
use std::time::{Duration, Instant};

fn fixture(name: &str) -> serde_json::Value {
    let path = format!("{}/tests/fixtures/{}", env!("CARGO_MANIFEST_DIR"), name);
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn parses_search_fixture() {
    let items = parse_search(&fixture("search_rtx5070.json")).unwrap();
    assert_eq!(items.len(), 5);
    assert_eq!(items[0].id, 14365078);
    assert_eq!(items[0].price, Some(10490.0));
    assert_eq!(items[0].category_id.as_deref(), Some("350"));
    assert!(items[0].shop_count >= 1);
    assert!(items[0].image.as_deref().unwrap().starts_with("https://"));
}

#[test]
fn parses_properties_fixture() {
    let detail = parse_product(&fixture("product_gpu.json")).unwrap();
    assert_eq!(detail.summary.id, 14365078);
    let length = detail.properties.iter().find(|p| p.name == "Lengde").expect("Lengde");
    assert_eq!(length.value, serde_json::json!(282.0));
    assert_eq!(length.unit.as_deref(), Some("mm"));
    assert!(!detail.offers.is_empty());
    assert!(detail.offers.windows(2).all(|w| w[0].price <= w[1].price), "offers sorted by price");
}

#[test]
fn parses_history_and_events() {
    let hist = parse_history(&fixture("history_gpu.json")).unwrap();
    assert!(hist.len() > 10);
    assert!(hist[0].date.starts_with("20"));
    let events = parse_events(&fixture("events.json")).unwrap();
    assert!(events.iter().any(|e| e.name == "Black Week"));
}

#[test]
fn filters_by_category() {
    let items = parse_search(&fixture("search_rtx5070.json")).unwrap();
    let none = filter_by_categories(items.clone(), &["2256".to_string()]);
    assert!(none.is_empty());
    let gpus = filter_by_categories(items, &["350".to_string()]);
    assert_eq!(gpus.len(), 5);
}

#[test]
fn graphql_errors_become_pricing_error() {
    let v = serde_json::json!({"errors":[{"message":"boom"}]});
    let err = parse_search(&v).unwrap_err();
    assert!(err.to_string().contains("boom"));
}

#[test]
fn cache_returns_hit_within_ttl() {
    let mut c: TtlCache<u32> = TtlCache::new(Duration::from_secs(60));
    let t0 = Instant::now();
    c.insert("k".into(), 7, t0);
    assert_eq!(c.get("k", t0 + Duration::from_secs(30)), Some(7));
    assert_eq!(c.get("k", t0 + Duration::from_secs(61)), None);
}

#[tokio::test]
#[ignore]
async fn live_search_works() {
    let client = PrisjaktClient::new();
    let items = client.search("ryzen 7 9800x3d", 5).await.unwrap();
    assert!(!items.is_empty());
}
