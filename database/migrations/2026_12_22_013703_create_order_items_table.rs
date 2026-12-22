use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("order_items", |table| {
            table.id();
            table.foreign_id("order_id").constrained().cascade_on_delete();
            table
                .foreign_id("product_id")
                .nullable()
                .constrained()
                .null_on_delete();
            table.string("product_name");
            table.big_integer("unit_price_cents");
            table.integer("quantity");
            table.big_integer("line_total_cents");
            table.timestamps();

            table.index(["order_id"]);
        })
        .await
}
