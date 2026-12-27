use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct Order {
    pub id: u64,
    /// The account that placed this order, when placed signed in. Guest
    /// orders are `None`; owners re-read their receipts from any session.
    #[default]
    pub user_id: Option<u64>,
    pub customer_name: String,
    pub customer_email: String,
    pub total_cents: i64,
    #[default]
    pub status: String,
    /// Checkout retry key. Unique; nullable for legacy rows and direct writes.
    /// A repeated submit with the same key maps back to its original order.
    pub idempotency_key: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
