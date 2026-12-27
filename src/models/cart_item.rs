use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

/// One cart line. Uniqueness of `(cart_id, product_id)` is enforced by the
/// database, and quantity is constrained to 1..=99 by a CHECK constraint.
/// `product_id` has no foreign key: deleted products are pruned during
/// resolution rather than blocking the delete.
#[model]
pub struct CartItem {
    pub id: u64,
    pub cart_id: u64,
    pub product_id: u64,
    pub quantity: u32,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(CartItem)]
pub struct CartItemFactory;

impl CartItemFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<CartItem> {
        create!(CartItem {
            cart_id: fake.number(1_u64..=10),
            product_id: fake.number(1_u64..=10),
            quantity: fake.number(1_u32..=3),
        })
    }
}
