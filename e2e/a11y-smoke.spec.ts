import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * An automated accessibility floor on the key pages: no serious or critical
 * axe violations. This is a smoke check, not a substitute for manual
 * screen-reader passes (documented in the README).
 */
const PAGES = ['/', '/cart', '/checkout', '/login', '/register'];

for (const path of PAGES) {
    test(`axe: ${path} has no serious violations`, async ({ page }) => {
        await page.goto(path);
        // Staggered entry animations run at partial opacity; axe would
        // sample blended (failing) colors mid-flight. Let them finish.
        await page.waitForTimeout(1_500);
        const results = await new AxeBuilder({ page }).analyze();

        const serious = results.violations.filter((violation) =>
            ['serious', 'critical'].includes(violation.impact ?? ''),
        );

        expect(
            serious.map((violation) => `${violation.id}: ${violation.help}`),
            `${path}: ${JSON.stringify(
                serious.map((v) => v.nodes.length),
                null,
                2,
            )}`,
        ).toEqual([]);
    });
}
