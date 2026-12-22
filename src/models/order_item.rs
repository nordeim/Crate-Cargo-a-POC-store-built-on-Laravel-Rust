use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct OrderItem {
    pub id: u64,
    pub order_id: u64,
    pub product_id: Option<u64>,
    pub product_name: String,
    pub unit_price_cents: i64,
    pub quantity: u32,
    pub line_total_cents: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
