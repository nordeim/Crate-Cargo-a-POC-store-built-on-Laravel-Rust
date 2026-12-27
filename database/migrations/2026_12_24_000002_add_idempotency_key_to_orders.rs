use laravel::db::Transaction;

/// Checkout retry key. The confirmation page generates one per checkout
/// attempt; `orders.idempotency_key` is unique, so a repeated submit with
/// the same key can only ever map to the order it originally created.
/// Nullable: orders placed without a key (legacy rows, direct writes) are
/// allowed, and PostgreSQL unique indexes permit many NULLs.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("orders", |table| {
            table.string("idempotency_key").nullable().unique();
        })
        .await
}
