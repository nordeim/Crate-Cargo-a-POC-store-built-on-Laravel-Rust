use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("products", |table| {
            table.id();
            table.string("name");
            table.string("slug").unique();
            table.text("description");
            table.big_integer("price_cents");
            table.integer("stock");
            table.string("image_url").nullable();
            table.timestamps();
        })
        .await
}
