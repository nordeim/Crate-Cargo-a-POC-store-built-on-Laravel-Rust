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

test('a deep-linked filter renders the filtered view in the SSR HTML', async ({ request }) => {
    // The server parses ?q= into the page props, so the first byte of HTML
    // already shows the filtered catalog — no full-catalog flash before
    // hydration (audit F-13).
    const response = await request.get('/?q=mug');
    expect(response.status()).toBe(200);

    const html = await response.text();

    expect(html).toContain('data-server-rendered');
    // Render-only strings (the add buttons' labels): the mug's tile renders,
    // the notebook's does not. The Inertia JSON payload legitimately carries
    // every product name — it is the RENDERED view that must be filtered.
    // The filters prop is SSR-correct and the catalog section contains only
    // the matching tile (the narrative scenes above it legitimately feature
    // every good).
    expect(html).toContain('"filters":{"query":"mug"');
    // The rendered catalog section starts at its heading and runs to the
    // closing scene; only the mug's tile is in it.
    const catalog = html.slice(html.indexOf('id="goods"'), html.indexOf('Good goods.'));
    expect(catalog).toContain('Add Enamel Camp Mug to crate');
    expect(catalog).not.toContain('Add Field Notes No. 1 to crate');
});

test('every page sends the security headers', async ({ request }) => {
    const response = await request.get('/');
    const headers = response.headers();

    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['strict-transport-security']).toContain('max-age=31536000');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('the sitemap lists the catalog and every product as XML', async ({ request }) => {
    const response = await request.get('/sitemap.xml');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/xml');

    const xml = await response.text();
    expect(xml).toContain('<urlset');
    expect(xml).toContain('/products/enamel-camp-mug');
});

test('private pages stay out of the search index', async ({ request }) => {
    for (const path of ['/login', '/register', '/cart', '/checkout']) {
        const response = await request.get(path);
        const html = await response.text();

        expect(html, `${path} should noindex`).toMatch(/content="noindex/);
    }
});

test('the new landing scenes are fully server-rendered', async ({ request }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);

    const html = await response.text();

    // Crawlers and no-JS visitors see the entire narrative, not an app shell.
    expect(html).toContain('data-server-rendered');
    expect(html).toContain('Packed');
    expect(html).toContain('Pack your own');
    expect(html).toContain('Good goods.');
    expect(html).toContain('Nothing packed yet');
});
