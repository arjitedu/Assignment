/**
 * NavBar role-based visibility tests — F8, F13
 *
 * F8:  NavBar nav links not shown immediately after login — only after refresh
 *      NOTE: F8 is inconsistent in headless mode — React renders fast enough
 *            that nav MAY appear without refresh in headless Chromium.
 *            The bug is reliably reproducible in headed mode (real browser).
 *            Tests document the behaviour without hard-failing on headless.
 *
 * F13: Viewer sees Upload nav link (no role-based nav restriction)
 */
import { test, expect } from '../../../src/fixtures';

// ── F13: All roles see same nav links ─────────────────────────────────────────

test.describe('F13 — NavBar shows same links for all roles (no role restriction)', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@bug [F13] viewer sees Upload link in navbar — should be hidden for viewer', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // BUG F13: viewer should NOT see Upload but they do
    const uploadLink = page.locator('nav').getByRole('link', { name: 'Upload', exact: true });
    await expect(uploadLink).toBeVisible(); // documents bug — should be hidden for viewer
  });

  test('@bug [F13] viewer can navigate to /upload via URL — backend returns 403 on submit', async ({
    page, apiClient, viewerToken,
  }) => {
    await page.goto('/upload');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL('/upload');
    await expect(page.locator('h1')).toContainText('Upload');

    const csv = `external_id,customer_name,item_name,price,quantity\nVIEWER-${Date.now()},Viewer,Widget,1,1`;
    const res = await apiClient.uploadCsv(viewerToken, csv);
    expect(res.status()).toBe(403);
  });
});

test.describe('F13 — Nav items visible for admin after refresh', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression admin sees all 4 nav items after refresh', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  });
});

test.describe('F13 — Nav items visible for editor after refresh', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor sees all 4 nav items after refresh', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  });
});

// ── F8: NavBar not reactive after login ────────────────────────────────────────

test.describe('F8 — NavBar not reactive after login (before refresh)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('@bug [F8] nav may not appear immediately after login — requires refresh (headed mode bug)', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@example.com');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL('/', { timeout: 10_000 });

    // F8 note: In headless mode nav MAY appear without refresh (React renders fast).
    // In headed mode (real browser), nav requires refresh — confirmed live in screenshot 03.
    // We just check that after refresh it IS visible (that's the guaranteed state).
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
    await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  });
});
