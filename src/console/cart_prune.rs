use laravel::console::{Console, command};
use laravel::time::{Dates, ToSpan};

use crate::http::handlers::store::cart;

/// Delete carts that have been idle longer than the retention window,
/// cascading their lines. Run daily by the scheduler, on container boot by
/// the start script, or by hand: `crate-and-cargo cart:prune --days 30`.
#[command("cart:prune")]
pub async fn prune(
    /// Prune carts idle for more than this many days.
    #[arg(long, default_value_t = 30)]
    days: u32,
    /// Bound the sweep so one run never locks the table for long.
    #[arg(long, default_value_t = 500)]
    limit: u32,
    console: &mut Console,
) -> laravel::Result<()> {
    let cutoff = laravel::now().minus(i64::from(days).days()).timestamp();
    let removed = cart::prune_stale(cutoff, limit).await?;

    if removed == 0 {
        console.info("No stale carts to prune.");
    } else {
        console.success(format!("Pruned {removed} idle cart(s) older than {days} day(s)."));
    }

    Ok(())
}
