use laravel::db;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;

use crate::http::handlers::store::cart::{self, CartLine};
use crate::models::{Order, OrderItem, Product};

#[laravel::input]
#[validate(anyone)]
pub struct CheckoutInput {
    #[validate(required, max_length(255))]
    pub customer_name: String,
    #[validate(required, email, max_length(255))]
    pub customer_email: String,
}

enum CheckoutOutcome {
    Placed(Order),
    Rejected(String),
}

struct SnapshotLine {
    product_id: u64,
    product_name: String,
    unit_price_cents: i64,
    quantity: u32,
    line_total_cents: i64,
}

async fn snapshot_lines(lines: &[CartLine]) -> laravel::Result<Result<Vec<SnapshotLine>, String>> {
    let mut snapshots = Vec::with_capacity(lines.len());

    for line in lines {
        let Some(product) = Product::find(line.product_id).await? else {
            return Ok(Err("One of your items is no longer available.".to_owned()));
        };

        if line.quantity == 0 {
            return Ok(Err("Your cart contains an invalid quantity.".to_owned()));
        }

        if line.quantity > product.stock {
            return Ok(Err(format!(
                "Only {} left in stock for {}.",
                product.stock, product.name
            )));
        }

        let line_total_cents = product.price_cents * i64::from(line.quantity);

        snapshots.push(SnapshotLine {
            product_id: product.id,
            product_name: product.name,
            unit_price_cents: product.price_cents,
            quantity: line.quantity,
            line_total_cents,
        });
    }

    Ok(Ok(snapshots))
}

pub async fn store(session: Session, Valid(input): Valid<CheckoutInput>) -> laravel::Result<Redirect> {
    let lines: Vec<CartLine> = session.get(cart::CART_KEY).unwrap_or_default();

    if lines.is_empty() {
        inertia::flash("error", "Your cart is empty.")?;

        return Ok(Redirect::to("/cart"));
    }

    let outcome = db::transaction(async |_tx| -> laravel::Result<CheckoutOutcome> {
        let snapshots = match snapshot_lines(&lines).await? {
            Ok(snapshots) => snapshots,
            Err(message) => return Ok(CheckoutOutcome::Rejected(message)),
        };

        let total_cents: i64 = snapshots.iter().map(|line| line.line_total_cents).sum();

        let order = create!(Order {
            customer_name: input.customer_name.clone(),
            customer_email: input.customer_email.clone(),
            total_cents,
        })
        .await?;

        for line in &snapshots {
            create!(OrderItem {
                order_id: order.id,
                product_id: Some(line.product_id),
                product_name: line.product_name.clone(),
                unit_price_cents: line.unit_price_cents,
                quantity: line.quantity,
                line_total_cents: line.line_total_cents,
            })
            .await?;
        }

        Ok(CheckoutOutcome::Placed(order))
    })
    .await?;
    match outcome {
        CheckoutOutcome::Placed(order) => {
            session.forget(cart::CART_KEY);
            inertia::flash("toast", "Order placed. Thank you!")?;

            Ok(redirect!(self::show, &order))
        }
        CheckoutOutcome::Rejected(message) => {
            inertia::flash("error", message)?;

            Ok(Redirect::to("/cart"))
        }
    }
}

pub async fn show(order: Order) -> laravel::Result<Page> {
    let items = OrderItem::query()
        .filter(OrderItem::order_id.eq(order.id))
        .order_by(OrderItem::id)
        .get()
        .await?;

    Ok(inertia::render(
        "Store/Order",
        props! {
            order => order,
            items => items,
        },
    ))
}
