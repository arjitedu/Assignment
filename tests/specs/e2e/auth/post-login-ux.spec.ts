/**
 * Post-login UX bugs — F8, F10
 *
 * F8: NavBar links not visible immediately after login (only after refresh)
 * F10: Delete button never shown for any user including admin (JWT missing role)
 * B8: Anyone can self-register as admin via /auth/register
 */
import { test, expect } from '../../../src/fixtures';
import { USERS } from '../../../src/data/users';

// ── F8: NavBar not reactive after SPA login ────────────────────────────────────

test.describe('F8 — NavBar visibility after login', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('@bug [F8] nav may not appear immediately after login — headless vs headed inconsistency', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(USERS.admin.email);
    await page.getByLabel('Password').fill(USERS.admin.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 10_000 });

    // F8 note: Bug confirmed live in headed/screenshot mode (nav absent before refresh).
    // In headless Chromium, React may render fast enough that nav appears immediately.
    // The definitive test is in headed mode — confirmed via screenshots 03 vs 04.
    // Here we just verify the workaround (refresh) always works.
    const navLocator = page.locator('nav').getByRole('link', { name: 'Orders', exact: true });
    const visibleWithoutRefresh = await navLocator.isVisible();
    // Document what we observe (may be true in headless, false in headed)
    console.log(`F8 — nav visible without refresh (headless): ${visibleWithoutRefresh}`);

    // After refresh — MUST be visible in all modes
    await page.reload({ waitUntil: 'networkidle' });
    await expect(navLocator).toBeVisible();
  });

  test('@bug [F8] nav links ARE visible after login + page refresh', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(USERS.admin.email);
    await page.getByLabel('Password').fill(USERS.admin.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 10_000 });

    // Refresh required — this is the workaround
    await page.reload({ waitUntil: 'networkidle' });

    // After refresh they ARE visible
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  });

  for (const role of ['admin', 'editor', 'viewer'] as const) {
    test(`@bug [F8] nav links visible after ${role} login + refresh`, async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('Email').fill(USERS[role].email);
      await page.getByLabel('Password').fill(USERS[role].password);
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 10_000 });
      await page.reload({ waitUntil: 'networkidle' });

      await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
      await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
      await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    });
  }
});

// ── F10: Delete button hidden for everyone including admin ─────────────────────

test.describe('F10 — Delete button hidden for all users (JWT missing role)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@bug [F10] admin CANNOT see Delete button — JWT does not include role field', async ({
    page, ordersPage,
  }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const rowCount = await ordersPage.getRowCount();
    if (rowCount === 0) test.skip();

    // BUG F10: Delete button is hidden for ALL users including admin
    // because getUserRoleFromToken() always returns null (role not in JWT)
    const deleteVisible = await ordersPage.deleteButtonAt(0).isVisible();
    expect(deleteVisible).toBe(false); // documents the bug — should be true for admin when fixed
  });

  test('@regression [F10] admin CAN delete via API even though UI hides the button', async ({
    apiClient, adminToken, testData,
  }) => {
    const order = await testData.createOrder();
    // API delete works — only the UI button is broken
    const res = await apiClient.deleteOrder(adminToken, order.id as string);
    expect(res.status()).toBe(204);
  });
});

// ── B8: Unprotected registration — anyone can become admin ────────────────────

test.describe('B8 — /auth/register unprotected', () => {
  test('@bug [B8] unauthenticated user can self-register as admin', async ({ apiClient }) => {
    const uniqueEmail = `hacker-${Date.now()}@evil.com`;
    const res = await apiClient.register(uniqueEmail, 'password123', 'admin');

    // BUG B8: should return 403 (only existing admins should create admin accounts)
    // Currently returns 201 — anyone can become admin
    expect(res.status()).toBe(201); // documents the bug — should be 403

    const body = await res.json();
    expect(body.role).toBe('admin'); // proves the self-escalation worked
  });

  test('@bug [B8] unauthenticated user can self-register as editor', async ({ apiClient }) => {
    const res = await apiClient.register(`editor-${Date.now()}@evil.com`, 'password123', 'editor');
    expect(res.status()).toBe(201); // should be 403 when fixed
    expect((await res.json()).role).toBe('editor');
  });
});
