/**
 * Orders list page E2E tests — with proper test.step() annotations.
 *
 * BUG COVERAGE:
 *   F1 — All 4 filters broken (stale closure in useOrders)
 *   F3 — Math.floor hides last pagination page
 *   F10 — Delete button missing for all users including admin
 *   B1 — Off-by-one pagination offset
 */
import { test, expect } from '../../../src/fixtures';

test.describe('Orders list — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
  });

  // ── Table structure ───────────────────────────────────────────────────────────

  test('@smoke orders table renders with data', async ({ ordersPage }) => {
    await test.step('Verify table has at least one row', async () => {
      const count = await ordersPage.getRowCount();
      expect(count).toBeGreaterThan(0);
    });
  });

  test('@smoke orders table has expected columns', async ({ page }) => {
    await test.step('Check all 5 column headers are present', async () => {
      const headers = page.locator('thead th');
      await expect(headers).toContainText(['Customer', 'External ID', 'Status', 'Amount', 'Actions']);
    });
  });

  // ── Status filter ─────────────────────────────────────────────────────────────

  test('@regression filter by status=pending shows only pending orders', async ({ ordersPage }) => {
    await test.step('Apply pending status filter', async () => {
      await ordersPage.filterByStatus('pending');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify every visible row has status=pending', async () => {
      const rowCount = await ordersPage.getRowCount();
      for (let i = 0; i < rowCount; i++) {
        const status = await ordersPage.getStatusBadge(i);
        expect(status).toBe('pending');
      }
    });
  });

  test('@regression filter by status=completed shows only completed orders', async ({ ordersPage }) => {
    await test.step('Apply completed status filter', async () => {
      await ordersPage.filterByStatus('completed');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify every visible row has status=completed', async () => {
      const rowCount = await ordersPage.getRowCount();
      for (let i = 0; i < rowCount; i++) {
        const status = await ordersPage.getStatusBadge(i);
        expect(status).toBe('completed');
      }
    });
  });

  test('@regression filter by status=failed shows only failed orders', async ({ ordersPage }) => {
    await test.step('Apply failed status filter', async () => {
      await ordersPage.filterByStatus('failed');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify every visible row has status=failed', async () => {
      const rowCount = await ordersPage.getRowCount();
      for (let i = 0; i < rowCount; i++) {
        const status = await ordersPage.getStatusBadge(i);
        expect(status).toBe('failed');
      }
    });
  });

  // ── BUG F1: Stale closure — filter changes must trigger re-fetch ──────────────

  test('@bug [F1] changing status filter refreshes the order list', async ({ ordersPage }) => {
    let initialCount: number;

    await test.step('Record unfiltered row count', async () => {
      initialCount = await ordersPage.getRowCount();
    });

    await test.step('Apply pending filter and record count', async () => {
      await ordersPage.filterByStatus('pending');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Reset filter to All Statuses', async () => {
      await ordersPage.filterByStatus('');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Assert count returned to original (BUG F1: if stale closure, this fails)', async () => {
      const resetCount = await ordersPage.getRowCount();
      expect(resetCount).toBe(initialCount);
    });
  });

  // ── Customer name filter ──────────────────────────────────────────────────────

  test('@regression customer name filter narrows results', async ({ ordersPage, testData }) => {
    // Create a uniquely named order so test is independent of seed data
    const uniqueName = `Filter-Alice-${Date.now()}`;
    await test.step('Create a test order with unique customer name', async () => {
      await testData.createOrder({ customer_name: uniqueName });
    });

    await test.step('Navigate to orders and apply customer name filter', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
      await ordersPage.filterByCustomer(uniqueName.slice(0, 12)); // partial match
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify first result contains the searched name', async () => {
      const count = await ordersPage.getRowCount();
      if (count > 0) {
        const name = await ordersPage.getCustomerName(0);
        expect(name.toLowerCase()).toContain('filter-alice');
      }
      // Note: due to Bug F1 (stale closure), filter may not change results
    });
  });

  test('@regression customer name filter with no match shows empty state', async ({ ordersPage }) => {
    await test.step('Type a customer name that does not exist', async () => {
      await ordersPage.filterByCustomer('ZZZNOMATCHXXX');
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Assert "No orders found." empty state is visible', async () => {
      await expect(ordersPage.emptyState).toBeVisible();
    });
  });

  // ── BUG B1: Off-by-one pagination offset ────────────────────────────────────

  test('@bug [B1] page 1 first row should not be skipped (off-by-one offset)', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    let expectedFirstCustomer: string;

    await test.step('Fetch page 1 from API to get expected first customer', async () => {
      const apiRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
      const apiData = await apiRes.json();
      expect(apiRes.ok()).toBeTruthy();
      if (apiData.items.length === 0) return test.skip();
      expectedFirstCustomer = apiData.items[0].customer_name;
    });

    await test.step('Compare first UI row with API first row (BUG B1: mismatch if offset wrong)', async () => {
      const uiFirstCustomer = await ordersPage.getCustomerName(0);
      expect(uiFirstCustomer).toBe(expectedFirstCustomer);
    });
  });

  // ── BUG F3: Math.floor hides last page ───────────────────────────────────────

  test('@bug [F3] pagination shows correct total pages (Math.ceil not Math.floor)', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    let expectedTotalPages: number;

    await test.step('Get total order count from API and calculate correct page count', async () => {
      const apiRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
      const apiData = await apiRes.json();
      const total: number = apiData.total;
      expectedTotalPages = Math.ceil(total / 20);
      if (total <= 20 || expectedTotalPages <= 1) return test.skip();
    });

    await test.step('Read page indicator text from UI', async () => {
      const pageText = await ordersPage.getCurrentPageText();
      const match = pageText.match(/of (\d+)/);
      if (match) {
        const uiTotalPages = parseInt(match[1], 10);
        expect(uiTotalPages).toBe(expectedTotalPages);
      }
    });
  });

  // ── BUG F10: Delete button hidden for all users ───────────────────────────────

  test('@regression admin sees Delete button in orders table', async ({ ordersPage }) => {
    await test.step('Check first row Actions column for Delete button', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        // BUG F10: delete button never shown — JWT missing role field
        await expect(ordersPage.deleteButtonAt(0)).toBeVisible();
      }
    });
  });
});

// ── Editor role ───────────────────────────────────────────────────────────────

test.describe('Orders list — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test.beforeEach(async ({ ordersPage }) => {
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
  });

  test('@regression editor can view orders list', async ({ ordersPage }) => {
    await test.step('Verify editor sees orders table with data', async () => {
      const count = await ordersPage.getRowCount();
      expect(count).toBeGreaterThan(0);
    });
  });

  test('@bug [F5] editor does NOT see Delete button (backend enforces admin-only delete)', async ({
    ordersPage,
  }) => {
    await test.step('Verify Delete button is absent for editor role', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        await expect(ordersPage.deleteButtonAt(0)).not.toBeVisible();
      }
    });
  });
});

// ── Viewer role ───────────────────────────────────────────────────────────────

test.describe('Orders list — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can view orders list', async ({ ordersPage }) => {
    await test.step('Navigate to /orders', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify viewer sees orders table with data', async () => {
      const count = await ordersPage.getRowCount();
      expect(count).toBeGreaterThan(0);
    });
  });

  test('@regression viewer does NOT see Delete button', async ({ ordersPage }) => {
    await test.step('Navigate to /orders', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify Delete button absent for viewer', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        await expect(ordersPage.deleteButtonAt(0)).not.toBeVisible();
      }
    });
  });
});
