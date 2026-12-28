import { expect, test, type Page } from '@playwright/test';

/**
 * The interaction races the audits found only in a real browser. These specs
 * exist so none of them can ever quietly come back.
 */

async function openDrawerWithItem(page: Page, productName: string) {
    await page.goto('/');
    await page
        .locator('#goods')
        .getByRole('button', { name: `Add ${productName} to crate` })
        .click();
    await page
        .locator('#toasts > div')
        .filter({ hasText: 'added to your cart' })
        .last()
        .getByRole('button', { name: 'View crate' })
        .click();
    await expect(page.getByRole('dialog')).toBeVisible();
}

test('identical toasts always re-announce', async ({ page }) => {
    await page.goto('/');

    await page.locator('#goods').getByRole('button', { name: 'Add Enamel Camp Mug to crate' }).click();
    await page.locator('#toasts > div').filter({ hasText: 'Enamel Camp Mug added to your cart.' }).last().waitFor();

    // The exact same product again: an identical message must still appear.
    await page.locator('#goods').getByRole('button', { name: 'Add Enamel Camp Mug to crate' }).click();
    const same = page.locator('#toasts > div').filter({ hasText: 'Enamel Camp Mug added to your cart.' });
    await expect(same).toHaveCount(2);
});

test('a typed quantity submits exactly once when blur races the debounce', async ({ page }) => {
    await openDrawerWithItem(page, 'Enamel Camp Mug');

    const updates: string[] = [];
    page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().includes('/update')) {
            updates.push(request.url());
        }
    });

    const input = page.getByRole('dialog').getByLabel('Quantity of Enamel Camp Mug');
    await input.fill('3');
    // Blur before the 500 ms debounce fires: the apply path must cancel the
    // timer and submit once — never twice.
    await input.blur();

    await expect.poll(() => updates.length, { timeout: 5_000 }).toBe(1);

    // And after the debounce window: still one.
    await page.waitForTimeout(700);
    expect(updates.length).toBe(1);
});

test('the increase button keeps keyboard focus instead of disabling at the cap', async ({ page }) => {
    await openDrawerWithItem(page, 'Enamel Camp Mug');

    const increase = page.getByRole('dialog').getByRole('button', { name: 'Increase Enamel Camp Mug' });

    // A disabled control drops focus to <body>; aria-disabled must not.
    await increase.focus();
    for (let i = 0; i < 20; i += 1) {
        await increase.press('Enter');
        await page.waitForTimeout(250);
    }

    await expect(increase).toBeFocused();
    // The DOM attribute stays aria-disabled — never `disabled`.
    const disabled = await increase.getAttribute('disabled');
    expect(disabled).toBeNull();
});
