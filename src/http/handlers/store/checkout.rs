use std::collections::HashMap;

use laravel::auth::{Auth, Authenticated};
use laravel::db::{self, col};
use laravel::head::{self, Head, Robots};
use laravel::inertia::{self, Page, props};
use laravel::str;
use laravel::model::create;
use laravel::prelude::*;

use crate::http::handlers::store::cart::{self, current_cart, lock_cart, product_id_i64};
use crate::models::{CartItem, Order, OrderItem, Product, User};

/// Session key holding the ids of the orders this session placed (most
/// recent first, bounded — a guest who buys twice keeps both receipts).
/// Order receipts are session-scoped: a stranger who guesses a sequential
/// id gets a 404 instead of the customer's name and email.
pub(crate) const PLACED_ORDERS_KEY: &str = "placed_order_ids";
/// The scalar a guest's session used to hold. Read for compatibility so an
/// old session's receipt keeps working; new placements write the set.
const LEGACY_PLACED_ORDER_KEY: &str = "placed_order_id";
const MAX_REMEMBERED_RECEIPTS: usize = 10;

/// The stored key is scoped to the cart that placed the order: retries by
/// the same cart map back to their order, while a key replayed from another
/// session resolves to a different scope and places its own order instead
/// of leaking the first session's receipt (audit H2/F-01).
fn scoped_key(cart_id: u64, key: &str) -> String {
    format!("{cart_id}:{key}")
}

/// The orders this session placed, newest last, bounded so a long-lived
/// guest session cannot grow the payload without limit.
fn remember_receipt(session: &Session, order_id: u64) -> laravel::Result<()> {
    let mut ids: Vec<u64> = session.get(PLACED_ORDERS_KEY).unwrap_or_default();

    if !ids.contains(&order_id) {
        ids.push(order_id);

        if ids.len() > MAX_REMEMBERED_RECEIPTS {
            ids.remove(0);
        }
    }

    session.put(PLACED_ORDERS_KEY, ids);

    Ok(())
}

#[laravel::input]
#[validate(anyone)]
pub struct CheckoutInput {
    // Control and format characters (NUL, C1, bidi overrides...) break
    // PostgreSQL text and let crafted names smuggle invisible content.
    #[validate(required, max_length(255), not_regex(r"[\p{Cc}\p{Cf}]"))]
    pub customer_name: String,
    #[validate(required, email, max_length(255))]
    pub customer_email: String,
    /// Generated once per checkout page view. A repeated submit with the
    /// same key returns the order it originally created instead of placing
    /// a second one.
    #[validate(max_length(64))]
    pub idempotency_key: Option<String>,
}

enum CheckoutOutcome {
    Placed(Order),
    Rejected(String),
    Empty,
}

struct SnapshotLine {
    product_id: u64,
    product_name: String,
    unit_price_cents: i64,
    quantity: u32,
    line_total_cents: i64,
}

fn build_snapshots(lines: &[CartItem], products: &HashMap<u64, Product>) -> Result<Vec<SnapshotLine>, String> {
    let mut snapshots = Vec::with_capacity(lines.len());

    for line in lines {
        let Some(product) = products.get(&line.product_id) else {
            return Err("One of your items is no longer available.".to_owned());
        };

        if line.quantity == 0 {
            return Err("Your cart contains an invalid quantity.".to_owned());
        }

        if line.quantity > product.stock {
            return Err(format!("Only {} left in stock for {}.", product.stock, product.name));
        }

        let line_total_cents = product.price_cents * i64::from(line.quantity);

        snapshots.push(SnapshotLine {
            product_id: product.id,
            product_name: product.name.clone(),
            unit_price_cents: product.price_cents,
            quantity: line.quantity,
            line_total_cents,
        });
    }

    Ok(snapshots)
}

/// The focused checkout step: the resolved crate arrives through the shared
/// prop (one resolve per request, one shape everywhere); the page adds
/// nothing of its own. The idempotency key is issued HERE, server-side —
/// `crypto.randomUUID()` needs a secure context and blanks the page on
/// plain-HTTP LAN deployments (audit M7). The page posts it back verbatim.
pub async fn create(session: Session) -> laravel::Result<Page> {
    // Touch the cart so a legacy session cart is imported before rendering.
    current_cart(&session).await?;

    head::merge(
        Head::new()
            .title("Check out")
            .robots([Robots::NoIndex, Robots::Follow]),
    );

    let checkout_key = str::uuid().to_string();

    Ok(inertia::render(
        "Store/Checkout",
        props! { checkout_key },
    ))
}

pub async fn store(
    session: Session,
    auth: Auth<User>,
    Valid(input): Valid<CheckoutInput>,
) -> laravel::Result<Redirect> {
    let cart = current_cart(&session).await?;
    // Signed-in checkouts belong to the account; guests stay anonymous.
    let user_id = auth.user().await?.map(|user| user.id);

    let outcome = db::transaction(async |_tx| -> laravel::Result<CheckoutOutcome> {
        // One transaction, one lock: the cart row anchors every mutation for
        // this session, so concurrent checkouts serialise here.
        lock_cart(cart.id).await?;

        // Retry safety, scoped to this cart: the unique index guarantees a
        // repeat submit can only map back to the order its first attempt
        // created — and another session replaying the same raw key resolves
        // to a different scope and places its own order.
        if let Some(key) = &input.idempotency_key
            && let Some(order) = Order::query()
                .filter(Order::idempotency_key.eq(scoped_key(cart.id, key)))
                .first()
                .await?
        {
            return Ok(CheckoutOutcome::Placed(order));
        }

        let lines: Vec<CartItem> = CartItem::query()
            .filter(CartItem::cart_id.eq(cart.id))
            .order_by(CartItem::id)
            .get()
            .await?;

        if lines.is_empty() {
            return Ok(CheckoutOutcome::Empty);
        }

        // One batched product read for the whole cart — no per-line lookups.
        let ids: Vec<u64> = lines.iter().map(|line| line.product_id).collect();

        let products: Vec<Product> = Product::query().filter(Product::id.is_in(ids)).get().await?;

        let by_id: HashMap<u64, Product> = products.into_iter().map(|p| (p.id, p)).collect();

        let snapshots = match build_snapshots(&lines, &by_id) {
            Ok(snapshots) => snapshots,
            Err(message) => return Ok(CheckoutOutcome::Rejected(message)),
        };

        let total_cents: i64 = snapshots.iter().map(|line| line.line_total_cents).sum();

        // Consume stock with conditional decrements in a consistent product
        // order. The row locks the UPDATE takes serialise concurrent buyers
        // of the same last unit. A line that cannot be covered aborts the
        // whole attempt: the transaction's rollback undoes every decrement
        // already made — no manual refund loop to drift out of sync.
        let mut ordered: Vec<&SnapshotLine> = snapshots.iter().collect();
        ordered.sort_by_key(|line| line.product_id);

        for line in &ordered {
            let id = product_id_i64(line.product_id);
            let quantity = i64::from(line.quantity);

            let changed = db::table("products")
                .filter(col("id").eq(id))
                .filter(col("stock").ge(quantity))
                .decrement("stock", quantity)
                .await?;

            if changed == 0 {
                // Another buyer took the stock between our read and write;
                // reject with the stock that is actually left. The rollback
                // refunds what this attempt already took.
                let stock = Product::find(line.product_id).await?.map_or(0, |product| product.stock);

                return Ok(CheckoutOutcome::Rejected(format!(
                    "Only {} left in stock for {}.",
                    stock, line.product_name
                )));
            }
        }

        let order = match create!(Order {
            user_id,
            customer_name: input.customer_name.clone(),
            customer_email: input.customer_email.clone(),
            total_cents,
            idempotency_key: input.idempotency_key.as_ref().map(|key| scoped_key(cart.id, key)),
        })
        .await
        {
            Ok(order) => order,
            // Unreachable in practice — the cart lock serialises retries —
            // but if two attempts ever race the unique index, the loser
            // re-queries instead of erroring: idempotency, not a 500.
            Err(error) if db::is_unique_violation(&error) && input.idempotency_key.is_some() => {
                let key = input.idempotency_key.as_ref().expect("checked above");
                let order = Order::query()
                    .filter(Order::idempotency_key.eq(scoped_key(cart.id, key)))
                    .first()
                    .await?
                    .ok_or(error)?;

                return Ok(CheckoutOutcome::Placed(order));
            }
            Err(error) => return Err(error),
        };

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

        // The cart becomes the order inside this transaction: either both
        // happen or neither does.
        db::table("cart_items")
            .filter(col("cart_id").eq(cart.id))
            .delete()
            .await?;

        Ok(CheckoutOutcome::Placed(order))
    })
    .await?;

    match outcome {
        CheckoutOutcome::Placed(order) => {
            session.forget(cart::CART_KEY);
            session.forget(LEGACY_PLACED_ORDER_KEY);
            remember_receipt(&session, order.id)?;
            inertia::flash("toast", "Order placed. Thank you!")?;

            Ok(redirect!(self::show, &order))
        }
        CheckoutOutcome::Empty => {
            inertia::flash("error", "Your cart is empty.")?;

            Ok(Redirect::to("/checkout"))
        }
        CheckoutOutcome::Rejected(message) => {
            inertia::flash("error", message)?;
            Ok(Redirect::to("/checkout"))
        }
    }
}

pub async fn show(order: Order, session: Session, auth: Auth<User>) -> laravel::Result<Page> {
    // A receipt renders for the session that placed it — any of the orders
    // that session placed, not just the latest (audit F-08) — or for the
    // account that owns it (signed in, any session). Everyone else gets a
    // 404 — sequential ids leak nothing.
    let placed: Vec<u64> = session.get(PLACED_ORDERS_KEY).unwrap_or_default();
    let legacy: Option<u64> = session.get(LEGACY_PLACED_ORDER_KEY);
    let owned = match auth.user().await? {
        Some(user) => order.user_id == Some(user.id),
        None => false,
    };

    if !placed.contains(&order.id) && legacy != Some(order.id) && !owned {
        return Err(laravel::abort(404));
    }

    let items = OrderItem::query()
        .filter(OrderItem::order_id.eq(order.id))
        .order_by(OrderItem::id)
        .get()
        .await?;

    head::merge(
        Head::new()
            .title("Order received")
            .robots([Robots::NoIndex, Robots::Follow]),
    );

    Ok(inertia::render(
        "Store/Order",
        props! {
            order => order,
            items => items,
        },
    ))
}

/// The signed-in user's order history. Item counts come from one batched
/// query — no per-order lookups.
pub async fn index(user: Authenticated<User>) -> laravel::Result<Page> {
    let orders: Vec<Order> = Order::query()
        .filter(Order::user_id.eq(user.id))
        .order_by(Order::id.desc())
        .get()
        .await?;

    let ids: Vec<u64> = orders.iter().map(|order| order.id).collect();

    let items: Vec<OrderItem> = if ids.is_empty() {
        Vec::new()
    } else {
        OrderItem::query().filter(OrderItem::order_id.is_in(ids)).get().await?
    };

    let items_by_order: HashMap<u64, Vec<OrderItem>> = {
        let mut map: HashMap<u64, Vec<OrderItem>> = HashMap::new();

        for item in items {
            map.entry(item.order_id).or_default().push(item);
        }

        map
    };

    // Summary rows for the page: reference, total, date, and a count of
    // units — assembled in the handler so the page stays dumb.
    let summaries: Vec<OrderSummary> = orders
        .into_iter()
        .map(|order| {
            let units: u32 = items_by_order
                .get(&order.id)
                .map(|items| items.iter().map(|item| item.quantity).sum())
                .unwrap_or_default();

            OrderSummary {
                id: order.id,
                total_cents: order.total_cents,
                status: order.status,
                units,
                created_at: order.created_at,
            }
        })
        .collect();

    head::merge(
        Head::new()
            .title("Your orders")
            .robots([Robots::NoIndex, Robots::Follow]),
    );

    Ok(inertia::render(
        "Store/Orders",
        props! {
            orders => summaries,
        },
    ))
}

/// One history row. Field names mirror what the page renders.
#[derive(serde::Serialize)]
pub struct OrderSummary {
    pub id: u64,
    pub total_cents: i64,
    pub status: String,
    pub units: u32,
    pub created_at: laravel::time::Timestamp,
}
