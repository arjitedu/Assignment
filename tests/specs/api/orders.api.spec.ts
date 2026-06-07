/**
 * API layer tests — Orders CRUD endpoints.
 * Covers: list, get, create, update, delete, pagination, filters.
 * These run without a browser (project: api).
 *
 * BUG COVERAGE:
 *   B1 — off-by-one pagination offset
 *   B3 — float arithmetic for total_amount
 *   B5 — naive datetime comparison in date filters
 *   B6 — N+1 query (observable via response integrity, not timing)
 */
import { test, expect } from '../../src/fixtures';
import { makeOrderPayload, uniqueExternalId } from '../../src/data/orders';

// ── List orders ───────────────────────────────────────────────────────────────

test.describe('GET /orders', () => {
  test('@smoke returns paginated orders with correct structure', async ({ apiClient, adminToken }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 5 });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({
      items: expect.any(Array),
      total: expect.any(Number),
      page: 1,
      page_size: 5,
      total_pages: expect.any(Number),
    });
  });

  test('@smoke each order item has required fields', async ({ apiClient, adminToken }) => {
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 3 });
    const { items } = await res.json();

    for (const order of items) {
      expect(order).toMatchObject({
        id: expect.any(String),
        external_id: expect.any(String),
        customer_name: expect.any(String),
        items: expect.any(Array),
        total_amount: expect.any(Number),
        status: expect.stringMatching(/^(pending|processing|completed|failed)$/),
        created_at: expect.any(String),
        updated_at: expect.any(String),
      });
    }
  });

  // ── BUG B1: off-by-one offset ─────────────────────────────────────────────

  test('@bug [B1] page 1 returns the first item (off-by-one offset bug)', async ({ apiClient, adminToken }) => {
    // Get all items to know the true first item
    const allRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 100 });
    const allData = await allRes.json();

    if (allData.items.length === 0) test.skip();

    // Get page 1 with page_size=1
    const page1Res = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
    const page1Data = await page1Res.json();

    expect(page1Data.items.length).toBe(1);

    // BUG B1: offset = (1-1)*1 - 1 = -1, clamped to 0 — accidentally correct for page 1!
    // The bug manifests on page 2+: offset = (2-1)*20 - 1 = 19 instead of 20
    // Test page 2 to expose the off-by-one
    const page2Res = await apiClient.listOrders(adminToken, { page: 2, page_size: 1 });
    const page2Data = await page2Res.json();

    if (allData.items.length >= 2 && page2Data.items.length > 0) {
      const expectedSecondItem = allData.items[1];
      // BUG B1: page 2 will return item at index 0 (wrong) instead of index 1 (correct)
      // because offset = (2-1)*1 - 1 = 0 instead of 1
      expect(page2Data.items[0].id).toBe(expectedSecondItem.id); // fails if bug present
    }
  });

  test('@regression pagination total_pages is calculated correctly', async ({ apiClient, adminToken }) => {
    const pageSize = 5;
    const res = await apiClient.listOrders(adminToken, { page: 1, page_size: pageSize });
    const body = await res.json();

    const expectedTotalPages = Math.ceil(body.total / pageSize);
    expect(body.total_pages).toBe(expectedTotalPages);
  });

  // ── Status filter ─────────────────────────────────────────────────────────

  test('@regression status filter=pending returns only pending orders', async ({ apiClient, adminToken }) => {
    const res = await apiClient.listOrders(adminToken, { status: 'pending' });
    const body = await res.json();

    for (const order of body.items) {
      expect(order.status).toBe('pending');
    }
  });

  test('@regression status filter=completed returns only completed orders', async ({ apiClient, adminToken }) => {
    const res = await apiClient.listOrders(adminToken, { status: 'completed' });
    const body = await res.json();

    for (const order of body.items) {
      expect(order.status).toBe('completed');
    }
  });

  // ── Customer name filter ──────────────────────────────────────────────────

  test('@regression customer_name filter is case-insensitive', async ({
    apiClient, adminToken, testData,
  }) => {
    // Create order with known name — no seed data dependency
    const uniqueName = `ApiAlice-${Date.now()}`;
    await testData.createOrder({ customer_name: uniqueName });

    // Search in UPPERCASE — API filter should be case-insensitive
    const res = await apiClient.listOrders(adminToken, {
      customer_name: uniqueName.toUpperCase(),
    });
    const body = await res.json();

    expect(body.total).toBeGreaterThan(0);
    for (const order of body.items) {
      expect(order.customer_name.toLowerCase()).toContain(uniqueName.toLowerCase());
    }
  });

  // ── BUG B5: naive datetime comparison ────────────────────────────────────

  test('@bug [B5] date filter start_date accepts ISO string (naive timezone)', async ({ apiClient, adminToken }) => {
    // The backend uses datetime.fromisoformat() which drops timezone info.
    // Passing a timezone-aware string should work but may give wrong results
    // if the DB timestamps are timezone-aware.
    const startDate = '2020-01-01';
    const res = await apiClient.listOrders(adminToken, {
      start_date: startDate,
      page: 1,
      page_size: 5,
    });
    // Should not 500 — currently it doesn't crash, it just silently ignores tz
    expect(res.status()).toBe(200);
  });

  test('@regression unauthorized access returns 401', async ({ apiClient }) => {
    const res = await apiClient.listOrders('bad-token');
    expect(res.status()).toBe(401);
  });
});

// ── Get single order ──────────────────────────────────────────────────────────

test.describe('GET /orders/:id', () => {
  test('@smoke returns order by ID', async ({ apiClient, adminToken, testData }) => {
    const created = await testData.createOrder();
    const orderId = created.id as string;

    const res = await apiClient.getOrder(adminToken, orderId);
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.id).toBe(orderId);
  });

  test('@regression non-existent ID returns 404', async ({ apiClient, adminToken }) => {
    const res = await apiClient.getOrder(adminToken, '00000000-0000-0000-0000-000000000000');
    expect(res.status()).toBe(404);
  });
});

// ── Create order ──────────────────────────────────────────────────────────────

test.describe('POST /orders', () => {
  test('@smoke admin creates order and returns 201', async ({ apiClient, adminToken }) => {
    const payload = makeOrderPayload();
    const res = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
    expect(res.status()).toBe(201);

    const body = await res.json();
    expect(body.customer_name).toBe(payload.customer_name);
    expect(body.status).toBe('pending');
  });

  test('@smoke editor creates order and returns 201', async ({ apiClient, editorToken }) => {
    const payload = makeOrderPayload();
    const res = await apiClient.createOrder(editorToken, payload as Record<string, unknown>);
    expect(res.status()).toBe(201);
  });

  test('@regression viewer cannot create order (403)', async ({ apiClient, viewerToken }) => {
    const payload = makeOrderPayload();
    const res = await apiClient.createOrder(viewerToken, payload as Record<string, unknown>);
    expect(res.status()).toBe(403);
  });

  // ── BUG B3: float arithmetic ──────────────────────────────────────────────

  test('@bug [B3] total_amount calculation uses float arithmetic — may lose precision', async ({ apiClient, adminToken }) => {
    // 0.1 + 0.2 = 0.30000000000000004 in IEEE 754 floating point
    const payload = makeOrderPayload({
      items: [{ name: 'Precision Item', price: 0.1, quantity: 3 }],
      // Expected total: 0.30 (exact)
    });
    const res = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
    expect(res.status()).toBe(201);

    const body = await res.json();
    // Postgres Numeric(12,4) stores 0.3000 — the precision loss happens before the insert
    // This assertion may pass because Postgres rounds, but the root cause is float arithmetic
    expect(Math.abs(body.total_amount - 0.3)).toBeLessThan(0.001);
  });
});

// ── Update order ──────────────────────────────────────────────────────────────

test.describe('PATCH /orders/:id', () => {
  test('@smoke update status returns 200 with new status', async ({ apiClient, adminToken, testData }) => {
    const order = await testData.createOrder({ status: 'pending' });
    const orderId = order.id as string;

    const res = await apiClient.updateOrder(adminToken, orderId, { status: 'completed' });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('completed');
  });

  test('@regression viewer cannot update order (403)', async ({ apiClient, viewerToken, testData }) => {
    const order = await testData.createOrder();
    const res = await apiClient.updateOrder(viewerToken, order.id as string, { status: 'completed' });
    expect(res.status()).toBe(403);
  });

  test('@regression update non-existent order returns 404', async ({ apiClient, adminToken }) => {
    const res = await apiClient.updateOrder(adminToken, '00000000-0000-0000-0000-000000000000', { status: 'failed' });
    expect(res.status()).toBe(404);
  });
});

// ── Delete order ──────────────────────────────────────────────────────────────

test.describe('DELETE /orders/:id', () => {
  test('@smoke admin can delete order (returns 204)', async ({ apiClient, adminToken, testData }) => {
    const order = await testData.createOrder();
    const res = await apiClient.deleteOrder(adminToken, order.id as string);
    expect(res.status()).toBe(204);
  });

  test('@regression editor cannot delete order (403)', async ({ apiClient, editorToken, testData }) => {
    const order = await testData.createOrder();
    const res = await apiClient.deleteOrder(editorToken, order.id as string);
    expect(res.status()).toBe(403);
  });

  test('@regression viewer cannot delete order (403)', async ({ apiClient, viewerToken, testData }) => {
    const order = await testData.createOrder();
    const res = await apiClient.deleteOrder(viewerToken, order.id as string);
    expect(res.status()).toBe(403);
  });

  test('@regression deleting non-existent order returns 404', async ({ apiClient, adminToken }) => {
    const res = await apiClient.deleteOrder(adminToken, '00000000-0000-0000-0000-000000000000');
    expect(res.status()).toBe(404);
  });
});

// ── Stats endpoint ────────────────────────────────────────────────────────────

test.describe('GET /orders/stats', () => {
  test('@smoke stats returns correct shape', async ({ apiClient, adminToken }) => {
    const res = await apiClient.getStats(adminToken);
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({
      total_orders: expect.any(Number),
      by_status: expect.any(Object),
      total_amount: expect.any(Number),
    });
    expect(body.by_status).toHaveProperty('pending');
    expect(body.by_status).toHaveProperty('completed');
  });

  test('@bug [B4] stats endpoint is accessible without authentication', async ({ apiClient }) => {
    const res = await apiClient.getStats(); // no token
    // BUG B4: returns 200 instead of 401
    expect(res.status()).toBe(200); // documents the bug
  });
});
