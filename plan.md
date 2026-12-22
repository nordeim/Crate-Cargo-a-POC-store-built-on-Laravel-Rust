# HISTORICAL DRAFT — Superseded by `execution-plan.md`

This file (`plan.md`) contains the original 1,128-line draft POC plan with code sketches and defect findings (C1–C26, D1–D9). It is **not** the active implementation plan.

The active, approved plan is `execution-plan.md` (v2), which was written after generating and verifying a real Laravel Rust `0.4.0` scaffold. All phases 0–7 of that plan are implemented and committed on `main`.

This file is retained for reference only. Do not implement from it; use `execution-plan.md` instead.

---

## POC design: “Crate & Cargo” simple store

I’m treating this as a **fresh `laravel new --rust` application plus an overlay of application files**, not a replacement for Laravel’s starter. The POC deliberately avoids authentication and payments so the stack’s core value can be tested: **typed Rust models, Inertia pages without an API, sessions, validation, migrations, seeding, and a compiled Rust binary**.

### What the POC proves

| Concern | POC choice |
|---|---|
| Frontend/backend bridge | Inertia pages with `inertia::render("Store/Index", props! { ... })` — no REST or GraphQL endpoint |
| Data layer | `#[model]` Rust structs with typed columns and compile-time-checked queries |
| State | Server-side session cart, avoiding auth for the first POC |
| Mutations | Typed validation structs plus `Valid<T>` extractor |
| Persistence | Forward-only migrations compiled into the binary |
| Seed data | `#[seeder]` function run with `laravel db:seed store` |
| Routes | `src/routes/web.rs`, which automatically runs with sessions, encrypted cookies, CSRF protection, and Inertia |

### Architecture

```text
Browser
  │
  ├─ GET /                         → Store/Index.tsx
  ├─ GET /products/{product}       → Store/Show.tsx
  ├─ GET /cart                     → Store/Cart.tsx
  ├─ POST /cart/items/{product}    → session cart update
  ├─ POST /cart/items/{product}/update
  ├─ POST /cart/items/{product}/remove
  ├─ POST /checkout                → Order + OrderItem rows
  └─ GET /orders/{order}           → Store/Order.tsx

Rust handler
  ├─ Product::query()              → products
  ├─ Session get/put               → cart JSON
  ├─ Valid<CheckoutInput>          → 422 or redirect-back errors
  └─ create!(Order { ... })        → orders / order_items
```

### Scope boundary

**In scope:** product listing, product detail, session cart, quantity update, remove from cart, checkout form, order confirmation page, seeded catalog.

**Out of scope for this POC:** authentication, admin product CRUD, payment provider, stock reservation/decrement, order history, email receipts, and refunds. Those should be the next POC increments after this one compiles and runs.

---

## File tree to add/replace

```text
database/
  migrations/
    2026_12_22_000001_create_products_table.rs
    2026_12_22_000002_create_orders_table.rs
    2026_12_22_000003_create_order_items_table.rs
  seeders/
    mod.rs
    store.rs
src/
  http/
    handlers/
      mod.rs
      store/
        mod.rs
        products.rs
        cart.rs
        checkout.rs
  models/
    mod.rs
    product.rs
    order.rs
    order_item.rs
  routes/
    web.rs
resources/
  js/
    components/StoreLayout.tsx
    lib/money.ts
    pages/Store/
      Index.tsx
      Show.tsx
      Cart.tsx
      Order.tsx
```

---

## 1. Migrations

### `database/migrations/2026_12_22_000001_create_products_table.rs`

```rust
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("products", |table| {
            table.id();
            table.string("name");
            table.string("slug").unique();
            table.text("description");
            table.integer("price_cents");
            table.integer("stock");
            table.string("image_url").nullable();
            table.timestamps();
        })
        .await
}
```

### `database/migrations/2026_12_22_000002_create_orders_table.rs`

```rust
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("orders", |table| {
            table.id();
            table.string("customer_name");
            table.string("customer_email");
            table.integer("total_cents");
            table.string("status");
            table.timestamps();
        })
        .await
}
```

### `database/migrations/2026_12_22_000003_create_order_items_table.rs`

```rust
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("order_items", |table| {
            table.id();
            table.foreign_id("order_id").constrained().cascade_on_delete();
            table.foreign_id("product_id").constrained();
            table.string("product_name");
            table.integer("unit_price_cents");
            table.integer("quantity");
            table.integer("line_total_cents");
            table.timestamps();
        })
        .await
}
```

---

## 2. Models

### `src/models/product.rs`

```rust
use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct Product {
    pub id: i64,
    pub name: String,
    pub slug: String,
    pub description: String,
    pub price_cents: i64,
    pub stock: i64,
    pub image_url: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
```

### `src/models/order.rs`

```rust
use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct Order {
    pub id: i64,
    pub customer_name: String,
    pub customer_email: String,
    pub total_cents: i64,
    pub status: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
```

### `src/models/order_item.rs`

```rust
use laravel::model::model;
use laravel::time::Timestamp;

#[model]
pub struct OrderItem {
    pub id: i64,
    pub order_id: i64,
    pub product_id: i64,
    pub product_name: String,
    pub unit_price_cents: i64,
    pub quantity: i64,
    pub line_total_cents: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
```

### `src/models/mod.rs`

Keep the existing `User` model and add:

```rust
mod order;
mod order_item;
mod product;

pub use order::Order;
pub use order_item::OrderItem;
pub use product::Product;
```

---

## 3. Handlers

### `src/http/handlers/store/products.rs`

```rust
use laravel::inertia::{self, Page, props};

use crate::models::Product;

pub async fn index() -> laravel::Result<Page> {
    let products = Product::query().get().await?;

    Ok(inertia::render("Store/Index", props! { products }))
}

pub async fn show(product: Product) -> Page {
    inertia::render("Store/Show", props! { product })
}
```

### `src/http/handlers/store/cart.rs`

```rust
use serde::{Deserialize, Serialize};
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::models::Product;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CartLine {
    pub product_id: i64,
    pub name: String,
    pub price_cents: i64,
    pub quantity: i64,
    pub image_url: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct UpdateCartItem {
    #[validate(required, min_value(1), max_value(99))]
    pub quantity: i64,
}

pub async fn show(session: Session) -> laravel::Result<Page> {
    let cart: Vec<CartLine> = session.get("cart").unwrap_or_default();
    let subtotal: i64 = cart.iter().map(|line| line.price_cents * line.quantity).sum();

    Ok(inertia::render("Store/Cart", props! { cart, subtotal }))
}

pub async fn add(product: Product, session: Session) -> laravel::Result<Redirect> {
    if product.stock <= 0 {
        inertia::flash("toast", "That product is out of stock.")?;
        return Ok(Redirect::back());
    }

    let mut cart: Vec<CartLine> = session.get("cart").unwrap_or_default();
    let current_quantity = cart
        .iter()
        .find(|line| line.product_id == product.id)
        .map(|line| line.quantity)
        .unwrap_or(0);

    if current_quantity >= product.stock {
        inertia::flash("toast", "You already have all available stock in your cart.")?;
        return Ok(Redirect::back());
    }

    if let Some(line) = cart.iter_mut().find(|line| line.product_id == product.id) {
        line.quantity += 1;
    } else {
        cart.push(CartLine {
            product_id: product.id,
            name: product.name,
            price_cents: product.price_cents,
            quantity: 1,
            image_url: product.image_url,
        });
    }

    session.put("cart", cart);

    Ok(Redirect::back())
}

pub async fn update(
    product: Product,
    session: Session,
    Valid(input): Valid<UpdateCartItem>,
) -> laravel::Result<Redirect> {
    let mut cart: Vec<CartLine> = session.get("cart").unwrap_or_default();

    if let Some(line) = cart.iter_mut().find(|line| line.product_id == product.id) {
        line.quantity = input.quantity;
    }

    session.put("cart", cart);

    Ok(Redirect::back())
}

pub async fn remove(product: Product, session: Session) -> laravel::Result<Redirect> {
    let mut cart: Vec<CartLine> = session.get("cart").unwrap_or_default();
    cart.retain(|line| line.product_id != product.id);
    session.put("cart", cart);

    Ok(Redirect::back())
}
```

### `src/http/handlers/store/checkout.rs`

```rust
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;

use crate::models::{Order, OrderItem};

use super::cart::CartLine;

#[laravel::input]
#[validate(anyone)]
pub struct CheckoutInput {
    #[validate(required, max_length(255))]
    pub customer_name: String,
    #[validate(required, email, max_length(255))]
    pub customer_email: String,
}

pub async fn store(
    Valid(input): Valid<CheckoutInput>,
    session: Session,
) -> laravel::Result<Redirect> {
    let cart: Vec<CartLine> = session.get("cart").unwrap_or_default();

    if cart.is_empty() {
        inertia::flash("toast", "Your cart is empty.")?;
        return Ok(Redirect::to("/cart"));
    }

    let total_cents: i64 = cart.iter().map(|line| line.price_cents * line.quantity).sum();

    let order = create!(Order {
        customer_name: input.customer_name.clone(),
        customer_email: input.customer_email.clone(),
        total_cents,
        status: "pending".to_owned(),
    })
    .await?;

    for line in &cart {
        create!(OrderItem {
            order_id: order.id,
            product_id: line.product_id,
            product_name: line.name.clone(),
            unit_price_cents: line.price_cents,
            quantity: line.quantity,
            line_total_cents: line.price_cents * line.quantity,
        })
        .await?;
    }

    session.forget("cart");
    inertia::flash("toast", "Order placed. Thank you!")?;

    Ok(Redirect::to(format!("/orders/{}", order.id).as_str()))
}

pub async fn show(order: Order) -> laravel::Result<Page> {
    let items = OrderItem::query()
        .filter(OrderItem::order_id.eq(order.id))
        .get()
        .await?;

    Ok(inertia::render("Store/Order", props! { order, items }))
}
```

### `src/http/handlers/store/mod.rs`

```rust
pub mod cart;
pub mod checkout;
pub mod products;
```

### `src/http/handlers/mod.rs`

Keep existing handler modules and add:

```rust
pub mod store;
```

---

## 4. Routes

### `src/routes/web.rs`

Replace the starter web route file with:

```rust
use laravel::prelude::*;

use crate::http::handlers::store::{cart, checkout, products};

pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);

    route.get("/cart", cart::show);
    route.post("/cart/items/{product}", cart::add);
    route.post("/cart/items/{product}/update", cart::update);
    route.post("/cart/items/{product}/remove", cart::remove);

    route.post("/checkout", checkout::store);
    route.get("/orders/{order}", checkout::show);
}
```

---

## 5. Seeder

### `database/seeders/store.rs`

```rust
use laravel::db::seeder;
use laravel::model::create;

use crate::models::Product;

#[seeder]
pub async fn store() -> laravel::Result<()> {
    if Product::query().count().await? > 0 {
        return Ok(());
    }

    let products = [
        (
            "Field Notes No. 1",
            "field-notes-no-1",
            "A pocket notebook for grocery lists, bug reports, and big ideas.",
            1_800_i64,
            40_i64,
            Some("https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=80"),
        ),
        (
            "Enamel Camp Mug",
            "enamel-camp-mug",
            "A 12 oz enamel mug that makes office coffee feel like a trailhead.",
            2_400_i64,
            18_i64,
            Some("https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=80"),
        ),
        (
            "Canvas Utility Tote",
            "canvas-utility-tote",
            "Heavyweight cotton canvas with two interior pockets and a long shoulder strap.",
            4_800_i64,
            12_i64,
            Some("https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=900&q=80"),
        ),
        (
            "Brass Key Clip",
            "brass-key-clip",
            "A solid brass clip that keeps keys and transit cards together.",
            1_200_i64,
            60_i64,
            Some("https://images.unsplash.com/photo-1582139329536-e7284fece509?auto=format&fit=crop&w=900&q=80"),
        ),
        (
            "Wool Blend Socks",
            "wool-blend-socks",
            "Ribbed crew socks for cold floors and long walks.",
            1_600_i64,
            24_i64,
            None,
        ),
        (
            "Desk Brush",
            "desk-brush",
            "A compact horsehair brush for keyboards, cameras, and crumbs.",
            2_000_i64,
            15_i64,
            Some("https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=900&q=80"),
        ),
    ];

    for (name, slug, description, price_cents, stock, image_url) in products {
        create!(Product {
            name: name.to_owned(),
            slug: slug.to_owned(),
            description: description.to_owned(),
            price_cents,
            stock,
            image_url: image_url.map(str::to_owned),
        })
        .await?;
    }

    Ok(())
}
```

### `database/seeders/mod.rs`

Keep the existing default seeder and add:

```rust
mod store;
pub use store::store;
```

Run it explicitly:

```bash
laravel db:seed store
```

---

## 6. Frontend

### `resources/js/lib/money.ts`

```ts
export function money(cents: number): string {
    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
    }).format(cents / 100);
}
```

### `resources/js/components/StoreLayout.tsx`

```tsx
import { Link, usePage } from "@inertiajs/react";
import type { ReactNode } from "react";

type Flash = {
    toast?: unknown;
    error?: unknown;
};

export default function StoreLayout({ children }: { children: ReactNode }) {
    const page = usePage();
    const flash = (page.flash ?? {}) as Flash;

    const toast = typeof flash.toast === "string" ? flash.toast : null;
    const error = typeof flash.error === "string" ? flash.error : null;

    return (
        <div className="min-h-screen bg-stone-50 text-stone-900">
            <header className="border-b border-stone-200 bg-white">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
                    <Link href="/" className="text-lg font-semibold tracking-tight">
                        Crate &amp; Cargo
                    </Link>

                    <nav className="flex items-center gap-5 text-sm font-medium">
                        <Link href="/" className="hover:underline">
                            Shop
                        </Link>
                        <Link href="/cart" className="hover:underline">
                            Cart
                        </Link>
                    </nav>
                </div>
            </header>

            {toast && (
                <div
                    role="status"
                    className="mx-auto mt-4 max-w-5xl rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                >
                    {toast}
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="mx-auto mt-4 max-w-5xl rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
                >
                    {error}
                </div>
            )}

            <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        </div>
    );
}
```

### `resources/js/pages/Store/Index.tsx`

```tsx
import { Head, Link } from "@inertiajs/react";

import StoreLayout from "../../components/StoreLayout";
import { money } from "../../lib/money";

type Product = {
    id: number;
    name: string;
    slug: string;
    description: string;
    price_cents: number;
    stock: number;
    image_url: string | null;
};

export default function Index({ products }: { products: Product[] }) {
    return (
        <StoreLayout>
            <Head title="Shop" />

            <section className="mb-8">
                <p className="text-sm font-medium uppercase tracking-[0.2em] text-stone-500">
                    Small-batch goods
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                    Useful things for desks, bags, and long walks.
                </h1>
                <p className="mt-3 max-w-2xl text-stone-600">
                    This is a Laravel Rust POC: Inertia pages, typed models, a session
                    cart, and a checkout that writes orders and order items.
                </p>
            </section>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((product) => (
                    <article
                        key={product.id}
                        className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm"
                    >
                        {product.image_url ? (
                            <img
                                src={product.image_url}
                                alt={product.name}
                                className="h-48 w-full object-cover"
                            />
                        ) : (
                            <div className="flex h-48 items-center justify-center bg-stone-100 text-sm text-stone-500">
                                No image
                            </div>
                        )}

                        <div className="space-y-3 p-4">
                            <div>
                                <h2 className="font-semibold">
                                    <Link href={`/products/${product.id}`} className="hover:underline">
                                        {product.name}
                                    </Link>
                                </h2>
                                <p className="mt-1 line-clamp-2 text-sm text-stone-600">
                                    {product.description}
                                </p>
                            </div>

                            <div className="flex items-center justify-between">
                                <span className="font-semibold">{money(product.price_cents)}</span>
                                <span className="text-xs text-stone-500">
                                    {product.stock > 0 ? `${product.stock} in stock` : "Sold out"}
                                </span>
                            </div>

                            {product.stock > 0 ? (
                                <Link
                                    href={`/cart/items/${product.id}`}
                                    method="post"
                                    as="button"
                                    className="w-full rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-700"
                                >
                                    Add to cart
                                </Link>
                            ) : (
                                <span className="block w-full rounded-lg bg-stone-100 px-3 py-2 text-center text-sm text-stone-500">
                                    Sold out
                                </span>
                            )}
                        </div>
                    </article>
                ))}
            </div>
        </StoreLayout>
    );
}
```

### `resources/js/pages/Store/Show.tsx`

```tsx
import { Head, Link } from "@inertiajs/react";

import StoreLayout from "../../components/StoreLayout";
import { money } from "../../lib/money";

type Product = {
    id: number;
    name: string;
    description: string;
    price_cents: number;
    stock: number;
    image_url: string | null;
};

export default function Show({ product }: { product: Product }) {
    return (
        <StoreLayout>
            <Head title={product.name} />

            <Link href="/" className="text-sm text-stone-500 hover:underline">
                ← Back to shop
            </Link>

            <article className="mt-6 grid gap-8 md:grid-cols-2">
                <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                    {product.image_url ? (
                        <img
                            src={product.image_url}
                            alt={product.name}
                            className="h-full max-h-[480px] w-full object-cover"
                        />
                    ) : (
                        <div className="flex aspect-square items-center justify-center bg-stone-100 text-sm text-stone-500">
                            No image
                        </div>
                    )}
                </div>

                <div className="space-y-5">
                    <div>
                        <h1 className="text-3xl font-semibold tracking-tight">{product.name}</h1>
                        <p className="mt-3 text-stone-600">{product.description}</p>
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="text-2xl font-semibold">
                            {money(product.price_cents)}
                        </span>
                        <span className="text-sm text-stone-500">
                            {product.stock > 0 ? `${product.stock} in stock` : "Sold out"}
                        </span>
                    </div>

                    {product.stock > 0 ? (
                        <Link
                            href={`/cart/items/${product.id}`}
                            method="post"
                            as="button"
                            className="inline-flex rounded-lg bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700"
                        >
                            Add to cart
                        </Link>
                    ) : (
                        <span className="inline-flex rounded-lg bg-stone-100 px-5 py-3 text-sm text-stone-500">
                            Sold out
                        </span>
                    )}
                </div>
            </article>
        </StoreLayout>
    );
}
```

### `resources/js/pages/Store/Cart.tsx`

```tsx
import { Head, Link, useForm } from "@inertiajs/react";

import StoreLayout from "../../components/StoreLayout";
import { money } from "../../lib/money";

type CartLine = {
    product_id: number;
    name: string;
    price_cents: number;
    quantity: number;
    image_url: string | null;
};

function QuantityForm({ productId, quantity }: { productId: number; quantity: number }) {
    const { data, setData, post, processing, errors } = useForm({ quantity });

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                post(`/cart/items/${productId}/update`, { preserveScroll: true });
            }}
            className="flex items-center gap-2"
        >
            <input
                type="number"
                min="1"
                max="99"
                value={data.quantity}
                onChange={(event) => setData("quantity", Number(event.target.value))}
                className="w-20 rounded-lg border border-stone-300 px-2 py-1 text-sm"
                aria-label="Quantity"
            />
            <button
                type="submit"
                disabled={processing}
                className="rounded-lg border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100 disabled:opacity-50"
            >
                Update
            </button>
            {errors.quantity && <span className="text-xs text-red-600">{errors.quantity}</span>}
        </form>
    );
}

export default function Cart({ cart, subtotal }: { cart: CartLine[]; subtotal: number }) {
    const { data, setData, post, processing, errors } = useForm({
        customer_name: "",
        customer_email: "",
    });

    function checkout(event: React.FormEvent) {
        event.preventDefault();
        post("/checkout");
    }

    return (
        <StoreLayout>
            <Head title="Cart" />

            <h1 className="text-3xl font-semibold tracking-tight">Your cart</h1>

            {cart.length === 0 ? (
                <div className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center">
                    <p className="text-stone-600">Your cart is empty.</p>
                    <Link
                        href="/"
                        className="mt-4 inline-flex rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700"
                    >
                        Browse products
                    </Link>
                </div>
            ) : (
                <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
                    <section className="space-y-4">
                        {cart.map((line) => (
                            <article
                                key={line.product_id}
                                className="flex gap-4 rounded-xl border border-stone-200 bg-white p-4"
                            >
                                {line.image_url ? (
                                    <img
                                        src={line.image_url}
                                        alt={line.name}
                                        className="h-20 w-20 rounded-lg object-cover"
                                    />
                                ) : (
                                    <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-stone-100 text-xs text-stone-500">
                                        No image
                                    </div>
                                )}

                                <div className="flex-1 space-y-2">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <Link
                                                href={`/products/${line.product_id}`}
                                                className="font-medium hover:underline"
                                            >
                                                {line.name}
                                            </Link>
                                            <p className="text-sm text-stone-500">
                                                {money(line.price_cents)} each
                                            </p>
                                        </div>

                                        <Link
                                            href={`/cart/items/${line.product_id}/remove`}
                                            method="post"
                                            as="button"
                                            className="text-sm text-red-600 hover:underline"
                                        >
                                            Remove
                                        </Link>
                                    </div>

                                    <div className="flex items-center justify-between">
                                        <QuantityForm
                                            productId={line.product_id}
                                            quantity={line.quantity}
                                        />
                                        <span className="font-semibold">
                                            {money(line.price_cents * line.quantity)}
                                        </span>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </section>

                    <aside className="h-fit rounded-xl border border-stone-200 bg-white p-5">
                        <h2 className="text-lg font-semibold">Checkout</h2>

                        <div className="mt-4 flex items-center justify-between border-b border-stone-200 pb-4">
                            <span className="text-stone-600">Subtotal</span>
                            <span className="text-lg font-semibold">{money(subtotal)}</span>
                        </div>

                        <form onSubmit={checkout} className="mt-4 space-y-4">
                            <div>
                                <label className="block text-sm font-medium" htmlFor="customer_name">
                                    Name
                                </label>
                                <input
                                    id="customer_name"
                                    type="text"
                                    value={data.customer_name}
                                    onChange={(event) =>
                                        setData("customer_name", event.target.value)
                                    }
                                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                                    autoComplete="name"
                                />
                                {errors.customer_name && (
                                    <p className="mt-1 text-xs text-red-600">
                                        {errors.customer_name}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label className="block text-sm font-medium" htmlFor="customer_email">
                                    Email
                                </label>
                                <input
                                    id="customer_email"
                                    type="email"
                                    value={data.customer_email}
                                    onChange={(event) =>
                                        setData("customer_email", event.target.value)
                                    }
                                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                                    autoComplete="email"
                                />
                                {errors.customer_email && (
                                    <p className="mt-1 text-xs text-red-600">
                                        {errors.customer_email}
                                    </p>
                                )}
                            </div>

                            <button
                                type="submit"
                                disabled={processing}
                                className="w-full rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                            >
                                {processing ? "Placing order..." : "Place order"}
                            </button>

                            <p className="text-xs text-stone-500">
                                POC only: no payment is collected and stock is not decremented.
                            </p>
                        </form>
                    </aside>
                </div>
            )}
        </StoreLayout>
    );
}
```

### `resources/js/pages/Store/Order.tsx`

```tsx
import { Head, Link } from "@inertiajs/react";

import StoreLayout from "../../components/StoreLayout";
import { money } from "../../lib/money";

type Order = {
    id: number;
    customer_name: string;
    customer_email: string;
    total_cents: number;
    status: string;
};

type OrderItem = {
    id: number;
    product_name: string;
    unit_price_cents: number;
    quantity: number;
    line_total_cents: number;
};

export default function Order({
    order,
    items,
}: {
    order: Order;
    items: OrderItem[];
}) {
    return (
        <StoreLayout>
            <Head title={`Order #${order.id}`} />

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6">
                <p className="text-sm font-medium text-emerald-800">Order confirmed</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">
                    Order #{order.id}
                </h1>
                <p className="mt-2 text-emerald-900">
                    Thanks, {order.customer_name}. This POC stored the order and its line
                    items in the database.
                </p>
            </div>

            <section className="mt-8 overflow-hidden rounded-xl border border-stone-200 bg-white">
                <div className="border-b border-stone-200 p-5">
                    <h2 className="font-semibold">Items</h2>
                </div>

                <ul className="divide-y divide-stone-200">
                    {items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-4 p-5">
                            <div>
                                <p className="font-medium">{item.product_name}</p>
                                <p className="text-sm text-stone-500">
                                    {item.quantity} × {money(item.unit_price_cents)}
                                </p>
                            </div>
                            <span className="font-semibold">{money(item.line_total_cents)}</span>
                        </li>
                    ))}
                </ul>

                <div className="flex items-center justify-between border-t border-stone-200 p-5">
                    <span className="text-stone-600">Total</span>
                    <span className="text-lg font-semibold">{money(order.total_cents)}</span>
                </div>
            </section>

            <div className="mt-6 flex gap-3">
                <Link
                    href="/"
                    className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700"
                >
                    Continue shopping
                </Link>
                <Link
                    href="/cart"
                    className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-100"
                >
                    View cart
                </Link>
            </div>
        </StoreLayout>
    );
}
```

---

## 7. Run it

```bash
laravel new crate-and-cargo --rust
cd crate-and-cargo

# overlay the files above, then:
laravel key:generate
laravel migrate
laravel db:seed store
npm install
laravel dev
```

Open the URL printed by `laravel dev`.

### First verification checklist

1. `cargo check` passes before running `laravel dev`.
2. `GET /` renders seeded products.
3. “Add to cart” updates the cart without a full page reload.
4. Cart quantity update returns a 422 on `0` or `100`.
5. Checkout with a blank name/email returns validation errors under the fields.
6. A valid checkout redirects to `/orders/{id}` and shows the order and line items.
7. Refreshing `/orders/{id}` still works; the order is in the database.
8. The cart is empty after checkout.

### Important POC caveats

- This is written against the **Laravel Rust 0.x beta APIs**; the biggest API-drift risks are the exact `#[laravel::input]` macro shape and route-model-binding signatures.
- The POC **does not decrement stock**. The stock check is advisory only, and concurrent checkouts can oversell. A production version needs a database transaction or a stock-reservation workflow.
- The POC uses the starter’s default database configuration. If the starter is PostgreSQL-backed, keep PostgreSQL; switching to SQLite requires changing the Cargo database feature and `.env`, as documented in the database guide.
- There is **no authentication**, so order confirmation URLs are guessable. That is acceptable for a POC but not for production.
