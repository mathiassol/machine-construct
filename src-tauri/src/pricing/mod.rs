pub mod cache;
pub mod prisjakt;
pub mod types;
#[cfg(test)]
mod tests;

use cache::TtlCache;
use prisjakt::{filter_by_categories, PrisjaktClient};
use std::time::{Duration, Instant};
use tokio::sync::Mutex;
use types::*;

/// Cached facade over the price provider. Tauri manages one instance.
pub struct PricingService {
    client: PrisjaktClient,
    search: Mutex<TtlCache<Vec<ProductSummary>>>,
    product: Mutex<TtlCache<ProductDetail>>,
    history: Mutex<TtlCache<Vec<HistoryPoint>>>,
    events: Mutex<TtlCache<Vec<SaleEvent>>>,
}

impl PricingService {
    pub fn new() -> Self {
        Self {
            client: PrisjaktClient::new(),
            search: Mutex::new(TtlCache::new(Duration::from_secs(10 * 60))),
            product: Mutex::new(TtlCache::new(Duration::from_secs(30 * 60))),
            history: Mutex::new(TtlCache::new(Duration::from_secs(6 * 3600))),
            events: Mutex::new(TtlCache::new(Duration::from_secs(24 * 3600))),
        }
    }

    pub async fn search(
        &self,
        query: &str,
        category_ids: &[String],
        limit: u32,
    ) -> Result<Vec<ProductSummary>, PricingError> {
        let limit = limit.clamp(1, 40);
        // Category filtering is done client-side, so over-fetch when filtering.
        let fetch = if category_ids.is_empty() { limit } else { (limit * 3).min(60) };
        let key = format!("{}|{}", query.trim().to_lowercase(), fetch);
        let cached = self.search.lock().await.get(&key, Instant::now());
        let items = match cached {
            Some(v) => v,
            None => {
                let v = self.client.search(query, fetch).await?;
                self.search.lock().await.insert(key, v.clone(), Instant::now());
                v
            }
        };
        let mut out = filter_by_categories(items, category_ids);
        out.truncate(limit as usize);
        Ok(out)
    }

    pub async fn product(&self, id: i64) -> Result<ProductDetail, PricingError> {
        let key = id.to_string();
        if let Some(v) = self.product.lock().await.get(&key, Instant::now()) {
            return Ok(v);
        }
        let v = self.client.product(id).await?;
        self.product.lock().await.insert(key, v.clone(), Instant::now());
        Ok(v)
    }

    pub async fn history(&self, id: i64, range: &str) -> Result<Vec<HistoryPoint>, PricingError> {
        let key = format!("{id}|{range}");
        if let Some(v) = self.history.lock().await.get(&key, Instant::now()) {
            return Ok(v);
        }
        let v = self.client.history(id, range).await?;
        self.history.lock().await.insert(key, v.clone(), Instant::now());
        Ok(v)
    }

    pub async fn events(&self) -> Result<Vec<SaleEvent>, PricingError> {
        if let Some(v) = self.events.lock().await.get("all", Instant::now()) {
            return Ok(v);
        }
        let v = self.client.events().await?;
        self.events.lock().await.insert("all".into(), v.clone(), Instant::now());
        Ok(v)
    }
}

type CmdResult<T> = Result<T, String>;

#[tauri::command]
pub async fn pricing_search(
    state: tauri::State<'_, PricingService>,
    query: String,
    category_ids: Option<Vec<String>>,
    limit: Option<u32>,
) -> CmdResult<Vec<ProductSummary>> {
    state
        .search(&query, &category_ids.unwrap_or_default(), limit.unwrap_or(20))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pricing_product(state: tauri::State<'_, PricingService>, id: i64) -> CmdResult<ProductDetail> {
    state.product(id).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pricing_history(
    state: tauri::State<'_, PricingService>,
    id: i64,
    range: Option<String>,
) -> CmdResult<Vec<HistoryPoint>> {
    state
        .history(id, range.as_deref().unwrap_or("OneYear"))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pricing_events(state: tauri::State<'_, PricingService>) -> CmdResult<Vec<SaleEvent>> {
    state.events().await.map_err(|e| e.to_string())
}
