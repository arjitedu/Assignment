/**
 * Dedicated bug-regression API specs.
 * Each test is a focused proof-of-concept for a specific documented bug.
 * These tests are tagged @bug and serve as regression guards.
 *
 * When the bug is FIXED, update the assertion to reflect the corrected behaviour
 * (e.g. change expect(200) → expect(401) for B4 once auth is added to /stats).
 */
import { test, expect } from '../../src/fixtures';
import { makeOrderPayload, makeCsvContent } from '../../src/data/orders';

// ── B1: Off-by-one pagination offset ─────────────────────────────────────────

test('@bug [B1] pagination offset skips an item on pages > 1', async ({ apiClient, adminToken, testData }) => {
  // Create 3 known orders so we can track their positions
  const orders = await Promise.all([
    testData.createOrder({ customer_name: 'B1-Alpha' }),
    testData.createOrder({ customer_name: 'B1-Beta' }),
    testData.createOrder({ customer_name: 'B1-Gamma' }),
  ]);

  // Fetch page 1 with page_size=1 to get the most-recent item
  const p1 = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
  const p1Body = await p1.json();

  // Fetch page 2 with page_size=1
  const p2 = await apiClient.listOrders(adminToken, { page: 2, page_size: 1 });
  const p2Body = await p2.json();

  // Fetch page 3 with page_size=1
  const p3 = await apiClient.listOrders(adminToken, { page: 3, page_size: 1 });
  const p3Body = await p3.json();

  // Pages should not overlap: p1[0] != p2[0] != p3[0]
  const ids = [p1Body.items[0]?.id, p2Body.items[0]?.id, p3Body.items[0]?.id].filter(Boolean);
  const uniqueIds = new Set(ids);

  // BUG B1: with offset -1, the same item appears on adjacent pages
  expect(uniqueIds.size).toBe(ids.length); // all unique — fails if B1 is present
});

// ── B2: CSV upload duplicate external_id ─────────────────────────────────────

test('@bug [B2] uploading the same CSV twice creates duplicate external_ids', async ({ apiClient, adminToken }) => {
  const extId = `B2-DUPE-${Date.now()}`;
  const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Dupe Test,Widget,10.00,1`;

  // Upload once
  const r1 = await apiClient.uploadCsv(adminToken, csv);
  expect(r1.status()).toBe(201);
  const b1 = await r1.json();
  expect(b1.created).toBe(1);

  // Upload again — same external_id
  const r2 = await apiClient.uploadCsv(adminToken, csv);
  expect(r2.status()).toBe(201);
  const b2 = await r2.json();

  // BUG B2: second upload also creates 1 order (no idempotency guard)
  // A correct implementation should return created: 0 or reject the duplicate
  expect(b2.created).toBe(1); // documents the bug — should be 0

  // Verify duplicates exist
  const listRes = await apiClient.listOrders(adminToken, { customer_name: 'Dupe Test' });
  const listData = await listRes.json();
  const dupes = (listData.items as Array<{ external_id: string }>).filter(
    (o) => o.external_id === extId
  );
  expect(dupes.length).toBeGreaterThan(1); // BUG B2 confirmed
});

// ── B3: Float arithmetic for currency ────────────────────────────────────────

test('@bug [B3] float arithmetic: price=0.1, quantity=3 total should be exactly 0.30', async ({ apiClient, adminToken }) => {
  const payload = makeOrderPayload({
    items: [{ name: 'Float Widget', price: 0.1, quantity: 3 }],
  });

  const res = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
  expect(res.status()).toBe(201);
  const body = await res.json();

  // Python: 0.1 * 3 = 0.30000000000000004 — stored as Numeric so it rounds
  // But the SUM in stats will accumulate float errors over many records
  const delta = Math.abs(body.total_amount - 0.3);
  expect(delta).toBeLessThan(0.001); // Postgres Numeric(12,4) rounds it
  // Root cause remains: Python float arithmetic, not Decimal
});

// ── B4: Unauthenticated access to /orders/stats ───────────────────────────────

test('@bug [B4] GET /orders/stats returns 200 without any auth token', async ({ apiClient }) => {
  const res = await apiClient.getStats(); // no Authorization header
  // BUG B4: should return 401 but returns 200
  expect(res.status()).toBe(200); // change to 401 when bug is fixed

  // Stats data is leaked to unauthenticated callers
  const body = await res.json();
  expect(body.total_orders).toBeGreaterThanOrEqual(0);
});

// ── B5: Naive datetime comparison ─────────────────────────────────────────────

test('@bug [B5] date filter with timezone suffix does not 500 (naive datetime comparison)', async ({ apiClient, adminToken }) => {
  // Passing timezone-aware ISO string to a naive datetime.fromisoformat() call
  // In Python < 3.11, this raises ValueError; in 3.11+ it's accepted.
  // The real bug is that UTC timestamps in DB won't compare correctly with naive datetimes.
  const res = await apiClient.listOrders(adminToken, {
    start_date: '2020-01-01T00:00:00Z',
    end_date: '2099-12-31T23:59:59Z',
  });

  // Should return 200 (not 500) — the naive comparison still executes
  // but results may be incorrect depending on the server's local timezone
  expect(res.status()).toBe(200);
  const body = await res.json();
  // All orders should fall within this very wide range
  expect(body.total).toBeGreaterThanOrEqual(0);
});

// ── B6: N+1 query pattern ─────────────────────────────────────────────────────

test('@bug [B6] list orders response is complete despite N+1 query pattern', async ({ apiClient, adminToken }) => {
  // We cannot directly measure the N+1 via HTTP, but we can verify
  // that each order in the response has the items field populated.
  const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 10 });
  expect(res.status()).toBe(200);

  const { items } = await res.json();
  for (const order of items) {
    // Items must be present — if the N+1 fails, items would be null/empty
    expect(order.items).toBeDefined();
    expect(Array.isArray(order.items)).toBe(true);
  }
  // The real impact of N+1 is performance degradation at scale, not correctness
});

// ── B15: DELETE sets status to failed instead of deleting ────────────────────

test('@bug [B15] DELETE /orders/{id} does not delete — sets status to failed', async ({ apiClient, adminToken, testData }) => {
  await test.step('create a test order', async () => {});
  const created = await testData.createOrder({ customer_name: `B15-DeleteTest-${Date.now()}` });
  const orderId = created.id as string;

  await test.step('call DELETE — returns 204', async () => {
    const del = await apiClient.deleteOrder(adminToken, orderId);
    // API signals success
    expect(del.status()).toBe(204);
  });

  await test.step('verify order still exists in database (BUG B15)', async () => {
    const get = await apiClient.getOrder(adminToken, orderId);
    // BUG B15: order was NOT deleted — it still returns 200
    // When fixed this should return 404
    expect(get.status()).toBe(200);
  });

  await test.step('verify status was silently changed to failed (BUG B15)', async () => {
    const get = await apiClient.getOrder(adminToken, orderId);
    const body = await get.json();
    // BUG B15: DELETE changed status to failed instead of removing the record
    // When fixed: this assertion should no longer be reachable (404 above)
    expect(body.status).toBe('failed');
  });
});
