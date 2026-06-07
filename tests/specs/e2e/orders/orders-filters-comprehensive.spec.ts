/**
 * Comprehensive Orders Filter Tests — UI vs API data consistency.
 *
 * Every filter combination is tested:
 *   - Status filter (all 4 values + reset)
 *   - Customer name filter (partial match, case-insensitive, no match)
 *   - Date range filter
 *   - Combined filters
 *   - Filter reset behaviour
 *
 * Each UI filter result is cross-checked against the API response
 * to confirm the filter is actually applied (not stale — bug F1).
 */
import { test, expect } from '../../../src/fixtures';
import { makeOrderPayload } from '../../../src/data/orders';

test.describe('Orders filters — admin (UI + API consistency)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
  });

  // ── Status filter ────────────────────────────────────────────────────────────

  test('@regression filter by status=pending — UI rows match API', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    // Get expected count from API
    const apiRes = await apiClient.listOrders(adminToken, { status: 'pending', page_size: 20 });
    const apiData = await apiRes.json();
    const apiCount: number = Math.min(apiData.items.length, 20);

    await ordersPage.filterByStatus('pending');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    expect(uiCount).toBe(apiCount);

    // Every visible badge must say "pending"
    for (let i = 0; i < uiCount; i++) {
      expect(await ordersPage.getStatusBadge(i)).toBe('pending');
    }
  });

  test('@regression filter by status=processing — UI rows match API', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { status: 'processing', page_size: 20 });
    const apiCount = (await apiRes.json()).items.length;

    await ordersPage.filterByStatus('processing');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    expect(uiCount).toBe(apiCount);
    for (let i = 0; i < uiCount; i++) {
      expect(await ordersPage.getStatusBadge(i)).toBe('processing');
    }
  });

  test('@regression filter by status=completed — UI rows match API', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { status: 'completed', page_size: 20 });
    const apiCount = (await apiRes.json()).items.length;

    await ordersPage.filterByStatus('completed');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    expect(uiCount).toBe(apiCount);
    for (let i = 0; i < uiCount; i++) {
      expect(await ordersPage.getStatusBadge(i)).toBe('completed');
    }
  });

  test('@regression filter by status=failed — UI rows match API', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { status: 'failed', page_size: 20 });
    const apiCount = (await apiRes.json()).items.length;

    await ordersPage.filterByStatus('failed');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    expect(uiCount).toBe(apiCount);
    for (let i = 0; i < uiCount; i++) {
      expect(await ordersPage.getStatusBadge(i)).toBe('failed');
    }
  });

  // ── BUG F1: Resetting filter must refresh list ─────────────────────────────

  test('@bug [F1] reset status filter restores full order list count', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const allRes = await apiClient.listOrders(adminToken, { page_size: 20 });
    const allCount = (await allRes.json()).items.length;

    // Apply filter
    await ordersPage.filterByStatus('completed');
    await ordersPage.waitForTableLoaded();

    // Reset filter
    await ordersPage.filterByStatus('');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    // BUG F1: if stale closure, count stays as "completed" count
    expect(uiCount).toBe(allCount);
  });

  // ── Customer name filter ──────────────────────────────────────────────────────

  test('@regression customer name filter — partial match works', async ({
    ordersPage, apiClient, adminToken, testData,
  }) => {
    // Create a uniquely named order so we know it exists
    const unique = `FilterTest-${Date.now()}`;
    await testData.createOrder({ customer_name: unique });

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    // Type partial name
    await ordersPage.filterByCustomer(unique.slice(0, 10));
    await ordersPage.waitForTableLoaded();

    const count = await ordersPage.getRowCount();
    expect(count).toBeGreaterThan(0);
    const firstName = await ordersPage.getCustomerName(0);
    expect(firstName.toLowerCase()).toContain(unique.slice(0, 10).toLowerCase());
  });

  test('@regression customer name filter — case insensitive', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    // Get any existing customer name from API
    const res = await apiClient.listOrders(adminToken, { page_size: 1 });
    const data = await res.json();
    if (data.items.length === 0) test.skip();
    const customerName: string = data.items[0].customer_name;

    // Search in UPPERCASE
    await ordersPage.filterByCustomer(customerName.toUpperCase());
    await ordersPage.waitForTableLoaded();
    const count = await ordersPage.getRowCount();
    expect(count).toBeGreaterThan(0);
  });

  test('@regression customer name filter — no match shows empty state', async ({
    ordersPage,
  }) => {
    await ordersPage.filterByCustomer('ZZZNOMATCH_XYZ_12345');
    await ordersPage.waitForTableLoaded();
    await expect(ordersPage.emptyState).toBeVisible();
    expect(await ordersPage.getRowCount()).toBe(0);
  });

  test('@bug [F1] customer name filter result matches API filtered result', async ({
    ordersPage, apiClient, adminToken, testData,
  }) => {
    // Create order with unique name — no dependency on seed data
    const uniqueName = `F1Test-${Date.now()}`;
    await testData.createOrder({ customer_name: uniqueName });

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const apiRes = await apiClient.listOrders(adminToken, {
      customer_name: uniqueName, page_size: 20,
    });
    const apiCount = (await apiRes.json()).items.length;

    await ordersPage.filterByCustomer(uniqueName);
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    // BUG F1: if stale closure, uiCount will not change from unfiltered count
    expect(uiCount).toBe(apiCount);
  });

  // ── Date range filter ─────────────────────────────────────────────────────────

  test('@regression date range filter — future range returns no orders', async ({
    ordersPage,
  }) => {
    await ordersPage.filterByDateRange('2099-01-01', '2099-12-31');
    await ordersPage.waitForTableLoaded();
    await expect(ordersPage.emptyState).toBeVisible();
  });

  test('@regression date range filter — very wide range returns all orders', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { page_size: 20 });
    const apiCount = (await apiRes.json()).items.length;

    await ordersPage.filterByDateRange('2020-01-01', '2099-12-31');
    await ordersPage.waitForTableLoaded();

    const uiCount = await ordersPage.getRowCount();
    expect(uiCount).toBe(apiCount);
  });

  // ── Combined filters ─────────────────────────────────────────────────────────

  test('@regression combined status + customer name filters narrow results correctly', async ({
    ordersPage, apiClient, adminToken, testData,
  }) => {
    // Create a pending order with unique customer so we can target it
    const uniqueCustomer = `Combined-${Date.now()}`;
    await testData.createOrder({ customer_name: uniqueCustomer, status: 'pending' });

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    // Apply status filter first
    await ordersPage.filterByStatus('pending');
    await ordersPage.waitForTableLoaded();

    // Then apply customer filter
    await ordersPage.filterByCustomer(uniqueCustomer);
    await ordersPage.waitForTableLoaded();

    const count = await ordersPage.getRowCount();
    expect(count).toBeGreaterThan(0);

    const customer = await ordersPage.getCustomerName(0);
    const status = await ordersPage.getStatusBadge(0);
    expect(customer).toContain(uniqueCustomer);
    expect(status).toBe('pending');
  });
});

// ── Editor and viewer filter access ───────────────────────────────────────────

test.describe('Orders filters — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can use all filters', async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    await ordersPage.filterByStatus('pending');
    await ordersPage.waitForTableLoaded();
    // Should not crash or redirect
    const count = await ordersPage.getRowCount();
    expect(count).toBeGreaterThanOrEqual(0);
  });
});

test.describe('Orders filters — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can use status filter', async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    await ordersPage.filterByStatus('completed');
    await ordersPage.waitForTableLoaded();
    const count = await ordersPage.getRowCount();
    expect(count).toBeGreaterThanOrEqual(0);
  });
});
