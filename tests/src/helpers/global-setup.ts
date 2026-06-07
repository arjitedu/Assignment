import { chromium, type FullConfig } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { USERS, type UserRole } from '../data/users';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const AUTH_DIR = path.resolve(__dirname, '../../playwright/.auth');

/**
 * Global setup: create saved auth storage states for each role.
 * These are loaded by tests that depend on the 'setup' project so that
 * each spec file doesn't need to go through the login flow every time.
 */
async function globalSetup(_config: FullConfig): Promise<void> {
  // Ensure the auth state directory exists
  fs.mkdirSync(AUTH_DIR, { recursive: true });

  const browser = await chromium.launch();

  for (const role of ['admin', 'editor', 'viewer'] as UserRole[]) {
    const user = USERS[role];
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.getByLabel('Email').fill(user.email);
    await page.getByLabel('Password').fill(user.password);
    await page.getByRole('button', { name: /sign in/i }).click();

    // Wait for redirect away from /login
    await page.waitForURL((url) => !url.pathname.includes('/login'), {
      timeout: 15_000,
    });

    // Refresh so post-login components become visible — then save state
    await page.reload({ waitUntil: 'networkidle' });

    const statePath = path.join(AUTH_DIR, `${role}.json`);
    await context.storageState({ path: statePath });
    await context.close();
    console.log(`✓ Auth state saved for role: ${role}`);
  }

  await browser.close();
}

export default globalSetup;
