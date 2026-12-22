use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("orders", |table| {
            table.id();
            table.string("customer_name");
            table.string("customer_email");
            table.big_integer("total_cents");
            table.string("status").default("pending");
            table.timestamps();
        })
        .await
}
