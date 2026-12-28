import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * An automated accessibility floor on the key pages: no moderate, serious or
 * critical axe violations — moderate findings can still map to WCAG AA, so
 * they belong in the gate, not under it. This is a smoke check, not a
 * substitute for manual screen-reader passes (documented in the README).
 */
const PAGES = ['/', '/cart', '/checkout', '/login', '/register'];
const GATE = ['moderate', 'serious', 'critical'];

async function assertNoGateViolations(page: import('@playwright/test').Page, label: string) {
    // Staggered entry animations run at partial opacity; axe would
    // sample blended (failing) colors mid-flight. Let them finish.
    await page.waitForTimeout(1_500);
    const results = await new AxeBuilder({ page }).analyze();

    const gated = results.violations.filter((violation) => GATE.includes(violation.impact ?? ''));

    expect(
        gated.map((violation) => `${violation.id}: ${violation.help}`),
        `${label}: ${JSON.stringify(
            gated.map((v) => v.nodes.length),
            null,
            2,
        )}`,
    ).toEqual([]);
}

for (const path of PAGES) {
    test(`axe: ${path} has no gated violations`, async ({ page }) => {
        await page.goto(path);
        await assertNoGateViolations(page, path);
    });
}

test('axe: the open crate drawer has no gated violations', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Open your crate/ }).click();
    await assertNoGateViolations(page, 'open drawer');
});

test('axe: the landing scenes have no gated violations', async ({ page }) => {
    await page.goto('/');
    await page.locator('#pack').scrollIntoViewIfNeeded();
    await assertNoGateViolations(page, 'pack your own scene');
});
