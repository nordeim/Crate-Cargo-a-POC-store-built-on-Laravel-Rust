use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

/// One persistent cart per session. The row acts as the lock anchor that
/// serialises every cart mutation for its session. `last_activity_at`
/// anchors the `cart:prune` cleanup job; `user_id` is claimed at sign-in as
/// the first step toward cross-device carts.
#[model]
pub struct Cart {
    pub id: u64,
    pub session_id: String,
    /// Null on rows created before the column existed; the prune job treats
    /// those by their age, and every mutation touches it going forward.
    #[default]
    pub last_activity_at: Option<Timestamp>,
    /// The account that owns this cart once its session signed in.
    #[default]
    pub user_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(Cart)]
pub struct CartFactory;

impl CartFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Cart> {
        create!(Cart {
            session_id: fake.unique().slug(),
        })
    }
}
