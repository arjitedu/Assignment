import { defineConfig, devices } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as path from 'path';

// Load test environment variables
dotenv.config({ path: path.resolve(__dirname, '.env.test') });

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:8000';

export default defineConfig({
  // Root directory for specs
  testDir: './specs',

  // Run tests in parallel within each file
  fullyParallel: false,

  // Fail on test.only() in CI
  forbidOnly: !!process.env.CI,

  // Retry flaky tests: 2x in CI, 0 locally
  retries: process.env.CI ? 2 : 0,

  // Single worker in CI to avoid DB contention; 2 locally
  workers: process.env.CI ? 1 : 2,

  // Reporters: HTML always, JUnit for CI artifact ingestion, JSON for dashboard
  // RESULTS_FILE env var lets run-ui.sh and run-api.sh write to separate files
  // so they don't overwrite each other.
  reporter: [
    ['html', { outputFolder: '../playwright-report', open: 'never' }],
    ['junit', { outputFile: '../test-results/results.xml' }],
    ['json', { outputFile: process.env.RESULTS_FILE ?? '../test-results/results.json' }],
    ['list'],
  ],

  // Global test settings
  use: {
    baseURL: BASE_URL,
    // retain-on-failure: captures screenshot/video/trace for EVERY failure,
    // even on the first attempt with no retries — unlike 'on-first-retry'
    // which only records when a retry is configured (retries > 0).
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  // Named projects for pyramid layers
  projects: [
    // ── Setup project: login state for each role ──────────────────────────
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },

    // ── E2E: Chromium ─────────────────────────────────────────────────────
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Each role gets a pre-saved auth state
        storageState: 'playwright/.auth/admin.json',
      },
      dependencies: ['setup'],
      testMatch: /specs\/e2e\/.*/,
    },

    // ── API layer tests (no browser) ──────────────────────────────────────
    {
      name: 'api',
      use: { baseURL: API_BASE_URL },
      testMatch: /specs\/api\/.*/,
    },
  ],

  // Output artifacts directory
  outputDir: '../test-results/artifacts',

  // Global variables shared across all tests
  globalSetup: './src/helpers/global-setup.ts',
});
