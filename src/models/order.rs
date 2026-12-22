use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct Order {
    pub id: u64,
    pub customer_name: String,
    pub customer_email: String,
    pub total_cents: i64,
    #[default]
    pub status: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
