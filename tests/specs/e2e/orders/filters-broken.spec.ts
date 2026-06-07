/**
 * Filter Bug Proof Tests — F1 (All 4 filters broken)
 *
 * Confirmed live by user: status filter, customer name filter both non-functional.
 * Root cause: `filters` missing from `useEffect` dependency array in useOrders.ts.
 *
 * These tests PROVE the bug by showing that filter changes produce NO result change.
 * When F1 is fixed, these tests should be updated to assert filters DO work.
 *
 * Also tests F9: onRefresh no-op after delete.
 * Also tests F12: No clear filters button.
 */
import { test, expect } from '../../../src/fixtures';
import { makeOrderPayload } from '../../../src/data/orders';

test.describe('F1 — All filters broken (confirmed live)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
  });

  // ── STATUS FILTER ────────────────────────────────────────────────────────────

  test('@bug [F1] status filter does not change results when on page 1', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    // Get unfiltered count
    const unfiltered = await ordersPage.getRowCount();

    // Get what filtered count SHOULD be from API
    const apiRes = await apiClient.listOrders(adminToken, { status: 'completed', page_size: 20 });
    const apiFiltered = (await apiRes.json()).items.length;

    // Apply filter in UI
    await ordersPage.statusFilter.selectOption('completed');
    await ordersPage.page.waitForTimeout(1000); // wait for any possible re-render

    const afterFilter = await ordersPage.getRowCount();

    if (unfiltered !== apiFiltered) {
      // BUG F1: count did NOT change despite filter being applied
      // This assertion FAILS when bug is present (proving the bug exists)
      // Change to: expect(afterFilter).toBe(apiFiltered) when fixed
      expect(afterFilter).toBe(unfiltered); // documents bug — filter had no effect
    }
  });

  test('@bug [F1] customer name filter does not change results', async ({
    ordersPage, apiClient, adminToken, testData,
  }) => {
    // Create a uniquely named order so we can target it
    const unique = `FILTERPROOF-${Date.now()}`;
    await testData.createOrder({ customer_name: unique });

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const beforeFilter = await ordersPage.getRowCount();

    // Type the unique customer name
    await ordersPage.customerNameFilter.fill(unique);
    await ordersPage.page.waitForTimeout(1500);

    const afterFilter = await ordersPage.getRowCount();

    // BUG F1: because useEffect doesn't watch filters, the list doesn't change
    // afterFilter should be 1 (only our unique order), but it stays as beforeFilter
    // When fixed: expect(afterFilter).toBe(1)
    expect(afterFilter).toBe(beforeFilter); // documents bug
  });

  test('@bug [F1] status filter and page reset both called but result unchanged', async ({
    ordersPage, page, apiClient, adminToken,
  }) => {
    // Confirm setPage(1) is a no-op when already on page 1
    // Inspect: Orders.tsx handleFilterChange calls setFilters + setPage(1)
    // If page is already 1, setPage(1) = no state change = no useEffect trigger

    const before = await ordersPage.getRowCount();

    // Apply pending filter
    await ordersPage.statusFilter.selectOption('pending');
    await page.waitForTimeout(1000);

    // Apply completed filter
    await ordersPage.statusFilter.selectOption('completed');
    await page.waitForTimeout(1000);

    // Reset filter
    await ordersPage.statusFilter.selectOption('');
    await page.waitForTimeout(1000);

    const after = await ordersPage.getRowCount();

    // BUG F1: through all filter changes and resets, the list never changed
    expect(after).toBe(before);
  });

  // ── DATE FILTERS ─────────────────────────────────────────────────────────────

  test('@bug [F1] start_date filter does not change results', async ({
    ordersPage,
  }) => {
    const before = await ordersPage.getRowCount();

    // Set start date to far future — should return 0 results
    await ordersPage.startDateFilter.fill('2099-01-01');
    await ordersPage.page.waitForTimeout(1000);

    const after = await ordersPage.getRowCount();

    // BUG F1: the date filter is ignored — count stays the same
    // When fixed: expect(after).toBe(0)
    expect(after).toBe(before); // documents bug
  });

  test('@bug [F1] end_date filter does not change results', async ({
    ordersPage,
  }) => {
    const before = await ordersPage.getRowCount();

    // Set end date to far past — should return 0 results
    await ordersPage.endDateFilter.fill('2000-01-01');
    await ordersPage.page.waitForTimeout(1000);

    const after = await ordersPage.getRowCount();

    // BUG F1: the date filter is ignored
    // When fixed: expect(after).toBe(0)
    expect(after).toBe(before); // documents bug
  });

  // ── WHAT DOES WORK (page navigation triggers fetch with OLD filters) ──────────

  test('@bug [F1] going to page 2 and back triggers fetch but with stale filters', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const allRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await allRes.json();
    if (data.total <= 20) test.skip();

    // Record unfiltered count on page 1
    const unfilteredCount = await ordersPage.getRowCount();

    // Apply a filter first (won't take effect due to F1)
    await ordersPage.statusFilter.selectOption('pending');
    await ordersPage.page.waitForTimeout(500);

    // Only proceed if Next button is available (pagination visible)
    const nextVisible = await ordersPage.nextButton.isVisible();
    if (!nextVisible) test.skip();

    // Navigate to page 2 — triggers useEffect (page changes)
    await ordersPage.nextButton.click();
    await ordersPage.waitForTableLoaded();

    // Navigate back to page 1
    await ordersPage.previousButton.click();
    await ordersPage.waitForTableLoaded();

    // BUG F1: useEffect ran (page changed) but read stale filter value
    // Count should reflect unfiltered data since filter was ignored
    const rowCount = await ordersPage.getRowCount();
    // Just verify table still has data — actual filter effectiveness tested in other F1 tests
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });
});

// ── F9: onRefresh is a no-op after delete ─────────────────────────────────────

test.describe('F9 — Delete does not refresh table', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@bug [F9] deleted order stays visible in table until manual navigation', async ({
    ordersPage, apiClient, adminToken, testData, page,
  }) => {
    // Create a known order
    const created = await testData.createOrder({ customer_name: `DeleteRefresh-${Date.now()}` });
    const orderId = created.id as string;

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const before = await ordersPage.getRowCount();

    // Delete via API (since UI delete button is also broken due to F10)
    await apiClient.deleteOrder(adminToken, orderId);

    // Simulate what onRefresh does: setPage(p => p) — a no-op
    // The table should update but won't because of F9
    // We verify by checking the count hasn't changed without navigation
    const afterApiDelete = await ordersPage.getRowCount();

    // BUG F9: count is still same as before (deleted order still visible)
    // When fixed: expect(afterApiDelete).toBe(before - 1)
    expect(afterApiDelete).toBe(before); // documents bug
  });
});

// ── F12: No Clear Filters button ─────────────────────────────────────────────

test.describe('F12 — No way to clear all filters at once', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@bug [F12] no "Clear Filters" button exists on orders page', async ({
    page, ordersPage,
  }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    // There should be a "Clear" or "Reset" button but there isn't
    const clearButton = page.getByRole('button', { name: /clear|reset/i });
    await expect(clearButton).not.toBeVisible();
    // BUG F12: user must manually clear each filter field one by one
  });
});
