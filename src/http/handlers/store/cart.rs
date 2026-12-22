use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use laravel::validation::{Rule, Rules};
use serde::{Deserialize, Serialize};

use crate::models::Product;

pub(crate) const CART_KEY: &str = "cart";

/// One line stored in the session cart: a product reference and quantity only.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct CartLine {
    pub product_id: u64,
    pub quantity: u32,
}

/// A cart line resolved against the live product row for display.
#[derive(Debug, Serialize)]
pub struct CartItem {
    pub product_id: u64,
    pub name: String,
    pub slug: String,
    pub price_cents: i64,
    pub image_url: Option<String>,
    pub stock: u32,
    pub quantity: u32,
    pub line_total_cents: i64,
}

struct ResolvedCart {
    items: Vec<CartItem>,
    subtotal: i64,
    retained: Vec<CartLine>,
}

fn lines(session: &Session) -> Vec<CartLine> {
    session.get(CART_KEY).unwrap_or_default()
}

fn save(session: &Session, lines: &[CartLine]) {
    if lines.is_empty() {
        session.forget(CART_KEY);
    } else {
        session.put(CART_KEY, lines);
    }
}

async fn resolve(lines: Vec<CartLine>) -> laravel::Result<ResolvedCart> {
    let mut items = Vec::new();
    let mut retained = Vec::new();
    let mut subtotal = 0_i64;

    for line in lines {
        let Some(product) = Product::find(line.product_id).await? else {
            continue;
        };

        let line_total_cents = product.price_cents * i64::from(line.quantity);
        subtotal += line_total_cents;

        retained.push(CartLine {
            quantity: line.quantity,
            ..line
        });
        items.push(CartItem {
            product_id: product.id,
            name: product.name,
            slug: product.slug,
            price_cents: product.price_cents,
            image_url: product.image_url,
            stock: product.stock,
            quantity: line.quantity,
            line_total_cents,
        });
    }

    Ok(ResolvedCart {
        items,
        subtotal,
        retained,
    })
}

pub async fn show(session: Session) -> laravel::Result<Page> {
    let resolved = resolve(lines(&session)).await?;
    save(&session, &resolved.retained);

    Ok(inertia::render(
        "Store/Cart",
        props! {
            cart => resolved.items,
            subtotal => resolved.subtotal,
        },
    ))
}

pub async fn add(product: Product, session: Session) -> laravel::Result<Redirect> {
    if product.stock == 0 {
        inertia::flash(
            "error",
            format!("Sold out — {} is not available right now.", product.name),
        )?;

        return Ok(Redirect::back());
    }

    let mut cart = lines(&session);
    let current = cart
        .iter()
        .find(|line| line.product_id == product.id)
        .map_or(0, |line| line.quantity);

    if current >= product.stock {
        inertia::flash(
            "error",
            format!("Only {} left in stock for {}.", product.stock, product.name),
        )?;

        return Ok(Redirect::back());
    }

    if let Some(line) = cart.iter_mut().find(|line| line.product_id == product.id) {
        line.quantity += 1;
    } else {
        cart.push(CartLine {
            product_id: product.id,
            quantity: 1,
        });
    }

    session.put(CART_KEY, &cart);
    inertia::flash("toast", format!("{} added to your cart.", product.name))?;

    Ok(Redirect::back())
}

#[laravel::input]
#[validate(anyone, rules = Self::rules)]
pub struct UpdateCartItem {
    #[validate(required, min_value(1), max_value(99))]
    pub quantity: u32,
}

impl UpdateCartItem {
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let product: Product = request.model("product").await?;

        Ok(rules.field("quantity", [Rule::max_value(product.stock)]))
    }
}

pub async fn update(
    product: Product,
    session: Session,
    Valid(input): Valid<UpdateCartItem>,
) -> laravel::Result<Redirect> {
    let mut cart = lines(&session);

    let Some(line) = cart.iter_mut().find(|line| line.product_id == product.id) else {
        inertia::flash("error", "That item is no longer in your cart.")?;

        return Ok(Redirect::back());
    };

    line.quantity = input.quantity;
    session.put(CART_KEY, &cart);

    Ok(Redirect::back())
}

pub async fn remove(product: Product, session: Session) -> laravel::Result<Redirect> {
    let retained: Vec<CartLine> = lines(&session)
        .into_iter()
        .filter(|line| line.product_id != product.id)
        .collect();

    save(&session, &retained);

    Ok(Redirect::back())
}
