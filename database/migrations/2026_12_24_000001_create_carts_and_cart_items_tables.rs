use laravel::db::{Transaction, col};

/// The cart is database-backed so concurrent requests cannot lose updates:
/// the session is saved per-response by middleware, which makes a
/// session-stored cart inherently last-write-wins. Each session owns one
/// `carts` row (the lock anchor); lines live in `cart_items` with a unique
/// `(cart_id, product_id)` key.
///
/// `product_id` carries no foreign key on purpose: deleting a product must
/// not block, and stale lines are pruned during cart resolution instead —
/// the same semantics the session cart had.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("carts", |table| {
            table.id();
            table.string("session_id").unique();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("cart_items", |table| {
            table.id();
            table.foreign_id("cart_id").constrained().cascade_on_delete();
            table.big_integer("product_id");
            table.integer("quantity");
            table.unique(["cart_id", "product_id"]);
            table.check("cart_items_quantity_range", col("quantity").between(1, 99));
            table.timestamps();

            table.index(["cart_id"]);
        })
        .await
}
