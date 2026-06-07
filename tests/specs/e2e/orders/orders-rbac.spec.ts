/**
 * RBAC tests for the Orders UI — with proper test.step() annotations.
 * Verifies role-based access controls enforced at both UI and API layers.
 *
 * BUG COVERAGE:
 *   F10 — Delete button hidden for ALL users including admin (JWT missing role)
 *   B4  — /orders/stats accessible without authentication
 */
import { test, expect } from '../../../src/fixtures';
import { makeOrderPayload } from '../../../src/data/orders';

// ── Admin role ────────────────────────────────────────────────────────────────

test.describe('RBAC — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@admin admin can see and use Delete button', async ({ ordersPage }) => {
    await test.step('Navigate to orders page', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Assert Delete button visible in first row (BUG F10: currently fails)', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        await expect(ordersPage.deleteButtonAt(0)).toBeVisible();
      }
    });
  });

  test('@admin [API] admin can create an order', async ({ apiClient, adminToken }) => {
    await test.step('POST /orders as admin', async () => {
      const payload = makeOrderPayload();
      const res = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
      expect(res.status()).toBe(201);
    });

    await test.step('Verify response contains order ID and correct customer name', async () => {
      const payload = makeOrderPayload();
      const res = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
      const body = await res.json();
      expect(body.id).toBeTruthy();
      expect(body.customer_name).toBe(payload.customer_name);
    });
  });

  test('@admin [API] admin can update an order status', async ({
    apiClient, adminToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create a pending order', async () => {
      const order = await testData.createOrder({ status: 'pending' });
      orderId = order.id as string;
    });

    await test.step('PATCH order status to processing', async () => {
      const res = await apiClient.updateOrder(adminToken, orderId, { status: 'processing' });
      expect(res.status()).toBe(200);
      const body = await res.json();
      expect(body.status).toBe('processing');
    });
  });

  test('@admin [API] admin can delete an order', async ({
    apiClient, adminToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create an order to delete', async () => {
      const order = await testData.createOrder();
      orderId = order.id as string;
    });

    await test.step('DELETE the order and assert 204', async () => {
      const res = await apiClient.deleteOrder(adminToken, orderId);
      expect(res.status()).toBe(204);
    });
  });
});

// ── Editor role ───────────────────────────────────────────────────────────────

test.describe('RBAC — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can view orders list', async ({ ordersPage }) => {
    await test.step('Navigate to orders page as editor', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify orders are visible', async () => {
      const count = await ordersPage.getRowCount();
      expect(count).toBeGreaterThan(0);
    });
  });

  test('@regression editor cannot see Delete button in UI', async ({ ordersPage }) => {
    await test.step('Navigate to orders page as editor', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Assert Delete button NOT visible for editor', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        await expect(ordersPage.deleteButtonAt(0)).not.toBeVisible();
      }
    });
  });

  test('@regression [API] editor can create an order', async ({ apiClient, editorToken }) => {
    await test.step('POST /orders as editor — expect 201', async () => {
      const payload = makeOrderPayload();
      const res = await apiClient.createOrder(editorToken, payload as Record<string, unknown>);
      expect(res.status()).toBe(201);
    });
  });

  test('@regression [API] editor can update an order', async ({
    apiClient, editorToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create an order to update', async () => {
      const order = await testData.createOrder({ status: 'pending' });
      orderId = order.id as string;
    });

    await test.step('PATCH order status as editor — expect 200', async () => {
      const res = await apiClient.updateOrder(editorToken, orderId, { status: 'completed' });
      expect(res.status()).toBe(200);
    });
  });

  test('@regression [API] editor cannot delete an order (403)', async ({
    apiClient, editorToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create an order', async () => {
      const order = await testData.createOrder();
      orderId = order.id as string;
    });

    await test.step('Attempt DELETE as editor — expect 403', async () => {
      const res = await apiClient.deleteOrder(editorToken, orderId);
      expect(res.status()).toBe(403);
    });
  });
});

// ── Viewer role ───────────────────────────────────────────────────────────────

test.describe('RBAC — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can see orders list', async ({ ordersPage }) => {
    await test.step('Navigate to orders page as viewer', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Verify orders are visible to viewer', async () => {
      const count = await ordersPage.getRowCount();
      expect(count).toBeGreaterThan(0);
    });
  });

  test('@regression viewer cannot see Delete button', async ({ ordersPage }) => {
    await test.step('Navigate to orders page as viewer', async () => {
      await ordersPage.navigate();
      await ordersPage.waitForTableLoaded();
    });

    await test.step('Assert Delete button NOT visible for viewer', async () => {
      const rowCount = await ordersPage.getRowCount();
      if (rowCount > 0) {
        await expect(ordersPage.deleteButtonAt(0)).not.toBeVisible();
      }
    });
  });

  test('@regression [API] viewer cannot create an order (403)', async ({
    apiClient, viewerToken,
  }) => {
    await test.step('Attempt POST /orders as viewer — expect 403', async () => {
      const payload = makeOrderPayload();
      const res = await apiClient.createOrder(viewerToken, payload as Record<string, unknown>);
      expect(res.status()).toBe(403);
    });
  });

  test('@regression [API] viewer cannot update an order (403)', async ({
    apiClient, viewerToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create an order to test update restriction', async () => {
      const order = await testData.createOrder();
      orderId = order.id as string;
    });

    await test.step('Attempt PATCH as viewer — expect 403', async () => {
      const res = await apiClient.updateOrder(viewerToken, orderId, { status: 'completed' });
      expect(res.status()).toBe(403);
    });
  });

  test('@regression [API] viewer cannot delete an order (403)', async ({
    apiClient, viewerToken, testData,
  }) => {
    let orderId: string;

    await test.step('Create an order to test delete restriction', async () => {
      const order = await testData.createOrder();
      orderId = order.id as string;
    });

    await test.step('Attempt DELETE as viewer — expect 403', async () => {
      const res = await apiClient.deleteOrder(viewerToken, orderId);
      expect(res.status()).toBe(403);
    });
  });
});

// ── Unauthenticated ───────────────────────────────────────────────────────────

test.describe('RBAC — unauthenticated', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('@bug [B4] /orders/stats is accessible without authentication', async ({ apiClient }) => {
    await test.step('GET /orders/stats with no Authorization header', async () => {
      const res = await apiClient.getStats();
      // BUG B4: returns 200 — should return 401
      expect(res.status()).toBe(200);
    });

    await test.step('Verify sensitive data is returned (leak confirmed)', async () => {
      const res = await apiClient.getStats();
      const body = await res.json();
      expect(body.total_orders).toBeDefined();
      expect(body.total_amount).toBeDefined();
    });
  });

  test('@regression unauthenticated /orders request returns 401 or 403', async ({ apiClient }) => {
    await test.step('GET /orders with no token — expect 401 or 403', async () => {
      const res = await apiClient.listOrders('invalid-token');
      expect([401, 403]).toContain(res.status());
    });
  });
});
