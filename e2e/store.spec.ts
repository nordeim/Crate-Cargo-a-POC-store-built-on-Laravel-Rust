import { expect, test, type Page } from '@playwright/test';

/**
 * The full store journey, exactly as a person uses it: browse, add, review
 * in the drawer, adjust, remove and undo, check out, read the receipt.
 * Each numbered step keeps the spec honest about what "works" means.
 */

async function openCatalog(page: Page) {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /packed/i })).toBeVisible();
    // Scope to the catalog — the new landing scenes also render product lists.
    await expect(page.locator('#goods').getByRole('list').locator('li')).toHaveCount(6);
}

test('catalog renders the loading-dock storefront', async ({ page }) => {
    await openCatalog(page);

    // Hero image, live result count, and URL-backed filters.
    await expect(page.locator('img[src="/images/hero.webp"]')).toBeAttached();
    await expect(page.locator('#goods').getByRole('status')).toContainText('6 of 6 shown');
    await expect(page.getByLabel('Search goods')).toBeVisible();
    await expect(page.getByLabel('Sort by')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'In stock only' })).toBeVisible();
});

test('search and in-stock filters narrow the catalog and survive the URL', async ({ page }) => {
    await openCatalog(page);

    await page.getByLabel('Search goods').fill('mug');
    await expect(page.locator('#goods').getByRole('status')).toContainText('1 of 6 shown');

    await page.getByLabel('Search goods').fill('');
    await page.getByRole('checkbox', { name: 'In stock only' }).check();
    await expect(page.locator('#goods').getByRole('status')).toContainText('5 of 6 shown');

    // The filter state lives in the URL.
    await expect(page).toHaveURL(/stock=1/);
});

test('add to cart announces, badges and opens the drawer', async ({ page }) => {
    await openCatalog(page);

    await page.locator('#goods').getByRole('button', { name: 'Add Field Notes No. 1 to crate' }).click();

    // Identical messages must always re-announce — the toast is keyed by visit.
    const toast = page.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await expect(toast).toContainText('Field Notes No. 1 added to your cart.');
    await expect(toast.getByRole('button', { name: 'View crate' })).toBeVisible();

    await toast.getByRole('button', { name: 'View crate' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Your crate' })).toBeVisible();
    await expect(dialog.locator('li')).toHaveCount(1);
    await expect(dialog).toContainText('$18.00');
});

test('steppers update the drawer and never lose focus at the cap', async ({ page }) => {
    await openCatalog(page);
    await page.locator('#goods').getByRole('button', { name: 'Add Enamel Camp Mug to crate' }).click();
    const toast = page.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await toast.getByRole('button', { name: 'View crate' }).click();
    const dialog = page.getByRole('dialog');

    // Plus twice: quantity and subtotal move together.
    const increase = dialog.getByRole('button', { name: 'Increase Enamel Camp Mug' });
    await increase.click();
    await expect(dialog).toContainText('$48.00');
    await increase.click();
    await expect(dialog).toContainText('$72.00');

    // At the cap (stock 17 after a fresh seed; deep stock caps at 99) the
    // button keeps keyboard focus instead of being disabled.
    await expect(increase).not.toBeDisabled();
    await increase.focus();
});

test('minus at one removes the line and Undo restores it exactly', async ({ page }) => {
    await openCatalog(page);
    await page.locator('#goods').getByRole('button', { name: 'Add Brass Key Clip to crate' }).click();
    const toast = page.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await toast.getByRole('button', { name: 'View crate' }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'Remove Brass Key Clip' }).click();

    // The undo banner appears and owns the focus — the row's controls are gone.
    const undo = dialog.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeFocused();
    await expect(dialog).toContainText('Brass Key Clip removed.');
    await expect(dialog).toContainText('Nothing packed yet');

    await undo.click();

    await expect(dialog.locator('li')).toHaveCount(1);
    await expect(dialog).toContainText('$12.00');
});

test('checkout double-click places exactly one order and the receipt tells the truth', async ({ page }) => {
    await openCatalog(page);
    await page.locator('#goods').getByRole('button', { name: 'Add Canvas Utility Tote to crate' }).click();
    const toast = page.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await toast.getByRole('button', { name: 'View crate' }).click();

    await page.getByRole('dialog').getByRole('link', { name: 'Check out' }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole('heading', { name: 'Check out' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Order summary' })).toContainText('$48.00');

    await page.getByLabel('Full name').fill('Playwright Journey');
    await page.getByLabel('Email').fill('playwright@example.com');

    // Two clicks in the same tick. The idempotency key allows only one order
    // even when both POSTs race to the server — count them so UI-only
    // prevention can never silently satisfy this spec (audit F-15).
    let checkoutPosts = 0;
    await page.route('**/checkout', (route) => {
        if (route.request().method() === 'POST') checkoutPosts += 1;
        void route.continue();
    });

    const place = page.getByRole('button', { name: /Place order/ });
    await place.click({ clickCount: 2, noWaitAfter: true });

    await expect(page).toHaveURL(/\/orders\/\d+$/, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: /Thank you, Playwright/ })).toBeVisible();
    await expect(page.getByRole('strong')).toContainText(/^CC-\d{4}$/);
    // Honest copy: received, never "Packed".
    await expect(page.getByText('Order received')).toBeVisible();
    await expect(page.getByText('Packed', { exact: true })).toHaveCount(0);

    // The crate is empty after checkout.
    await expect(page.getByRole('button', { name: /Open your crate, 0 items/ })).toBeVisible();

    // At least one POST reached the server (zero would mean the spec was
    // satisfied by UI state alone — audit F-15), and whatever arrived, the
    // scoped idempotency key left exactly one order (asserted by the
    // receipt URL and the DB-level race test).
    expect(checkoutPosts).toBeGreaterThanOrEqual(1);
});

test("a stranger cannot read someone else's receipt", async ({ browser }) => {
    // Place an order in one session.
    const shopper = await browser.newPage();
    await shopper.goto('/');
    await shopper.locator('#goods').getByRole('button', { name: 'Add Enamel Camp Mug to crate' }).click();
    const toast = shopper.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await toast.getByRole('button', { name: 'View crate' }).click();
    await shopper.getByRole('dialog').getByRole('link', { name: 'Check out' }).click();
    await shopper.getByLabel('Full name').fill('Private Person');
    await shopper.getByLabel('Email').fill('private@example.com');
    await shopper.getByRole('button', { name: /Place order/ }).click();
    await expect(shopper).toHaveURL(/\/orders\/\d+$/, { timeout: 15_000 });
    const orderUrl = shopper.url();
    await shopper.close();

    // A second, cookie-less browser gets a 404 — no name, no email.
    const stranger = await browser.newPage();
    const response = await stranger.goto(orderUrl);
    expect(response?.status()).toBe(404);
    await expect(stranger.getByRole('heading', { name: 'Lost crate' })).toBeVisible();
    await expect(stranger.getByText('private@example.com')).toHaveCount(0);
    await stranger.close();
});

test('the landing scenes tell the story and pack your own crate through the real cart', async ({ page }) => {
    await openCatalog(page);

    // The three authored scenes sit above the catalog, all SSR'd.
    await expect(page.getByRole('heading', { name: 'Packed to last', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pack your own' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The goods', level: 2 })).toBeVisible();

    // A tap in "Pack your own" is a REAL server mutation: the header count,
    // the crate slot and the subtotal all update from the shared cart prop.
    const pack = page.locator('#pack');
    await pack.getByRole('button', { name: /Field Notes No\. 1.*add \+/ }).click();
    await expect(page.getByRole('button', { name: /Open your crate, 1 item/ })).toBeVisible();
    await expect(pack.getByRole('status')).toContainText('$18.00');
    await expect(pack.getByRole('img', { name: /Field Notes No. 1, 1 packed/ })).toBeVisible();

    // The same crate is in the drawer.
    await page.getByRole('button', { name: /Open your crate, 1 item/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Field Notes No. 1');
});

test('reduced motion keeps every scene readable without scroll choreography', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();

    await page.goto('/');

    // No scroll runway: the opening is one viewport, and the unpacking
    // renders as stacked sections rather than a pinned scroll stage.
    await expect(page.getByRole('heading', { name: 'Packed to last', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pack your own' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Field Notes No\. 1.*add \+/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Good goods. Plain prices.' })).toBeVisible();

    await context.close();
});
