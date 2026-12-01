use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProductSummary {
    pub id: i64,
    pub name: String,
    pub category_id: Option<String>,
    pub category_path: Vec<String>,
    pub price: Option<f64>,
    pub shop_count: u32,
    pub image: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Property {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub unit: Option<String>,
    pub value: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub shop: String,
    pub price: f64,
    pub price_excl_shipping: Option<f64>,
    pub stock: String,
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProductDetail {
    pub summary: ProductSummary,
    pub properties: Vec<Property>,
    pub offers: Vec<Offer>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub date: String,
    pub price: f64,
    pub shop: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SaleEvent {
    pub name: String,
    pub start: String,
    pub end: String,
}

#[derive(Debug, thiserror::Error)]
pub enum PricingError {
    #[error("price service error: {0}")]
    Remote(String),
    #[error("network error: {0}")]
    Network(String),
    #[error("unexpected response: {0}")]
    Shape(String),
    #[error("product not found")]
    NotFound,
}
