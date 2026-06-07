/**
 * Dashboard Data Consistency Tests — UI vs API.
 *
 * Fetches real data from the API then verifies the dashboard UI
 * displays exactly the same numbers. This catches rendering bugs,
 * stale data, and rounding issues independently of test data setup.
 */
import { test, expect } from '../../../src/fixtures';

test.describe('Dashboard data consistency — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('@regression dashboard Total Orders card matches API /orders/stats', async ({
    page, apiClient, adminToken, dashboardPage,
  }) => {
    // Get ground truth from API
    const res = await apiClient.getStats(adminToken);
    const stats = await res.json();
    const apiTotal: number = stats.total_orders;

    // Wait for UI to load stats
    await dashboardPage.waitForStatsLoaded();
    const uiTotal = await dashboardPage.getTotalOrders();

    expect(uiTotal).toBe(apiTotal);
  });

  test('@regression dashboard Pending card matches API by_status.pending', async ({
    apiClient, adminToken, dashboardPage,
  }) => {
    const res = await apiClient.getStats(adminToken);
    const stats = await res.json();
    const apiPending: number = stats.by_status.pending ?? 0;

    await dashboardPage.waitForStatsLoaded();
    const uiPending = parseInt(await dashboardPage.pendingCard.innerText(), 10);

    expect(uiPending).toBe(apiPending);
  });

  test('@regression dashboard Completed card matches API by_status.completed', async ({
    apiClient, adminToken, dashboardPage,
  }) => {
    const res = await apiClient.getStats(adminToken);
    const stats = await res.json();
    const apiCompleted: number = stats.by_status.completed ?? 0;

    await dashboardPage.waitForStatsLoaded();
    const uiCompleted = parseInt(await dashboardPage.completedCard.innerText(), 10);

    expect(uiCompleted).toBe(apiCompleted);
  });

  test('@regression dashboard Total Revenue matches API total_amount formatted', async ({
    apiClient, adminToken, dashboardPage,
  }) => {
    const res = await apiClient.getStats(adminToken);
    const stats = await res.json();
    const apiRevenue: number = stats.total_amount;

    await dashboardPage.waitForStatsLoaded();
    const uiRevenue = await dashboardPage.getTotalRevenue();

    // UI shows $X.XX format
    expect(uiRevenue).toMatch(/^\$/);
    const uiAmount = parseFloat(uiRevenue.replace('$', '').replace(',', ''));
    // Allow $0.01 tolerance for float display rounding
    expect(Math.abs(uiAmount - apiRevenue)).toBeLessThan(0.01);
  });

  test('@regression dashboard recent orders count is ≤ 10 and matches API page 1', async ({
    page, apiClient, adminToken, dashboardPage,
  }) => {
    // API: get first 10 orders
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 10 });
    const data = await res.json();
    const apiOrderCount = data.items.length;

    await dashboardPage.waitForStatsLoaded();
    const uiRowCount = await dashboardPage.ordersTableRows.count();

    // UI slices to 10 max
    expect(uiRowCount).toBeLessThanOrEqual(10);
    expect(uiRowCount).toBe(Math.min(apiOrderCount, 10));
  });

  test('@regression dashboard recent orders first row customer name matches API', async ({
    page, apiClient, adminToken, dashboardPage,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
    const data = await res.json();
    if (data.items.length === 0) test.skip();

    const apiFirstCustomer: string = data.items[0].customer_name;

    await dashboardPage.waitForStatsLoaded();
    const uiFirstCustomer = await page.locator('table tbody tr').first()
      .locator('td').first().innerText();

    expect(uiFirstCustomer.trim()).toBe(apiFirstCustomer);
  });

  test('@regression stats cards update values (not stuck on loading placeholder)', async ({
    dashboardPage,
  }) => {
    await dashboardPage.waitForStatsLoaded();

    // None of the cards should show "…" after loading
    const cardValues = await dashboardPage.summaryCards.allInnerTexts();
    for (const val of cardValues) {
      expect(val).not.toContain('…');
    }
  });
});
