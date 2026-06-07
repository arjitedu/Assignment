/**
 * DELIBERATELY FAILING TEST — for dashboard triage demo.
 *
 * This test is intentionally written to fail to demonstrate the dashboard's
 * Monday-morning triage workflow. It asserts a corrected behaviour (the bug FIX)
 * that does not yet exist in the app.
 *
 * Tag: @deliberately-failing
 * Do NOT fix this test without also fixing the underlying bug in the app.
 */
import { test, expect } from '../../../src/fixtures';

test.describe('[DEMO FAILURE] Bug B4 — /stats should require authentication', () => {
  test('@deliberately-failing [B4] GET /orders/stats without token should return 401', async ({ apiClient }) => {
    const res = await apiClient.getStats(); // no token

    // This assertion reflects the CORRECT behaviour (the fix).
    // Currently the endpoint returns 200 (BUG B4), so this test FAILS intentionally.
    expect(res.status()).toBe(401);
  });
});

test.describe('[DEMO FAILURE] Bug F3 — pagination last page should be reachable', () => {
  test('@deliberately-failing [F3] page indicator should use Math.ceil not Math.floor', async ({ page, apiClient, adminToken }) => {
    // Get total orders
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const body = await res.json();
    const total: number = body.total;

    if (total % 20 === 0) {
      // Edge case: exactly divisible — both floor and ceil agree, skip
      test.skip();
    }

    const correctTotalPages = Math.ceil(total / 20);
    const buggyTotalPages = Math.floor(total / 20);

    // Navigate to orders with admin auth
    await page.goto('/orders');
    await page.waitForLoadState('networkidle');

    const pageText = await page.locator('span.text-sm.text-gray-600').innerText().catch(() => '');

    if (pageText.includes('of')) {
      const uiPages = parseInt(pageText.split('of')[1].trim(), 10);
      // This FAILS because the UI shows Math.floor (buggy)
      expect(uiPages).toBe(correctTotalPages);
    }
  });
});
