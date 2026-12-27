use laravel::db::Transaction;

/// Orders may belong to an account. Nullable on purpose: guest checkout
/// keeps working, and existing (guest-placed) rows stay NULL. An owner can
/// re-read their receipt from any session; a guest receipt stays scoped to
/// the session that placed it.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("orders", |table| {
            table
                .foreign_id("user_id")
                .nullable()
                .constrained()
                .null_on_delete();
        })
        .await
}
