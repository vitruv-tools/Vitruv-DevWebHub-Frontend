import { defineConfig } from '@playwright/test'

// End-to-end tests against a real backend in a throwaway environment (e2e/README.md).
export default defineConfig({
    testDir: 'e2e',
    globalSetup: './e2e/global-setup.ts',
    // One environment for all tests; the tests share its database, so they run one at a time.
    workers: 1,
    fullyParallel: false,
    timeout: 180_000,
    expect: { timeout: 15_000 },
    reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
    outputDir: 'e2e-results',
    use: {
        baseURL: `http://localhost:${process.env.E2E_FRONTEND_PORT ?? 5199}`,
        // An installed browser, so no Playwright browser download is needed.
        channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome',
        viewport: { width: 1400, height: 900 },
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
})
