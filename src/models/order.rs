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
    /// Checkout retry key, scoped to the placing cart on write
    /// (`"{cart_id}:{client key}"`). Unique; nullable for legacy rows and
    /// direct writes. Never serialized: it is a server-side retry token,
    /// not a capability to hand to the client (audit F-01).
    #[serde(skip)]
    pub idempotency_key: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
