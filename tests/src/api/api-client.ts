import { type APIRequestContext, type APIResponse } from '@playwright/test';

const API_BASE = process.env.API_BASE_URL ?? 'http://localhost:8000';

// ── Request/response log entry ────────────────────────────────────────────────

export interface ApiCallRecord {
  timestamp: string;
  method: string;
  url: string;
  requestBody?: unknown;
  responseStatus: number;
  responseBody?: unknown;
  ok: boolean;
}

/**
 * Thin wrapper over Playwright's APIRequestContext.
 *
 * Every call is recorded in `this.callLog` so that on test failure,
 * the fixture can attach the full API call history as evidence.
 *
 * UI tests: screenshot + video + trace (captured by Playwright config)
 * API tests: request/response log attached via testInfo.attach()
 */
export class ApiClient {
  /** All API calls made during this test — attached on failure by fixture. */
  readonly callLog: ApiCallRecord[] = [];

  constructor(private readonly req: APIRequestContext) {}

  // ── Internal: wrap any call and record it ─────────────────────────────────

  private async record(
    method: string,
    url: string,
    call: () => Promise<APIResponse>,
    requestBody?: unknown
  ): Promise<APIResponse> {
    const res = await call();
    let responseBody: unknown;
    try {
      responseBody = await res.json();
    } catch {
      responseBody = await res.text().catch(() => '<unreadable>');
    }

    this.callLog.push({
      timestamp: new Date().toISOString(),
      method,
      url,
      requestBody,
      responseStatus: res.status(),
      responseBody,
      ok: res.ok(),
    });

    return res;
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  async login(email: string, password: string) {
    const body = { email, password };
    return this.record('POST', `${API_BASE}/auth/login`,
      () => this.req.post(`${API_BASE}/auth/login`, { data: body }), body);
  }

  async register(email: string, password: string, role = 'viewer') {
    const body = { email, password, role };
    return this.record('POST', `${API_BASE}/auth/register`,
      () => this.req.post(`${API_BASE}/auth/register`, { data: body }), body);
  }

  // ── Orders ────────────────────────────────────────────────────────────────

  async getStats(token?: string) {
    return this.record('GET', `${API_BASE}/orders/stats`,
      () => this.req.get(`${API_BASE}/orders/stats`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }));
  }

  async listOrders(token: string, params: Record<string, string | number> = {}) {
    const url = `${API_BASE}/orders?${new URLSearchParams(params as Record<string, string>)}`;
    return this.record('GET', url,
      () => this.req.get(`${API_BASE}/orders`, {
        headers: { Authorization: `Bearer ${token}` },
        params,
      }));
  }

  async getOrder(token: string, orderId: string) {
    return this.record('GET', `${API_BASE}/orders/${orderId}`,
      () => this.req.get(`${API_BASE}/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` },
      }));
  }

  async createOrder(token: string, payload: Record<string, unknown>) {
    return this.record('POST', `${API_BASE}/orders`,
      () => this.req.post(`${API_BASE}/orders`, {
        headers: { Authorization: `Bearer ${token}` },
        data: payload,
      }), payload);
  }

  async updateOrder(token: string, orderId: string, payload: Record<string, unknown>) {
    return this.record('PATCH', `${API_BASE}/orders/${orderId}`,
      () => this.req.patch(`${API_BASE}/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: payload,
      }), payload);
  }

  async deleteOrder(token: string, orderId: string) {
    return this.record('DELETE', `${API_BASE}/orders/${orderId}`,
      () => this.req.delete(`${API_BASE}/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${token}` },
      }));
  }

  async uploadCsv(token: string, csvContent: string, filename = 'test.csv') {
    return this.record('POST', `${API_BASE}/orders/upload-csv`,
      () => this.req.post(`${API_BASE}/orders/upload-csv`, {
        headers: { Authorization: `Bearer ${token}` },
        multipart: {
          file: { name: filename, mimeType: 'text/csv', buffer: Buffer.from(csvContent) },
        },
      }), `[CSV file: ${filename}]`);
  }
}

// ── Token helpers ─────────────────────────────────────────────────────────────

export async function getAuthToken(
  req: APIRequestContext,
  email: string,
  password: string
): Promise<string> {
  const client = new ApiClient(req);
  const res = await client.login(email, password);
  if (!res.ok()) {
    throw new Error(`Login failed for ${email}: ${res.status()}`);
  }
  const body = await res.json();
  return body.access_token as string;
}
