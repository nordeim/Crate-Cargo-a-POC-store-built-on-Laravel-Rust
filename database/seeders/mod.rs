use laravel::db::seeder;

mod store;

pub use store::store;

/// Seed the application's database.
#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    store().await
}
