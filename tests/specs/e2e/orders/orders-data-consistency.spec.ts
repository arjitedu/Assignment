/**
 * Orders UI vs API Data Consistency Tests.
 *
 * Cross-validates data displayed in the UI against the API response:
 *   - Orders list: customer names, statuses, amounts match API
 *   - Order detail: every field matches /orders/{id} response
 *   - Amount calculation: total_amount = sum(price * qty) per item
 *   - Status badge colour/text matches actual status value
 *   - External ID format matches
 */
import { test, expect } from '../../../src/fixtures';
import { makeOrderPayload } from '../../../src/data/orders';

test.describe('Orders list — UI vs API data', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression orders list customer names match API page 1', async ({
    page, ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const apiData = await apiRes.json();
    const apiNames: string[] = apiData.items.map((o: { customer_name: string }) => o.customer_name);

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const rowCount = await ordersPage.getRowCount();
    expect(rowCount).toBe(apiNames.length);

    for (let i = 0; i < rowCount; i++) {
      const uiName = await ordersPage.getCustomerName(i);
      expect(uiName.trim()).toBe(apiNames[i]);
    }
  });

  test('@regression orders list statuses match API statuses', async ({
    ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const apiData = await apiRes.json();
    const apiStatuses: string[] = apiData.items.map((o: { status: string }) => o.status);

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    for (let i = 0; i < apiStatuses.length; i++) {
      const uiBadge = await ordersPage.getStatusBadge(i);
      expect(uiBadge.toLowerCase()).toBe(apiStatuses[i]);
    }
  });

  test('@regression orders list amounts match API total_amount', async ({
    page, ordersPage, apiClient, adminToken,
  }) => {
    const apiRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 20 });
    const apiData = await apiRes.json();

    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();

    const rowCount = await ordersPage.getRowCount();
    const amountCells = page.locator('table tbody tr td:nth-child(4)');

    for (let i = 0; i < rowCount; i++) {
      const uiAmount = await amountCells.nth(i).innerText();
      const apiAmount: number = apiData.items[i].total_amount;
      const uiAmountNum = parseFloat(uiAmount.replace('$', ''));
      expect(Math.abs(uiAmountNum - apiAmount)).toBeLessThan(0.01);
    }
  });
});

test.describe('Order detail — UI vs API field comparison', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression all order detail fields match API /orders/{id} response', async ({
    page, orderDetailPage, apiClient, adminToken, testData,
  }) => {
    // Create a known order so we control all field values
    const payload = makeOrderPayload({
      customer_name: `Detail-Check-${Date.now()}`,
      items: [{ name: 'Verification Widget', price: 12.50, quantity: 3 }],
    });
    const created = await testData.createOrder(payload);
    const orderId = created.id as string;

    // Fetch from API for ground truth
    const apiRes = await apiClient.getOrder(adminToken, orderId);
    const apiOrder = await apiRes.json();

    // Navigate to detail page
    await orderDetailPage.navigate(orderId);

    // Customer name
    const uiCustomer = await orderDetailPage.customerName.innerText();
    expect(uiCustomer.trim()).toBe(apiOrder.customer_name);

    // Status badge
    const uiStatus = await orderDetailPage.statusBadge.innerText();
    expect(uiStatus.toLowerCase()).toBe(apiOrder.status);

    // External ID
    const uiExtId = await orderDetailPage.externalIdValue.innerText();
    expect(uiExtId.trim()).toBe(apiOrder.external_id);

    // Total amount — UI shows $XX.XX
    const uiAmount = await orderDetailPage.totalAmountValue.innerText();
    const uiAmountNum = parseFloat(uiAmount.replace('$', ''));
    expect(Math.abs(uiAmountNum - apiOrder.total_amount)).toBeLessThan(0.01);
  });

  test('@regression order detail total_amount matches sum of items (price × qty)', async ({
    orderDetailPage, apiClient, adminToken, testData,
  }) => {
    const items = [
      { name: 'Item A', price: 5.00, quantity: 2 },
      { name: 'Item B', price: 3.75, quantity: 4 },
    ];
    const expectedTotal = items.reduce((s, i) => s + i.price * i.quantity, 0); // 25.00

    const created = await testData.createOrder({ items });
    const orderId = created.id as string;

    await orderDetailPage.navigate(orderId);

    const uiAmount = await orderDetailPage.totalAmountValue.innerText();
    const uiTotal = parseFloat(uiAmount.replace('$', ''));
    expect(Math.abs(uiTotal - expectedTotal)).toBeLessThan(0.01);
  });

  test('@regression items table in detail page matches API items array', async ({
    page, orderDetailPage, apiClient, adminToken, testData,
  }) => {
    const items = [
      { name: 'Widget Alpha', price: 10.00, quantity: 1 },
      { name: 'Widget Beta', price: 5.50, quantity: 2 },
    ];
    const created = await testData.createOrder({ items });
    const orderId = created.id as string;

    const apiRes = await apiClient.getOrder(adminToken, orderId);
    const apiOrder = await apiRes.json();

    await orderDetailPage.navigate(orderId);

    const itemCount = await orderDetailPage.getItemCount();
    expect(itemCount).toBe(apiOrder.items.length);

    // Verify each item name appears in the table
    for (const item of apiOrder.items) {
      await expect(page.locator(`td:has-text("${item.name}")`)).toBeVisible();
    }
  });

  test('@bug [B1] navigating via table link opens different order than API first item (B1 offset)', async ({
    page, ordersPage, orderDetailPage, apiClient, adminToken,
  }) => {
    // BUG B1: Off-by-one pagination offset causes UI row 0 to show a DIFFERENT
    // order than API page=1 item[0]. The UI skips the true first item.
    // This test documents that inconsistency — it FAILS when B1 is present.

    // Get first order ID from API
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
    const data = await res.json();
    if (data.items.length === 0) test.skip();
    const expectedOrder = data.items[0];

    // Navigate via UI click (not direct URL)
    await ordersPage.navigate();
    await ordersPage.waitForTableLoaded();
    await ordersPage.clickOrder(0);

    // Should land on the same order the API returned as first item
    // BUG B1: URL will contain a DIFFERENT ID because UI first row != API first item
    await page.waitForLoadState('networkidle');
    expect(page.url()).toContain(expectedOrder.id); // FAILS due to B1

    const uiCustomer = await orderDetailPage.customerName.innerText();
    expect(uiCustomer.trim()).toBe(expectedOrder.customer_name);
  });
});

test.describe('Order status transitions — UI reflects API update', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression updating order status via API reflects on order detail UI', async ({
    page, orderDetailPage, apiClient, adminToken, testData,
  }) => {
    const created = await testData.createOrder({ status: 'pending' });
    const orderId = created.id as string;

    // Update status via API
    await apiClient.updateOrder(adminToken, orderId, { status: 'processing' });

    // Load detail page — should show updated status
    await orderDetailPage.navigate(orderId);
    const uiStatus = await orderDetailPage.statusBadge.innerText();
    expect(uiStatus.toLowerCase()).toBe('processing');
  });

  test('@regression after admin deletes order, it shows as failed in API', async ({
    apiClient, adminToken, testData,
  }) => {
    // Create then delete
    const created = await testData.createOrder({ status: 'pending' });
    const orderId = created.id as string;

    const delRes = await apiClient.deleteOrder(adminToken, orderId);
    expect(delRes.status()).toBe(204);

    // Check via API — backend sets status to 'failed' on delete (documented bug-design)
    const getRes = await apiClient.getOrder(adminToken, orderId);
    const order = await getRes.json();
    expect(order.status).toBe('failed');
  });
});
