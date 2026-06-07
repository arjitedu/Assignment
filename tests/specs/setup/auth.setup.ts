/**
 * Auth setup spec — runs once as the 'setup' project.
 * Logs in as each role and saves storage state so E2E specs skip the login flow.
 *
 * NOTE: This file only creates auth state — it does NOT verify UI behaviour.
 * Nav link visibility after login is tested separately in login-comprehensive.spec.ts.
 * Keeping assertions here would cause ALL downstream tests to be skipped if
 * a UI bug (like F8) makes the assertion fail.
 */
import { test as setup, expect } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';
import { USERS, type UserRole } from '../../src/data/users';

const AUTH_DIR = path.resolve(__dirname, '../../playwright/.auth');

for (const role of ['admin', 'editor', 'viewer'] as UserRole[]) {
  setup(`authenticate as ${role}`, async ({ page }) => {
    const user = USERS[role];

    // Ensure auth directory exists
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    const statePath = path.join(AUTH_DIR, `${role}.json`);

    // Navigate to login
    await page.goto('/login', { waitUntil: 'networkidle' });

    // Fill and submit credentials
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: /sign in/i }).click();

    // Wait for redirect away from /login — confirms login succeeded
    await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });

    // Wait for page to fully load
    await page.waitForLoadState('networkidle');

    // Refresh — required for post-login components (Bug F8 workaround)
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Save authenticated state — this is the only job of this spec
    await page.context().storageState({ path: statePath });
    console.log(`✓ Auth state saved for role: ${role}`);
  });
}
