use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

/// One persistent cart per session. The row acts as the lock anchor that
/// serialises every cart mutation for its session.
#[model]
pub struct Cart {
    pub id: u64,
    pub session_id: String,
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
