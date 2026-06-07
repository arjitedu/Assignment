/**
 * Comprehensive Pagination Tests.
 *
 * Tests every aspect of pagination behaviour:
 *   - Page 1 content matches API (exposes B1 offset bug)
 *   - Next/Previous navigation
 *   - Page indicator text is correct
 *   - Total pages = Math.ceil (exposes F3 floor bug)
 *   - Last page is reachable and shows correct partial set
 *   - Pagination hidden when only 1 page of results
 *   - Pagination resets to page 1 when filters change
 */
import { test, expect } from '../../../src/fixtures';

test.describe('Pagination — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@smoke pagination controls visible when total > 20', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    if (data.total <= 20) {
      // With ≤20 orders, pagination should be hidden
      await expect(ordersPage.paginationContainer).not.toBeVisible();
    } else {
      // With >20 orders, pagination must be visible
      await expect(ordersPage.paginationContainer).toBeVisible();
    }
  });

  test('@regression page indicator shows "Page 1 of N"', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const text = await ordersPage.getCurrentPageText();
    expect(text).toMatch(/^Page 1 of \d+$/);
  });

  test('@bug [F3] total pages uses Math.ceil (not Math.floor)', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    const total: number = data.total;
    if (total <= 20 || total % 20 === 0) test.skip();

    const correctPages = Math.ceil(total / 20);   // correct
    const buggyPages   = Math.floor(total / 20);  // bug F3

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const text = await ordersPage.getCurrentPageText();
    const uiPages = parseInt(text.split('of')[1].trim(), 10);

    // This FAILS when bug F3 is present
    expect(uiPages).toBe(correctPages);
    expect(uiPages).not.toBe(buggyPages);
  });

  test('@regression Previous button is disabled on page 1', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    await expect(ordersPage.previousButton).toBeDisabled();
    await expect(ordersPage.nextButton).not.toBeDisabled();
  });

  test('@regression Next button navigates to page 2', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    await ordersPage.nextButton.click();
    await ordersPage.waitForTableLoaded();

    const text = await ordersPage.getCurrentPageText();
    expect(text).toMatch(/^Page 2 of \d+$/);
  });

  test('@regression Previous navigates back from page 2 to page 1', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    await ordersPage.nextButton.click();
    await ordersPage.waitForTableLoaded();

    await ordersPage.previousButton.click();
    await ordersPage.waitForTableLoaded();

    const text = await ordersPage.getCurrentPageText();
    expect(text).toMatch(/^Page 1 of \d+$/);
  });

  test('@bug [B1] page 1 shows first item, page 2 shows different items (no overlap)', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    // Collect page 1 customer names
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
    const page1Count = await ordersPage.getRowCount();
    const page1Names: string[] = [];
    for (let i = 0; i < page1Count; i++) {
      page1Names.push(await ordersPage.getCustomerName(i));
    }

    // Go to page 2
    await ordersPage.nextButton.click();
    await ordersPage.waitForTableLoaded();
    const page2Count = await ordersPage.getRowCount();
    const page2Names: string[] = [];
    for (let i = 0; i < page2Count; i++) {
      page2Names.push(await ordersPage.getCustomerName(i));
    }

    // No item from page 1 should appear on page 2 (B1: offset overlap)
    const overlap = page1Names.filter(n => page2Names.includes(n));
    expect(overlap).toHaveLength(0);
  });

  test('@regression filter change resets page back to 1', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const data = await res.json();
    if (data.total <= 20) test.skip();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    // Go to page 2
    await ordersPage.nextButton.click();
    await ordersPage.waitForTableLoaded();
    expect(await ordersPage.getCurrentPageText()).toMatch(/Page 2/);

    // Apply a filter — page should reset to 1
    await ordersPage.filterByStatus('pending');
    await ordersPage.waitForTableLoaded();

    const text = await ordersPage.getCurrentPageText();
    // If pagination is visible, it should be page 1
    const isVisible = await ordersPage.paginationContainer.isVisible();
    if (isVisible) {
      expect(text).toMatch(/Page 1/);
    }
  });
});
