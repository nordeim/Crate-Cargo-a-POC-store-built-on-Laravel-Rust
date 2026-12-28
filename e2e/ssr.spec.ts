import { expect, test } from '@playwright/test';

/**
 * The server-rendering gate. Crawlers and link previews read the raw HTML
 * before any JavaScript runs, so these specs fetch pages with JavaScript
 * DISABLED — if the SSR server dies, the framework silently falls back to
 * client rendering and these tests are what catch it.
 */

test.use({ javaScriptEnabled: false });

test('the catalog is server-rendered with its head metadata', async ({ request }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);

    const html = await response.text();

    // Server-rendered body: the hero headline exists before any JS runs.
    expect(html).toContain('data-server-rendered');
    expect(html).toContain('Packed');
    expect(html).toContain('to last');
    expect(html).toContain('The goods');

    // Server-rendered head: title, description and social tags.
    expect(html).toMatch(/<title[^>]*>The goods · Crate &amp; Cargo<\/title>/);
    expect(html).toContain('name="description"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('name="twitter:card"');
});

test('product pages are server-rendered with Product structured data', async ({ request }) => {
    const response = await request.get('/products/enamel-camp-mug');
    expect(response.status()).toBe(200);

    const html = await response.text();

    // Server-rendered body: the product's own copy arrives in the HTML.
    expect(html).toContain('data-server-rendered');
    expect(html).toContain('Enamel Camp Mug');

    // Head: the product's title, canonical URL and Open Graph image.
    expect(html).toMatch(/<title[^>]*>Enamel Camp Mug · Crate &amp; Cargo<\/title>/);
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('property="og:image"');

    // Rich-result structured data: Product + Offer with price and stock.
    expect(html).toContain('"@type":"Product"');
    expect(html).toContain('"@type":"Offer"');
    expect(html).toContain('"price":24');
    expect(html).toMatch(/"availability":"[^"]*InStock"/);
});

test('a sold-out product advertises OutOfStock in its structured data', async ({ request }) => {
    const response = await request.get('/products/desk-brush');
    expect(response.status()).toBe(200);

    const html = await response.text();
    expect(html).toMatch(/"availability":"[^"]*OutOfStock"/);
});

test('error pages carry noindex and an honest 404 title', async ({ request }) => {
    const response = await request.get('/no-such-crate');
    expect(response.status()).toBe(404);

    const html = await response.text();
    expect(html).toMatch(/<title[^>]*>Not Found · Crate &amp; Cargo<\/title>/);
    expect(html).toContain('name="robots"');
    expect(html).toMatch(/content="noindex/);
});
