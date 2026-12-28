pub mod cart_prune;

use laravel::schedule::{self, Schedule};

#[schedule::tasks]
fn schedule(schedule: &mut Schedule) {
    // Abandoned carts do not accumulate forever: their lines are pruned
    // after the retention window (the carts row is the anchor; its lines
    // cascade).
    schedule.command("cart:prune").daily();
}
