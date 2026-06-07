/**
 * Complete RBAC Matrix Tests — every role × every endpoint × every method
 *
 * Exhaustively tests that:
 * - admin  can do everything
 * - editor can create/read/update but NOT delete
 * - viewer can only read
 * - unauthenticated can access NOTHING (except /stats — bug B4)
 *
 * Each combination is a separate test for clear CI reporting.
 */
import { test, expect } from '../../src/fixtures';
import { makeOrderPayload } from '../../src/data/orders';

// ── Read access (GET) — all roles ──────────────────────────────────────────────

test.describe('RBAC — GET /orders (read access)', () => {
  test('@regression admin can list orders', async ({ apiClient, adminToken }) => {
    expect((await apiClient.listOrders(adminToken)).status()).toBe(200);
  });
  test('@regression editor can list orders', async ({ apiClient, editorToken }) => {
    expect((await apiClient.listOrders(editorToken)).status()).toBe(200);
  });
  test('@regression viewer can list orders', async ({ apiClient, viewerToken }) => {
    expect((await apiClient.listOrders(viewerToken)).status()).toBe(200);
  });
  test('@regression unauthenticated cannot list orders (401)', async ({ apiClient }) => {
    expect([401,403]).toContain((await apiClient.listOrders("")).status());
  });
});

test.describe('RBAC — GET /orders/:id (read single)', () => {
  test('@regression admin can get order by ID', async ({ apiClient, adminToken, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.getOrder(adminToken, o.id as string)).status()).toBe(200);
  });
  test('@regression editor can get order by ID', async ({ apiClient, editorToken, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.getOrder(editorToken, o.id as string)).status()).toBe(200);
  });
  test('@regression viewer can get order by ID', async ({ apiClient, viewerToken, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.getOrder(viewerToken, o.id as string)).status()).toBe(200);
  });
  test('@regression unauthenticated cannot get order (401)', async ({ apiClient, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.getOrder('', o.id as string)).status()).toBe(403); // BUG B12: should be 401
  });
});

test.describe('RBAC — GET /orders/stats', () => {
  test('@regression admin can get stats', async ({ apiClient, adminToken }) => {
    expect((await apiClient.getStats(adminToken)).status()).toBe(200);
  });
  test('@regression editor can get stats', async ({ apiClient, editorToken }) => {
    expect((await apiClient.getStats(editorToken)).status()).toBe(200);
  });
  test('@regression viewer can get stats', async ({ apiClient, viewerToken }) => {
    expect((await apiClient.getStats(viewerToken)).status()).toBe(200);
  });
  test('@bug [B4] unauthenticated CAN get stats (security bug — should be 401)', async ({ apiClient }) => {
    expect((await apiClient.getStats()).status()).toBe(200); // BUG B4
  });
});

// ── Create (POST) — admin + editor only ───────────────────────────────────────

test.describe('RBAC — POST /orders (create)', () => {
  test('@regression admin can create order (201)', async ({ apiClient, adminToken }) => {
    const res = await apiClient.createOrder(adminToken, makeOrderPayload() as Record<string, unknown>);
    expect(res.status()).toBe(201);
  });
  test('@regression editor can create order (201)', async ({ apiClient, editorToken }) => {
    const res = await apiClient.createOrder(editorToken, makeOrderPayload() as Record<string, unknown>);
    expect(res.status()).toBe(201);
  });
  test('@regression viewer CANNOT create order (403)', async ({ apiClient, viewerToken }) => {
    const res = await apiClient.createOrder(viewerToken, makeOrderPayload() as Record<string, unknown>);
    expect(res.status()).toBe(403);
    expect((await res.json()).detail).toContain('insufficient permissions');
  });
  test('@regression unauthenticated CANNOT create order (401)', async ({ apiClient }) => {
    const res = await apiClient.createOrder('', makeOrderPayload() as Record<string, unknown>);
    expect(res.status()).toBe(403); // BUG B12: should be 401
  });
});

// ── Update (PATCH) — admin + editor only ──────────────────────────────────────

test.describe('RBAC — PATCH /orders/:id (update)', () => {
  test('@regression admin can update order (200)', async ({ apiClient, adminToken, testData }) => {
    const o = await testData.createOrder({ status: 'pending' });
    const res = await apiClient.updateOrder(adminToken, o.id as string, { status: 'processing' });
    expect(res.status()).toBe(200);
    expect((await res.json()).status).toBe('processing');
  });
  test('@regression editor can update order (200)', async ({ apiClient, editorToken, testData }) => {
    const o = await testData.createOrder({ status: 'pending' });
    const res = await apiClient.updateOrder(editorToken, o.id as string, { status: 'completed' });
    expect(res.status()).toBe(200);
  });
  test('@regression viewer CANNOT update order (403)', async ({ apiClient, viewerToken, testData }) => {
    const o = await testData.createOrder();
    const res = await apiClient.updateOrder(viewerToken, o.id as string, { status: 'completed' });
    expect(res.status()).toBe(403);
  });
  test('@regression unauthenticated CANNOT update order (401)', async ({ apiClient, testData }) => {
    const o = await testData.createOrder();
    const res = await apiClient.updateOrder('', o.id as string, { status: 'completed' });
    expect(res.status()).toBe(403); // BUG B12: should be 401
  });
});

// ── Delete — admin ONLY ────────────────────────────────────────────────────────

test.describe('RBAC — DELETE /orders/:id (delete)', () => {
  test('@regression admin can delete order (204)', async ({ apiClient, adminToken, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.deleteOrder(adminToken, o.id as string)).status()).toBe(204);
  });
  test('@regression editor CANNOT delete order (403)', async ({ apiClient, editorToken, testData }) => {
    const o = await testData.createOrder();
    const res = await apiClient.deleteOrder(editorToken, o.id as string);
    expect(res.status()).toBe(403);
    expect((await res.json()).detail).toBe('admin role required');
  });
  test('@regression viewer CANNOT delete order (403)', async ({ apiClient, viewerToken, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.deleteOrder(viewerToken, o.id as string)).status()).toBe(403);
  });
  test('@regression unauthenticated CANNOT delete order (401)', async ({ apiClient, testData }) => {
    const o = await testData.createOrder();
    expect((await apiClient.deleteOrder('', o.id as string)).status()).toBe(403); // BUG B12: should be 401
  });
});

// ── CSV Upload — admin + editor only ──────────────────────────────────────────

test.describe('RBAC — POST /orders/upload-csv', () => {
  // Dynamic external_id avoids duplicate accumulation across runs
  const ts = Date.now();
  const csv = `external_id,customer_name,item_name,price,quantity\nRBAC-${ts},RBAC Test,Widget,1.00,1`;

  test('@regression admin can upload CSV (201)', async ({ apiClient, adminToken }) => {
    const res = await apiClient.uploadCsv(adminToken, csv);
    expect(res.status()).toBe(201);
  });
  test('@regression editor can upload CSV (201)', async ({ apiClient, editorToken }) => {
    const res = await apiClient.uploadCsv(editorToken, csv);
    expect(res.status()).toBe(201);
  });
  test('@regression viewer CANNOT upload CSV (403)', async ({ apiClient, viewerToken }) => {
    const res = await apiClient.uploadCsv(viewerToken, csv);
    expect(res.status()).toBe(403);
  });
  test('@regression unauthenticated CANNOT upload CSV (401)', async ({ apiClient }) => {
    const res = await apiClient.uploadCsv('', csv);
    expect(res.status()).toBe(403); // BUG B12: should be 401
  });
});

// ── Invalid/missing token scenarios ────────────────────────────────────────────
// BUG B12 (refined): Only EMPTY token returns 403. Invalid/malformed tokens return 401 correctly.
// FastAPI HTTPBearer returns 403 only when Authorization header is completely absent.

test.describe('RBAC — Invalid/expired tokens', () => {
  test('@regression malformed token returns 401', async ({ apiClient }) => {
    // App correctly rejects malformed JWT with 401
    const res = await apiClient.listOrders('not.a.valid.jwt');
    expect(res.status()).toBe(401);
  });
  test('@bug [B12] empty bearer token returns 403 (should be 401)', async ({ apiClient }) => {
    // BUG B12: No Authorization header = FastAPI returns 403 instead of 401
    const res = await apiClient.listOrders('');
    expect(res.status()).toBe(403); // BUG B12 — should be 401 per HTTP standard
  });
  test('@regression random string token returns 401', async ({ apiClient }) => {
    // App correctly rejects invalid token with 401
    const res = await apiClient.listOrders('random-garbage-token');
    expect(res.status()).toBe(401);
  });
  test('@regression expired token format returns 401', async ({ apiClient }) => {
    // App correctly rejects expired JWT with 401
    const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxfQ.invalid';
    const res = await apiClient.listOrders(expiredToken);
    expect(res.status()).toBe(401);
  });
});
