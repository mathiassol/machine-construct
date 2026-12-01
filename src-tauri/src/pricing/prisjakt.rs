//! Price provider backed by the Norwegian price comparison site's GraphQL endpoint.
//! Everything provider-specific lives in this file so it can be swapped out.
use super::types::*;
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Semaphore;

const ENDPOINT: &str = "https://www.prisjakt.no/_internal/graphql?release=2025-01-01&version=1&main=search";
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

const SEARCH_QUERY: &str = "query($query:String!,$limit:Int){ newSearch(query:$query){ results { products(offset:0, limit:$limit){ nodes { ... on Product { id name category{ path{ id name } } priceSummary{ regular count } media{ first(width:_280) } } } } } } }";
const PRODUCT_QUERY: &str = "query($id:Int!){ product(id:$id){ id name category{ path{ id name } } priceSummary{ regular count } media{ first(width:_280) } properties{ nodes{ id type name unit ... on PropertyNumber{number} ... on PropertyString{value} ... on PropertyList{values} ... on PropertyBoolean{boolean} ... on PropertyInterval{from to} } } prices{ nodes{ externalUri price{ inclShipping exclShipping } stock{ status } store{ name } } } } }";
const HISTORY_QUERY: &str = "query($id:Int!,$timeRange:TimeRange!){ product(id:$id){ historyV2(timeRange:$timeRange){ historyItems{ date price shopName } } } }";
const EVENTS_QUERY: &str = "{ importantDates{ startDate endDate name } }";

pub const TIME_RANGES: [&str; 5] = ["ThreeMonths", "SixMonths", "OneYear", "TwoYear", "All"];

fn data(v: &Value) -> Result<&Value, PricingError> {
    if let Some(errs) = v.get("errors").and_then(|e| e.as_array()) {
        if !errs.is_empty() && v.get("data").map_or(true, |d| d.is_null()) {
            let msg = errs
                .iter()
                .filter_map(|e| e.get("message").and_then(|m| m.as_str()))
                .collect::<Vec<_>>()
                .join("; ");
            return Err(PricingError::Remote(msg));
        }
    }
    v.get("data")
        .filter(|d| !d.is_null())
        .ok_or_else(|| PricingError::Shape("missing data".into()))
}

fn summary_from(node: &Value) -> Option<ProductSummary> {
    let id = node.get("id")?.as_i64()?;
    let name = node.get("name")?.as_str()?.to_string();
    let path: Vec<(String, String)> = node
        .pointer("/category/path")
        .and_then(|p| p.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|c| Some((c.get("id")?.as_str()?.to_string(), c.get("name")?.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default();
    Some(ProductSummary {
        id,
        name,
        category_id: path.last().map(|(id, _)| id.clone()),
        category_path: path.into_iter().map(|(_, n)| n).collect(),
        price: node.pointer("/priceSummary/regular").and_then(|p| p.as_f64()),
        shop_count: node.pointer("/priceSummary/count").and_then(|c| c.as_u64()).unwrap_or(0) as u32,
        image: node.pointer("/media/first").and_then(|m| m.as_str()).map(String::from),
    })
}

pub fn parse_search(v: &Value) -> Result<Vec<ProductSummary>, PricingError> {
    let nodes = data(v)?
        .pointer("/newSearch/results/products/nodes")
        .and_then(|n| n.as_array())
        .ok_or_else(|| PricingError::Shape("search nodes".into()))?;
    Ok(nodes.iter().filter_map(summary_from).collect())
}

fn property_from(node: &Value) -> Option<Property> {
    let value = if let Some(n) = node.get("number").filter(|n| !n.is_null()) {
        serde_json::json!(n.as_f64()?)
    } else if let Some(s) = node.get("value").filter(|s| s.is_string()) {
        s.clone()
    } else if let Some(l) = node.get("values").and_then(|l| l.as_array()).filter(|l| !l.is_empty()) {
        Value::Array(l.clone())
    } else if let Some(b) = node.get("boolean").filter(|b| b.is_boolean()) {
        b.clone()
    } else if node.get("from").map_or(false, |f| !f.is_null()) {
        serde_json::json!({ "from": node.get("from"), "to": node.get("to") })
    } else {
        return None;
    };
    Some(Property {
        id: node.get("id")?.as_str()?.to_string(),
        name: node.get("name")?.as_str()?.to_string(),
        kind: node.get("type").and_then(|t| t.as_str()).unwrap_or("unknown").to_string(),
        unit: node.get("unit").and_then(|u| u.as_str()).map(String::from),
        value,
    })
}

pub fn parse_product(v: &Value) -> Result<ProductDetail, PricingError> {
    let product = data(v)?
        .get("product")
        .filter(|p| !p.is_null())
        .ok_or(PricingError::NotFound)?;
    let summary = summary_from(product).ok_or_else(|| PricingError::Shape("product summary".into()))?;
    let properties = product
        .pointer("/properties/nodes")
        .and_then(|n| n.as_array())
        .map(|arr| arr.iter().filter_map(property_from).collect())
        .unwrap_or_default();
    let mut offers: Vec<Offer> = product
        .pointer("/prices/nodes")
        .and_then(|n| n.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|o| {
                    Some(Offer {
                        shop: o.pointer("/store/name")?.as_str()?.to_string(),
                        price: o.pointer("/price/inclShipping")?.as_f64()?,
                        price_excl_shipping: o.pointer("/price/exclShipping").and_then(|p| p.as_f64()),
                        stock: o
                            .pointer("/stock/status")
                            .and_then(|s| s.as_str())
                            .unwrap_or("unknown")
                            .to_string(),
                        url: o.get("externalUri").and_then(|u| u.as_str()).map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    offers.sort_by(|a, b| a.price.partial_cmp(&b.price).unwrap_or(std::cmp::Ordering::Equal));
    Ok(ProductDetail { summary, properties, offers })
}

pub fn parse_history(v: &Value) -> Result<Vec<HistoryPoint>, PricingError> {
    let product = data(v)?
        .get("product")
        .filter(|p| !p.is_null())
        .ok_or(PricingError::NotFound)?;
    let items = product
        .pointer("/historyV2/historyItems")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();
    Ok(items
        .iter()
        .filter_map(|i| {
            Some(HistoryPoint {
                date: i.get("date")?.as_str()?.to_string(),
                price: i.get("price")?.as_f64()?,
                shop: i.get("shopName").and_then(|s| s.as_str()).map(String::from),
            })
        })
        .collect())
}

pub fn parse_events(v: &Value) -> Result<Vec<SaleEvent>, PricingError> {
    let arr = data(v)?
        .get("importantDates")
        .and_then(|d| d.as_array())
        .ok_or_else(|| PricingError::Shape("importantDates".into()))?;
    Ok(arr
        .iter()
        .filter_map(|e| {
            Some(SaleEvent {
                name: e.get("name")?.as_str()?.to_string(),
                start: e.get("startDate")?.as_str()?.to_string(),
                end: e.get("endDate")?.as_str()?.to_string(),
            })
        })
        .collect())
}

pub fn filter_by_categories(items: Vec<ProductSummary>, ids: &[String]) -> Vec<ProductSummary> {
    if ids.is_empty() {
        return items;
    }
    items
        .into_iter()
        .filter(|i| i.category_id.as_ref().map_or(false, |c| ids.contains(c)))
        .collect()
}

#[derive(Clone)]
pub struct PrisjaktClient {
    http: reqwest::Client,
    permits: Arc<Semaphore>,
}

impl PrisjaktClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .user_agent(UA)
            .timeout(Duration::from_secs(15))
            .build()
            .expect("http client");
        Self { http, permits: Arc::new(Semaphore::new(4)) }
    }

    async fn post(&self, query: &str, variables: Value) -> Result<Value, PricingError> {
        let _permit = self
            .permits
            .acquire()
            .await
            .map_err(|e| PricingError::Network(e.to_string()))?;
        let res = self
            .http
            .post(ENDPOINT)
            .header("content-type", "application/json")
            .header("accept-language", "nb-NO,nb;q=0.9")
            .json(&serde_json::json!({ "query": query, "variables": variables }))
            .send()
            .await
            .map_err(|e| PricingError::Network(e.to_string()))?;
        let status = res.status();
        if !status.is_success() {
            return Err(PricingError::Remote(format!("HTTP {}", status.as_u16())));
        }
        res.json::<Value>().await.map_err(|e| PricingError::Shape(e.to_string()))
    }

    pub async fn search(&self, query: &str, limit: u32) -> Result<Vec<ProductSummary>, PricingError> {
        let v = self
            .post(SEARCH_QUERY, serde_json::json!({ "query": query, "limit": limit.min(100) }))
            .await?;
        parse_search(&v)
    }

    pub async fn product(&self, id: i64) -> Result<ProductDetail, PricingError> {
        let v = self.post(PRODUCT_QUERY, serde_json::json!({ "id": id })).await?;
        parse_product(&v)
    }

    pub async fn history(&self, id: i64, range: &str) -> Result<Vec<HistoryPoint>, PricingError> {
        let range = if TIME_RANGES.contains(&range) { range } else { "OneYear" };
        let v = self
            .post(HISTORY_QUERY, serde_json::json!({ "id": id, "timeRange": range }))
            .await?;
        parse_history(&v)
    }

    pub async fn events(&self) -> Result<Vec<SaleEvent>, PricingError> {
        let v = self.post(EVENTS_QUERY, serde_json::json!({})).await?;
        parse_events(&v)
    }
}
