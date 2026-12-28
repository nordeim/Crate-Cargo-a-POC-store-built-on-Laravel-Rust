use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

#[model(route_key = "slug")]
pub struct Product {
    pub id: u64,
    pub name: String,
    pub slug: String,
    pub description: String,
    pub price_cents: i64,
    pub stock: u32,
    pub image_url: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(Product)]
pub struct ProductFactory;

impl ProductFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Product> {
        let slug = fake.unique().slug();
        let image_url = format!("/images/products/{slug}.webp");

        create!(Product {
            name: fake.unique().name(),
            slug,
            description: fake.paragraph(),
            price_cents: fake.number(800_i64..=9000_i64),
            stock: fake.number(1_u32..=50_u32),
            image_url: Some(image_url),
        })
    }

    pub fn out_of_stock(self) -> Self {
        self.state(|product, _| product.stock(0_u32))
    }

    pub fn without_image(self) -> Self {
        self.state(|product, _| product.image_url(None::<String>))
    }
}
