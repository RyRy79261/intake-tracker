import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { defineConfig, devices } from '@playwright/test';

// Populate Playwright's own process.env from .env.development.local / .env.local
// using Next.js' loader (same priority order). Required so:
//   1. globalSetup can read NEON_AUTH_TEST_EMAIL / NEON_AUTH_TEST_PASSWORD.
//   2. webServer.env below resolves to real values instead of "", which would
//      otherwise override Next.js' own dotenv load in the child `pnpm dev`.
loadEnvConfig(process.cwd());

// Doctor access: the server writes its emails to this file instead of sending
// them (never on a deployment, see lib/server/care/email.ts), and the specs
// read the links from it. Encrypted fields need a key; any key will do here.
// Set on process.env, so the test workers see the same values as the server.
process.env.CARE_MAIL_CAPTURE_FILE ||= path.join(tmpdir(), `intake-e2e-mail-${process.pid}.jsonl`);
process.env.API_KEY_ENCRYPTION_SECRET ||= randomBytes(32).toString('base64');

/** Specs for desktop mode, or that pick their own viewport per describe. */
const DESKTOP_SPECS = [
  /windows\.spec\.ts$/,
  /a11y\.spec\.ts$/,
  /desktop\.spec\.ts$/,
  /drinks-desktop\.spec\.ts$/,
  /daily-totals\.spec\.ts$/,
  /doctor-access\.spec\.ts$/,
];

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './e2e',
  /* Auth runs as a `setup` project (e2e/auth.setup.ts) so login failures show
     up in the report/trace; the chromium project depends on it below. */
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  ...(process.env.CI ? { workers: 1 } : {}),
  /* Dev server compiles routes on first hit (~20s each); allow headroom */
  timeout: process.env.CI ? 30_000 : 60_000,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:3000',

    /* storageState lives on the chromium project (below), not globally, so the
       setup project itself runs without trying to load the not-yet-written file. */

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',

    /* Block service workers so page.route() mocks work against production builds */
    serviceWorkers: 'block',
  },

  /* Configure projects for major browsers */
  projects: [
    /* Signs in once and writes playwright/.auth/user.json. */
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    /* The app has two shells, so the suite has two projects (both Chromium).
       `phone`: the phone shell (Home as one column of cards, the bottom bar,
       one full-screen window at a time), which the feature specs are written
       against. `desktop`: desktop mode (1024px or more with a mouse): the
       intake modules as free windows, the task strip and the desk band.
       Specs that set their own viewport per describe (windows, a11y) run in
       the desktop project. */
    {
      name: 'phone',
      testIgnore: DESKTOP_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        /* Reuse the authenticated session created by the setup project. */
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'desktop',
      testMatch: DESKTOP_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        storageState: 'playwright/.auth/user.json',
      },
      dependencies: ['setup'],
    },
  ],

  /* Run your local dev server before starting the tests */
  webServer: process.env.CI
    ? {
        command: 'pnpm build && pnpm start',
        url: 'http://localhost:3000',
        reuseExistingServer: false,
        // `pnpm build` alone takes ~90s on the free GitHub runner; 120s left no
        // headroom for `pnpm start` and tipped over under runner contention.
        timeout: 300 * 1000,
        env: {
          DATABASE_URL: process.env.DATABASE_URL ?? '',
          NEON_AUTH_URL: process.env.NEON_AUTH_URL ?? '',
          NEON_AUTH_COOKIE_SECRET: process.env.NEON_AUTH_COOKIE_SECRET ?? '',
          NEON_AUTH_TEST_EMAIL: process.env.NEON_AUTH_TEST_EMAIL ?? '',
          NEON_AUTH_TEST_PASSWORD: process.env.NEON_AUTH_TEST_PASSWORD ?? '',
          ENABLE_E2E_TEST_ROUTES: process.env.ENABLE_E2E_TEST_ROUTES ?? '',
          CARE_MAIL_CAPTURE_FILE: process.env.CARE_MAIL_CAPTURE_FILE,
          API_KEY_ENCRYPTION_SECRET: process.env.API_KEY_ENCRYPTION_SECRET,
        },
      }
    : {
        command: 'pnpm run dev',
        url: 'http://localhost:3000',
        reuseExistingServer: true,
        stdout: 'pipe',
        stderr: 'pipe',
        timeout: 120 * 1000,
        env: {
          DATABASE_URL: process.env.DATABASE_URL ?? '',
          NEON_AUTH_URL: process.env.NEON_AUTH_URL ?? '',
          NEON_AUTH_COOKIE_SECRET: process.env.NEON_AUTH_COOKIE_SECRET ?? '',
          NEON_AUTH_TEST_EMAIL: process.env.NEON_AUTH_TEST_EMAIL ?? '',
          NEON_AUTH_TEST_PASSWORD: process.env.NEON_AUTH_TEST_PASSWORD ?? '',
          ENABLE_E2E_TEST_ROUTES: process.env.ENABLE_E2E_TEST_ROUTES ?? '',
          CARE_MAIL_CAPTURE_FILE: process.env.CARE_MAIL_CAPTURE_FILE,
          API_KEY_ENCRYPTION_SECRET: process.env.API_KEY_ENCRYPTION_SECRET,
        },
      },
});
