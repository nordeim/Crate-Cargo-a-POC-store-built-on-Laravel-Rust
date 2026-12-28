use laravel::db::Transaction;

/// Cart lifecycle and order-history query support:
///
/// - `carts.last_activity_at` — touched by every cart mutation, the anchor
///   for the `cart:prune` cleanup job so abandoned carts do not accumulate
///   forever.
/// - `carts.user_id` — set when the session's owner signs in, the first step
///   toward cross-device carts (merge-on-login is deliberately out of POC
///   scope).
/// - `orders (user_id, id DESC)` — the exact shape the history query reads
///   (`WHERE user_id = ? ORDER BY id DESC`); without it, every history view
///   is a sequential scan as accounts accumulate orders.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("carts", |table| {
            table.timestamp("last_activity_at").nullable();
            table.big_integer("user_id").nullable();
            table.index(["last_activity_at"]);
            table.index(["user_id"]);
        })
        .await?;

    tx.schema()
        .alter("orders", |table| {
            table.index(["user_id", "id"]);
        })
        .await?;

    // Backfill: a cart that existed before the column is as old as it was
    // created, so the prune job can see it — NULL would make it immortal.
    tx.query("UPDATE carts SET last_activity_at = created_at WHERE last_activity_at IS NULL")
        .statement()
        .await?;

    Ok(())
}
