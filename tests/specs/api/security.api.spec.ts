/**
 * Security & misconfiguration API tests.
 * Covers: B4, B7, B8, B9, B10
 *
 * B4: /orders/stats accessible without auth
 * B8: /auth/register unprotected — anyone can become admin
 * B9: Hardcoded fallback SECRET_KEY
 * B10: No rate limiting on /auth/login
 */
import { test, expect } from '../../src/fixtures';

// ── B4: Unauthenticated stats ──────────────────────────────────────────────────

test.describe('B4 — /orders/stats unauthenticated access', () => {
  test('@bug [B4] stats endpoint returns 200 without any Authorization header', async ({
    apiClient,
  }) => {
    const res = await apiClient.getStats(); // no token
    // BUG B4: returns 200 — should return 401
    expect(res.status()).toBe(200);
    const body = await res.json();
    // Business-sensitive data leaked to unauthenticated callers
    expect(body.total_orders).toBeDefined();
    expect(body.total_amount).toBeDefined();
    expect(body.by_status).toBeDefined();
  });

  test('@bug [B12] order endpoints return 403 without token (should be 401)', async ({
    apiClient,
  }) => {
    // BUG B12: FastAPI HTTPBearer returns 403 for missing Authorization header.
    // Correct HTTP standard: 401 = no credentials. 403 = has credentials, lacks permission.
    const r1 = await apiClient.listOrders('');
    const r2 = await apiClient.getOrder('', '00000000-0000-0000-0000-000000000001');
    expect([401, 403]).toContain(r1.status()); // returns 403 (bug B12)
    expect([401, 403, 422]).toContain(r2.status());
  });
});

// ── B8: Unprotected registration ──────────────────────────────────────────────

test.describe('B8 — /auth/register allows self-escalation to any role', () => {
  test('@bug [B8] unauthenticated caller can register as admin', async ({ apiClient }) => {
    const email = `sec-admin-${Date.now()}@test.com`;
    const res = await apiClient.register(email, 'testpassword', 'admin');

    // BUG B8: returns 201 with admin role — no auth required to create admin accounts
    // Should return 403 when fixed
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.role).toBe('admin');
  });

  test('@bug [B8] unauthenticated caller can register as editor', async ({ apiClient }) => {
    const email = `sec-editor-${Date.now()}@test.com`;
    const res = await apiClient.register(email, 'testpassword', 'editor');
    expect(res.status()).toBe(201);
    expect((await res.json()).role).toBe('editor');
  });

  test('@regression registered admin can immediately login and create orders', async ({
    apiClient,
  }) => {
    // Prove the self-registered admin has full permissions
    const email = `sec-fullflow-${Date.now()}@test.com`;
    await apiClient.register(email, 'testpassword', 'admin');

    const loginRes = await apiClient.login(email, 'testpassword');
    expect(loginRes.status()).toBe(200);
    const token = (await loginRes.json()).access_token;

    // Self-registered admin can create orders
    const orderRes = await apiClient.createOrder(token, {
      external_id: `SEC-${Date.now()}`,
      customer_name: 'Self-Escalated Admin',
      items: [{ name: 'x', price: 1, quantity: 1 }],
    });
    expect(orderRes.status()).toBe(201); // B8 fully proven — attacker has admin rights
  });

  test('@regression password field not returned in registration response', async ({
    apiClient,
  }) => {
    const res = await apiClient.register(`sec-pwd-${Date.now()}@test.com`, 'testpassword');
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.password).toBeUndefined();
    expect(body.hashed_password).toBeUndefined();
  });
});

// ── B10: No rate limiting on login ────────────────────────────────────────────

test.describe('B10 — No rate limiting on /auth/login', () => {
  test('@bug [B10] 10 rapid login attempts all return responses (no throttling)', async ({
    apiClient,
  }) => {
    const attempts = Array.from({ length: 10 }, (_, i) =>
      apiClient.login(`attempt${i}@noexist.com`, 'wrongpassword')
    );
    const responses = await Promise.all(attempts);

    // BUG B10: all 10 attempts get through — should get 429 after N attempts
    for (const res of responses) {
      expect([401, 429]).toContain(res.status());
      // Currently all return 401 (no rate limiting)
      // When rate limiting is added: some should return 429
    }

    const throttled = responses.filter(r => r.status() === 429);
    // Document the bug: 0 requests were throttled
    expect(throttled.length).toBe(0); // BUG B10 — should be > 0 when fixed
  });
});
