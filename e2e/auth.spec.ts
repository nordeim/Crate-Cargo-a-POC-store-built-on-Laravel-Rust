import { expect, test, type Page } from '@playwright/test';

/**
 * The account journey: register, see the header acknowledge you, place an
 * order that lands in your history, sign out, sign back in — and a guest
 * cart must follow the person through the login.
 */

const PASSWORD = 'correct-horse-battery';

/** A fresh email per test: every journey registers its own account. */
function uniqueEmail(): string {
    return `auth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

async function register(page: Page, email: string) {
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Auth Journey');
    await page.getByLabel('Email', { exact: false }).first().fill(email);
    await page.getByLabel('Password', { exact: false }).first().fill(PASSWORD);
    await page.getByLabel('Confirm password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/$/);
}

test('registration signs the new account in', async ({ page }) => {
    const email = uniqueEmail();
    await register(page, email);

    await expect(page.getByRole('navigation').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
});

test('order history lists the orders this account placed', async ({ page }) => {
    const email = uniqueEmail();
    await register(page, email);

    // Place one order while signed in.
    await page.locator('#goods').getByRole('button', { name: 'Add Enamel Camp Mug to crate' }).click();
    const toast = page.locator('#toasts > div').filter({ hasText: 'added to your cart' }).last();
    await toast.getByRole('button', { name: 'View crate' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Check out' }).click();

    // The checkout prefills from the account and says the order is saved.
    await expect(page.getByLabel('Full name')).toHaveValue('Auth Journey');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByText('saved to your account')).toBeVisible();

    await page.getByRole('button', { name: /Place order/ }).click();
    await expect(page).toHaveURL(/\/orders\/\d+$/, { timeout: 15_000 });
    await expect(page.getByText('saved to your account — find it any time under Orders')).toBeVisible();

    // History lists it; the receipt opens from there.
    await page.getByRole('navigation').getByRole('link', { name: 'Orders', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your orders' })).toBeVisible();
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    const row = page.getByRole('link', { name: /^CC-/ });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page).toHaveURL(/\/orders\/\d+$/);
});

test('sign out clears the account; wrong password shows a field error', async ({ page }) => {
    const email = uniqueEmail();
    await register(page, email);

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

    await page.getByLabel('Email', { exact: false }).first().fill(email);
    await page.getByLabel('Password', { exact: false }).first().fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('alert').first()).toContainText(/credentials|match/i);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

    // Right password lands back on the catalog, signed in.
    await page.getByLabel('Password', { exact: false }).first().fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('a filled guest cart follows the person through login', async ({ page }) => {
    // Create the account once, then leave it — this journey starts as a guest.
    const email = uniqueEmail();
    await register(page, email);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

    // Guest fills the crate.
    await page.goto('/');
    await page.locator('#goods').getByRole('button', { name: 'Add Field Notes No. 1 to crate' }).click();
    await page
        .locator('#toasts > div')
        .filter({ hasText: 'added to your cart' })
        .last()
        .getByRole('button', { name: 'View crate' })
        .click();
    await expect(page.getByRole('dialog')).toContainText('$18.00');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

    // Sign in: the session regenerates, the cart must survive it.
    await page.getByRole('link', { name: 'Sign in' }).click();
    await page.getByLabel('Email', { exact: false }).first().fill(email);
    await page.getByLabel('Password', { exact: false }).first().fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/$/);

    await expect(page.getByRole('button', { name: /Open your crate, 1 item/ })).toBeVisible();

    // And the line is the guest's line, not an empty crate.
    await page.getByRole('button', { name: /Open your crate, 1 item/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Field Notes No. 1');
    await expect(page.getByRole('dialog')).toContainText('$18.00');
});

test('guests hitting order history are sent to the login page', async ({ page }) => {
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});
