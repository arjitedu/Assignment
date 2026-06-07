import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { type APIRequestContext } from '@playwright/test';
import { ApiClient, getAuthToken } from '../api/api-client';
import { makeOrderPayload, makeCsvContent } from '../data/orders';
import { USERS } from '../data/users';

/**
 * Higher-level test data helpers that wrap the API client.
 * Use these in beforeEach/afterEach hooks instead of raw API calls.
 */
export class TestDataHelper {
  private client: ApiClient;

  constructor(private readonly req: APIRequestContext) {
    this.client = new ApiClient(req);
  }

  /** Get an admin bearer token. */
  async adminToken(): Promise<string> {
    return getAuthToken(this.req, USERS.admin.email, USERS.admin.password);
  }

  /** Get an editor bearer token. */
  async editorToken(): Promise<string> {
    return getAuthToken(this.req, USERS.editor.email, USERS.editor.password);
  }

  /** Get a viewer bearer token. */
  async viewerToken(): Promise<string> {
    return getAuthToken(this.req, USERS.viewer.email, USERS.viewer.password);
  }

  /**
   * Create a single order via API (uses admin token by default).
   * Returns the created order JSON.
   */
  async createOrder(
    overrides: Parameters<typeof makeOrderPayload>[0] = {},
    token?: string
  ): Promise<Record<string, unknown>> {
    const t = token ?? (await this.adminToken());
    const payload = makeOrderPayload(overrides);
    const res = await this.client.createOrder(t, payload as Record<string, unknown>);
    if (!res.ok()) throw new Error(`createOrder failed: ${res.status()}`);
    return res.json();
  }

  /** Delete an order by ID (admin only). Returns true if successful. */
  async deleteOrder(orderId: string, token?: string): Promise<boolean> {
    const t = token ?? (await this.adminToken());
    const res = await this.client.deleteOrder(t, orderId);
    return res.ok();
  }

  /**
   * Write CSV content to a temp file and return its path.
   * Caller is responsible for unlinking after the test.
   */
  createTempCsvFile(content: string): string {
    const tmpDir = os.tmpdir();
    const filePath = path.join(tmpDir, `test-upload-${Date.now()}.csv`);
    fs.writeFileSync(filePath, content, 'utf-8');
    return filePath;
  }

  /** Clean up a temp file. */
  deleteTempFile(filePath: string): void {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // ignore if already deleted
    }
  }
}
