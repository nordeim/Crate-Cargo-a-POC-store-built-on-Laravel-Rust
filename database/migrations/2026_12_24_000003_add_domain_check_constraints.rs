use laravel::db::{Transaction, col};

/// Database-level domain invariants. The typed models already prevent these
/// values through application paths; the CHECK constraints extend the
/// guarantee to raw SQL, imports, and any future writer.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("products", |table| {
            table.check("products_price_non_negative", col("price_cents").ge(0));
            table.check("products_stock_non_negative", col("stock").ge(0));
        })
        .await?;

    tx.schema()
        .alter("orders", |table| {
            table.check("orders_total_non_negative", col("total_cents").ge(0));
        })
        .await?;

    tx.schema()
        .alter("order_items", |table| {
            table.check(
                "order_items_unit_price_non_negative",
                col("unit_price_cents").ge(0),
            );
            table.check(
                "order_items_quantity_positive",
                col("quantity").ge(1),
            );
            table.check(
                "order_items_line_total_non_negative",
                col("line_total_cents").ge(0),
            );
        })
        .await
}
