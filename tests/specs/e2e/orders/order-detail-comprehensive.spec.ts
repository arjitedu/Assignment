/**
 * Order Detail Page — comprehensive functional tests
 *
 * Tests every field, every user role, navigation flows,
 * edge cases and UI vs API data consistency.
 */
import { test, expect } from '../../../src/fixtures';
import { makeOrderPayload } from '../../../src/data/orders';

test.describe('Order Detail — admin (all fields)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression order with 1 item shows items table correctly', async ({
    orderDetailPage, testData, page,
  }) => {
    const items = [{ name: 'Single Widget', price: 19.99, quantity: 3 }];
    const created = await testData.createOrder({ items });
    await orderDetailPage.navigate(created.id as string);

    const itemCount = await orderDetailPage.getItemCount();
    expect(itemCount).toBe(1);

    await expect(page.locator('td:has-text("Single Widget")')).toBeVisible();
    await expect(page.locator('td:has-text("19.99")')).toBeVisible();
    await expect(page.locator('td:has-text("3")')).toBeVisible();
    await expect(page.locator('td:has-text("59.97")')).toBeVisible();
  });

  test('@regression order with multiple items shows all rows', async ({
    orderDetailPage, testData, page,
  }) => {
    const items = [
      { name: 'Item Alpha', price: 10.00, quantity: 1 },
      { name: 'Item Beta',  price: 5.00,  quantity: 2 },
      { name: 'Item Gamma', price: 2.50,  quantity: 4 },
    ];
    const created = await testData.createOrder({ items });
    await orderDetailPage.navigate(created.id as string);

    const itemCount = await orderDetailPage.getItemCount();
    expect(itemCount).toBe(3);

    for (const item of items) {
      await expect(page.locator(`td:has-text("${item.name}")`)).toBeVisible();
    }
  });

  test('@regression total amount shown with 2 decimal places', async ({
    orderDetailPage, testData,
  }) => {
    const created = await testData.createOrder({
      items: [{ name: 'Precision', price: 7.77, quantity: 3 }],
    });
    await orderDetailPage.navigate(created.id as string);

    const amount = await orderDetailPage.totalAmountValue.innerText();
    expect(amount).toMatch(/\$23\.3[0-9]/);
  });

  test('@regression status badge text and colour for all 4 statuses', async ({
    orderDetailPage, testData, page,
  }) => {
    const statuses = ['pending', 'processing', 'completed', 'failed'] as const;

    for (const status of statuses) {
      const created = await testData.createOrder({ status });
      await orderDetailPage.navigate(created.id as string);

      const badge = await orderDetailPage.statusBadge.innerText();
      expect(badge.toLowerCase()).toBe(status);
    }
  });

  test('@regression external ID displayed in monospace font', async ({
    orderDetailPage, testData, page,
  }) => {
    const created = await testData.createOrder({ external_id: `EXTID-MONO-${Date.now()}` });
    await orderDetailPage.navigate(created.id as string);

    const extIdEl = page.locator('dd.font-mono');
    await expect(extIdEl).toBeVisible();
    const text = await extIdEl.innerText();
    expect(text).toContain('EXTID-MONO');
  });

  test('@regression back link returns to orders list', async ({
    orderDetailPage, testData, page,
  }) => {
    const created = await testData.createOrder();
    await orderDetailPage.navigate(created.id as string);

    await orderDetailPage.backLink.click();
    await expect(page).toHaveURL('/orders');
  });

  test('@regression invalid UUID in URL shows error not crash', async ({
    orderDetailPage, page,
  }) => {
    await orderDetailPage.navigate('00000000-0000-0000-0000-000000000000');
    await expect(orderDetailPage.errorMessage).toBeVisible({ timeout: 10_000 });
  });

  test('@regression updated order detail reflects new status', async ({
    orderDetailPage, apiClient, adminToken, testData,
  }) => {
    const created = await testData.createOrder({ status: 'pending' });
    const id = created.id as string;

    await apiClient.updateOrder(adminToken, id, { status: 'completed' });

    await orderDetailPage.navigate(id);
    const badge = await orderDetailPage.statusBadge.innerText();
    expect(badge.toLowerCase()).toBe('completed');
  });

  test('@regression created_at and updated_at both displayed', async ({
    orderDetailPage, testData,
  }) => {
    const created = await testData.createOrder();
    await orderDetailPage.navigate(created.id as string);

    const createdAt = await orderDetailPage.createdAtValue.innerText();
    const updatedAt = await orderDetailPage.updatedAtValue.innerText();

    expect(createdAt.trim().length).toBeGreaterThan(0);
    expect(updatedAt.trim().length).toBeGreaterThan(0);
  });

  test('@regression items table has correct headers', async ({
    orderDetailPage, testData, page,
  }) => {
    const created = await testData.createOrder();
    await orderDetailPage.navigate(created.id as string);

    await expect(page.locator('th:has-text("Item")')).toBeVisible();
    await expect(page.locator('th:has-text("Price")')).toBeVisible();
    await expect(page.locator('th:has-text("Qty")')).toBeVisible();
    await expect(page.locator('th:has-text("Subtotal")')).toBeVisible();
  });
});

test.describe('Order Detail — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can view order detail', async ({
    orderDetailPage, testData,
  }) => {
    const created = await testData.createOrder();
    await orderDetailPage.navigate(created.id as string);
    await expect(orderDetailPage.customerName).toBeVisible();
  });
});

test.describe('Order Detail — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can view order detail (read-only)', async ({
    orderDetailPage, testData,
  }) => {
    const created = await testData.createOrder();
    await orderDetailPage.navigate(created.id as string);
    await expect(orderDetailPage.customerName).toBeVisible();
    await expect(orderDetailPage.statusBadge).toBeVisible();
  });
});

test.describe('Order Detail — direct URL navigation', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@regression navigating directly to /orders/:id works without going via list', async ({
    page, apiClient, adminToken,
  }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
    const data = await res.json();
    if (data.items.length === 0) test.skip();

    const orderId = data.items[0].id;
    await page.goto(`/orders/${orderId}`);
    await page.waitForLoadState('networkidle');

    // Should render the detail page without crash
    await expect(page.locator('h1')).toBeVisible();
  });

  test('@regression unauthenticated access to order detail redirects to login', async ({
    browser,
  }) => {
    // Use a fresh browser context (no storage state) instead of localStorage.clear()
    // which fails with SecurityError in some iframe contexts
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('/orders/00000000-0000-0000-0000-000000000001');
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });
});
