use laravel::db::seeder;
use laravel::model::create;

use crate::models::Product;

#[seeder(without_events)]
pub async fn store() -> laravel::Result<()> {
    if Product::query().exists().await? {
        return Ok(());
    }

    create!([
        Product {
            name: "Field Notes No. 1",
            slug: "field-notes-no-1",
            description: "Pocket-sized ruled notebook with a sturdy board cover and 64 pages of warm white paper. Built for lists, sketches, and the things you do not want to forget.",
            price_cents: 1800,
            stock: 40,
            image_url: "/images/products/field-notes-no-1.webp",
        },
        Product {
            name: "Enamel Camp Mug",
            slug: "enamel-camp-mug",
            description: "A twelve-ounce enamel mug with a rolled rim and a speckled finish. At home on a camp stove, a desk, or a windowsill.",
            price_cents: 2400,
            stock: 18,
            image_url: "/images/products/enamel-camp-mug.webp",
        },
        Product {
            name: "Canvas Utility Tote",
            slug: "canvas-utility-tote",
            description: "Heavyweight cotton canvas tote with bar-tacked handles and a wide gusset. Holds a week of errands without complaint.",
            price_cents: 4800,
            stock: 12,
            image_url: "/images/products/canvas-utility-tote.webp",
        },
        Product {
            name: "Brass Key Clip",
            slug: "brass-key-clip",
            description: "A solid brass snap clip on a short leather loop. Keeps keys and tools together and ages honestly.",
            price_cents: 1200,
            stock: 60,
            image_url: "/images/products/brass-key-clip.webp",
        },
        Product {
            name: "Wool Blend Socks",
            slug: "wool-blend-socks",
            description: "A ribbed crew sock in a warm wool blend with a cushioned footbed. Sized to fit most.",
            price_cents: 1600,
            stock: 24,
            image_url: Some("/images/products/wool-blend-socks.webp".to_owned()),
        },
        Product {
            name: "Desk Brush",
            slug: "desk-brush",
            description: "A compact horsehair brush with a beechwood handle for sweeping crumbs and dust from a work surface.",
            price_cents: 2000,
            stock: 0,
            image_url: "/images/products/desk-brush.webp",
        },
    ])
    .await?;

    Ok(())
}
