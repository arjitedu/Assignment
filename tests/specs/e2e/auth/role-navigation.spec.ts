/**
 * Role-based navigation & access tests.
 * Verifies each role sees the correct pages, nav items, and is blocked
 * from pages they should not access.
 *
 * Tests every role: admin | editor | viewer
 */
import { test, expect } from '../../../src/fixtures';
import { USERS } from '../../../src/data/users';

// ── Admin navigation ───────────────────────────────────────────────────────────

test.describe('Navigation — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@smoke admin sees all nav links after login + refresh', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  });

  test('@regression admin can navigate to all pages', async ({ page }) => {
    // Dashboard
    await page.goto('/');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    // Orders
    await page.goto('/orders');
    await expect(page).toHaveURL('/orders');
    await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();

    // Upload
    await page.goto('/upload');
    await expect(page).toHaveURL('/upload');
    await expect(page.getByRole('heading', { name: /upload/i })).toBeVisible();
  });

  test('@regression admin nav links navigate correctly', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await page.locator('nav').getByRole('link', { name: 'Orders', exact: true }).click();
    await expect(page).toHaveURL('/orders');

    await page.locator('nav').getByRole('link', { name: 'Upload', exact: true }).click();
    await expect(page).toHaveURL('/upload');

    await page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL('/');
  });
});

// ── Editor navigation ─────────────────────────────────────────────────────────

test.describe('Navigation — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@smoke editor sees all nav links', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
  });

  test('@regression editor can access dashboard, orders, upload', async ({ page }) => {
    for (const path of ['/', '/orders', '/upload']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page).toHaveURL(path);
    }
  });
});

// ── Viewer navigation ─────────────────────────────────────────────────────────

test.describe('Navigation — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@smoke viewer sees nav links', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
  });

  test('@regression viewer can access dashboard and orders', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL('/');

    await page.goto('/orders');
    await expect(page).toHaveURL('/orders');
  });

  test('@regression unknown route redirects to dashboard', async ({ page }) => {
    await page.goto('/nonexistent-page');
    await expect(page).toHaveURL('/');
  });
});

// ── Sign out behaviour ─────────────────────────────────────────────────────────

test.describe('Sign out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('@regression signing out clears token and protects routes', async ({ page, loginPage }) => {
    // Login fresh
    await page.goto('/login');
    await loginPage.loginAndWait(USERS.admin.email, USERS.admin.password);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();

    // Sign out
    await page.locator('nav').getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);

    // Token cleared — protected pages redirect to login
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/upload');
    await expect(page).toHaveURL(/\/login/);
  });
});
