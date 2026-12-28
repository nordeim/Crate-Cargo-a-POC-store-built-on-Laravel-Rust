use std::collections::HashMap;

use laravel::db::{self, col, values};
use laravel::head::{self, Head, Robots};
use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::invalid;
use serde::{Deserialize, Serialize};

use crate::models::{Cart, CartItem as CartLineModel, Product};

/// Session key holding the *legacy* session-stored cart. The cart itself is
/// database-backed now; this key only appears when a session created before
/// that change (or a test seeding a cart through `with_session`) still
/// carries an old copy, which is imported on the next request.
pub(crate) const CART_KEY: &str = "cart";

/// The single ceiling every quantity path shares: add, update and checkout.
pub(crate) const MAX_PER_LINE: u32 = 99;

/// Highest quantity allowed for a product with the given stock.
pub(crate) fn max_quantity(stock: u32) -> u32 {
    stock.min(MAX_PER_LINE)
}

/// One line of the legacy session-stored cart. Kept only for the one-time
/// migration in [`current_cart`].
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct CartLine {
    pub product_id: u64,
    pub quantity: u32,
}

/// A cart line resolved against the live product row for display.
#[derive(Debug, Serialize)]
pub struct CartEntry {
    pub product_id: u64,
    pub name: String,
    pub slug: String,
    pub price_cents: i64,
    pub image_url: Option<String>,
    pub stock: u32,
    pub quantity: u32,
    pub line_total_cents: i64,
    /// The quantity sits above what can now be packed (stock dropped after
    /// the line was filled). The UI explains the mismatch instead of
    /// rejecting every correction the customer tries.
    pub over_stock: bool,
}

/// The whole cart as the storefront needs it — the one shape shared with
/// every page and rendered by the full-crate view alike: total unit count,
/// subtotal, and display lines.
#[derive(Debug, Default, Serialize)]
pub struct ResolvedCart {
    pub count: u32,
    pub subtotal: i64,
    pub items: Vec<CartEntry>,
}

pub(crate) fn product_id_i64(id: u64) -> i64 {
    i64::try_from(id).expect("product ids fit in i64")
}

/// Find (or create) the persistent cart owned by this session, importing any
/// legacy session-stored cart once. Every request that touches the cart
/// starts here.
pub(crate) async fn current_cart(session: &Session) -> laravel::Result<Cart> {
    let session_id = session.id();

    let cart = match Cart::query()
        .filter(Cart::session_id.eq(session_id.clone()))
        .first()
        .await?
    {
        Some(cart) => cart,
        None => match create!(Cart {
            session_id: session_id.clone(),
            last_activity_at: laravel::now().timestamp(),
        })
        .await
        {
            Ok(cart) => cart,
            // Another request for this session created the cart first.
            Err(error) if db::is_unique_violation(&error) => Cart::query()
                .filter(Cart::session_id.eq(session_id))
                .first()
                .await?
                .ok_or(error)?,
            Err(error) => return Err(error),
        },
    };

    import_session_cart(session, &cart).await?;

    Ok(cart)
}

/// One-time migration from the legacy session-stored cart: lines move into
/// the database cart (the database wins where both exist) inside ONE
/// transaction, and only after it commits is the session copy dropped — a
/// failure mid-import must never lose lines the customer still thinks they
/// have. Retries are idempotent: the unique (cart, product) line key makes
/// re-running the import land on the same state.
async fn import_session_cart(session: &Session, cart: &Cart) -> laravel::Result<()> {
    let legacy: Vec<CartLine> = session.get(CART_KEY).unwrap_or_default();

    if legacy.is_empty() {
        return Ok(());
    }

    db::transaction(async |_tx| -> laravel::Result<()> {
        for line in legacy {
            // Lines with impossible quantities cannot exist in the database
            // cart (a CHECK constraint enforces 1..=99); skip them instead of
            // inventing a quantity the customer never chose.
            if !(1..=MAX_PER_LINE).contains(&line.quantity) {
                continue;
            }

            let quantity = line.quantity;

            let exists = CartLineModel::query()
                .filter(CartLineModel::cart_id.eq(cart.id))
                .filter(CartLineModel::product_id.eq(line.product_id))
                .exists()
                .await?;

            if !exists {
                // A concurrent mutation may have created the line between
                // the check and the insert; the database cart stays
                // authoritative.
                if let Err(error) = create!(CartLineModel {
                    cart_id: cart.id,
                    product_id: line.product_id,
                    quantity,
                })
                .await
                    && !db::is_unique_violation(&error)
                {
                    return Err(error);
                }
            }
        }

        Ok(())
    })
    .await?;

    // Durable now: the session copy can go. Until this point, a failure left
    // the source intact so the next request retries the migration.
    session.forget(CART_KEY);

    Ok(())
}

/// Resolve a cart's lines against live product rows: one batched product
/// query, no per-line lookups. Lines whose product no longer exists are
/// pruned from the cart, mirroring the old session-cart behaviour.
pub(crate) async fn resolve(cart_id: u64) -> laravel::Result<ResolvedCart> {
    let lines: Vec<CartLineModel> = CartLineModel::query()
        .filter(CartLineModel::cart_id.eq(cart_id))
        .order_by(CartLineModel::id)
        .get()
        .await?;

    if lines.is_empty() {
        return Ok(ResolvedCart::default());
    }

    let ids: Vec<u64> = lines.iter().map(|line| line.product_id).collect();

    let products: Vec<Product> = Product::query().filter(Product::id.is_in(ids)).get().await?;

    let by_id: HashMap<u64, Product> = products.into_iter().map(|p| (p.id, p)).collect();

    // Prune lines whose product disappeared.
    let stale: Vec<i64> = lines
        .iter()
        .filter(|line| !by_id.contains_key(&line.product_id))
        .map(|line| product_id_i64(line.product_id))
        .collect();

    if !stale.is_empty() {
        db::table("cart_items")
            .filter(col("cart_id").eq(cart_id))
            .filter(col("product_id").is_in(&stale))
            .delete()
            .await?;
    }

    let mut items = Vec::new();
    let mut subtotal = 0_i64;

    for line in lines {
        let Some(product) = by_id.get(&line.product_id) else {
            continue;
        };

        let line_total_cents = product.price_cents * i64::from(line.quantity);
        subtotal += line_total_cents;

        items.push(CartEntry {
            product_id: product.id,
            name: product.name.clone(),
            slug: product.slug.clone(),
            price_cents: product.price_cents,
            image_url: product.image_url.clone(),
            stock: product.stock,
            quantity: line.quantity,
            line_total_cents,
            over_stock: line.quantity > product.stock,
        });
    }

    let count = items.iter().map(|item| item.quantity).sum();

    Ok(ResolvedCart { count, subtotal, items })
}

/// The cart as shared with every page. Fresh visitors get a pure read: no
/// `carts` row is written for a session that never touched its cart. A
/// session still carrying a *legacy* session-stored cart gets it imported
/// once here — the one-time migration write.
pub(crate) async fn shared_cart(session: &Session) -> laravel::Result<ResolvedCart> {
    let legacy: Vec<CartLine> = session.get(CART_KEY).unwrap_or_default();

    if !legacy.is_empty() {
        let cart = current_cart(session).await?;

        return resolve(cart.id).await;
    }

    match Cart::query().filter(Cart::session_id.eq(session.id())).first().await? {
        Some(cart) => resolve(cart.id).await,
        None => Ok(ResolvedCart::default()),
    }
}

/// Re-key the session cart after a login regenerated the session ID (the
/// auth guard's session-fixation defence), so a filled guest cart follows
/// the person into their account instead of being orphaned.
pub(crate) async fn rekey_cart(session: &Session, old_session_id: &str) -> laravel::Result<()> {
    let new_session_id = session.id();

    if new_session_id == old_session_id {
        return Ok(());
    }

    db::table("carts")
        .filter(col("session_id").eq(old_session_id))
        .update(values! { session_id: new_session_id })
        .await?;

    Ok(())
}

/// Lock the cart's anchor row inside a transaction, serialising every
/// mutation for this session (add, update, remove and checkout). The lock
/// is also the one place every mutation passes through, so it owns the
/// activity timestamp the prune job reads.
pub(crate) async fn lock_cart(cart_id: u64) -> laravel::Result<Cart> {
    let mut cart = Cart::query()
        .filter(Cart::id.eq(cart_id))
        .lock_for_update()
        .first()
        .await?
        .or_abort(404)?;

    update!(cart {
        last_activity_at: laravel::now()
    })
    .await?;

    Ok(cart)
}

/// Stamp the session's cart as owned by the account that just signed in.
/// The first step toward cross-device carts; merge-on-login is deliberately
/// out of POC scope.
pub(crate) async fn claim_cart(session: &Session, user_id: u64) -> laravel::Result<()> {
    db::table("carts")
        .filter(col("session_id").eq(session.id()))
        .update(values! { user_id: user_id })
        .await?;

    Ok(())
}

/// Delete carts idle longer than the cutoff, cascading their lines. Returns
/// the number of carts removed. Bounded by the `limit` so one run can never
/// lock the table for an unbounded sweep.
pub async fn prune_stale(older_than: Timestamp, limit: u32) -> laravel::Result<u64> {
    let stale: Vec<Cart> = Cart::query()
        .filter(Cart::last_activity_at.lt(older_than))
        .order_by(Cart::id)
        .limit(u64::from(limit))
        .get()
        .await?;

    let mut removed = 0;

    for cart in stale {
        // cart_items cascade on delete; the lines go with the anchor.
        cart.delete().await?;
        removed += 1;
    }

    Ok(removed)
}

/// The full crate view. The cart itself arrives through the shared prop
/// (one resolve per request, one shape everywhere); the page adds nothing.
pub async fn show(session: Session) -> laravel::Result<Page> {
    // Touch the cart so a legacy session cart is imported before rendering.
    current_cart(&session).await?;

    head::merge(
        Head::new()
            .title("Your crate")
            .robots([Robots::NoIndex, Robots::Follow]),
    );

    Ok(inertia::render("Store/Cart", props! {}))
}

enum AddOutcome {
    Added,
    AtCap(u32),
}

pub async fn add(product: Product, session: Session) -> laravel::Result<Redirect> {
    if product.stock == 0 {
        inertia::flash(
            "error",
            format!("Sold out — {} is not available right now.", product.name),
        )?;

        return Ok(Redirect::back());
    }

    let cart = current_cart(&session).await?;
    let cap = max_quantity(product.stock);

    let outcome = db::transaction(async |_tx| -> laravel::Result<AddOutcome> {
        lock_cart(cart.id).await?;

        let existing = CartLineModel::query()
            .filter(CartLineModel::cart_id.eq(cart.id))
            .filter(CartLineModel::product_id.eq(product.id))
            .first()
            .await?;

        match existing {
            Some(line) if line.quantity >= cap => Ok(AddOutcome::AtCap(cap)),
            Some(mut line) => {
                update!(line {
                    quantity: line.quantity + 1
                })
                .await?;

                Ok(AddOutcome::Added)
            }
            None => {
                create!(CartLineModel {
                    cart_id: cart.id,
                    product_id: product.id,
                    quantity: 1,
                })
                .await?;

                Ok(AddOutcome::Added)
            }
        }
    })
    .await?;

    match outcome {
        AddOutcome::Added => {
            inertia::flash("toast", format!("{} added to your cart.", product.name))?;
        }
        AddOutcome::AtCap(cap) => {
            inertia::flash("error", format!("You can pack up to {} of {}.", cap, product.name))?;
        }
    }

    Ok(Redirect::back())
}

#[laravel::input]
#[validate(anyone)]
pub struct UpdateCartItem {
    // Structural bounds only — the live-stock ceiling is enforced by the
    // handler, which can tell a *decrease* toward the cap (always accepted,
    // clamped) from an increase past it (refused with the honest cap).
    // Validation cannot: it cannot see the line's current quantity.
    #[validate(required, min_value(1), max_value(99))]
    pub quantity: u32,
}

#[laravel::input]
#[validate(anyone)]
pub struct RestoreCartItem {
    // Structural bound only: live stock is enforced by the handler's clamp,
    // so an undo after a stock drop lands on what can be packed instead of
    // bouncing back at the user as a validation error.
    #[validate(required, min_value(1), max_value(99))]
    pub quantity: u32,
}

/// Undo for a removal: set the line to the quantity it had, creating it if
/// the remove already deleted it. Clamped to live stock, so a restore after
/// a stock drop lands on what can actually be packed. This is one atomic
/// request — the add-then-update alternative is two round trips with a race
/// between them.
pub async fn restore(
    product: Product,
    session: Session,
    Valid(input): Valid<RestoreCartItem>,
) -> laravel::Result<Redirect> {
    let cart = current_cart(&session).await?;
    let quantity = max_quantity(product.stock).min(input.quantity);

    db::transaction(async |_tx| -> laravel::Result<()> {
        lock_cart(cart.id).await?;

        let existing = CartLineModel::query()
            .filter(CartLineModel::cart_id.eq(cart.id))
            .filter(CartLineModel::product_id.eq(product.id))
            .first()
            .await?;

        // Stock hit zero between the removal and this undo: there is nothing
        // to restore. Say so and leave the line gone (or take it out) — a
        // quantity of 0 can never be written; the CHECK forbids it.
        if quantity == 0 {
            if let Some(line) = existing {
                line.delete().await?;
            }

            return Ok(());
        }

        match existing {
            Some(mut line) => {
                update!(line { quantity }).await?;
            }
            None => {
                create!(CartLineModel {
                    cart_id: cart.id,
                    product_id: product.id,
                    quantity,
                })
                .await?;
            }
        }

        Ok(())
    })
    .await?;

    if quantity == 0 {
        inertia::flash(
            "error",
            format!("Sold out — {} is not available right now.", product.name),
        )?;
    }

    Ok(Redirect::back())
}

pub async fn update(
    product: Product,
    session: Session,
    Valid(input): Valid<UpdateCartItem>,
) -> laravel::Result<Redirect> {
    let cart = current_cart(&session).await?;
    let cap = max_quantity(product.stock);

    let applied = db::transaction(async |_tx| -> laravel::Result<Option<u32>> {
        lock_cart(cart.id).await?;

        let Some(mut line) = CartLineModel::query()
            .filter(CartLineModel::cart_id.eq(cart.id))
            .filter(CartLineModel::product_id.eq(product.id))
            .first()
            .await?
        else {
            inertia::flash("error", "That item is no longer in your cart.")?;

            return Ok(None);
        };

        // A line can end up above what can be packed (stock dropped under
        // it) and must never get stuck there: a *decrease* that still asks
        // for more than the cap is clamped to the cap — one press always
        // makes progress — while an increase past the cap is honestly
        // refused with the number that can be packed.
        if input.quantity > cap && input.quantity >= line.quantity {
            invalid!(quantity => format!("You can pack up to {cap} of {}.", product.name));
        }

        let target = input.quantity.min(cap);

        update!(line { quantity: target }).await?;

        Ok(Some(target))
    })
    .await?;

    if applied.is_some_and(|target| target < input.quantity) {
        inertia::flash("toast", format!("Stock changed — set to the {cap} we can pack."))?;
    }

    Ok(Redirect::back())
}

pub async fn remove(product: Product, session: Session) -> laravel::Result<Redirect> {
    let cart = current_cart(&session).await?;

    db::transaction(async |_tx| -> laravel::Result<()> {
        lock_cart(cart.id).await?;

        db::table("cart_items")
            .filter(col("cart_id").eq(cart.id))
            .filter(col("product_id").eq(product_id_i64(product.id)))
            .delete()
            .await?;

        Ok(())
    })
    .await?;

    Ok(Redirect::back())
}
