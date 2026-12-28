import { defineConfig, devices } from '@playwright/test';

/**
 * The E2E suite runs against a real backend serving production assets:
 * CI boots the release binary against a fresh PostgreSQL; locally, point
 * PLAYWRIGHT_BASE_URL at a running instance (the container by default).
 */
export default defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    retries: 1,
    workers: 1,
    fullyParallel: false,
    reporter: [['list']],
    use: {
        baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8008',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        // The app is a single demo storefront: one worker, one user pool.
        actionTimeout: 10_000,
    },
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],
});
