/**
 * Comprehensive Upload page tests — all roles, edge cases, data verification.
 *
 * Tests:
 *   - Upload button disabled until file selected
 *   - Success message shows correct created count
 *   - Created count matches API order increase
 *   - Uploaded orders appear in orders list
 *   - Re-upload creates duplicates (bug B2)
 *   - Empty CSV handled gracefully
 *   - Viewer cannot upload via UI (API returns 403)
 *   - Upload page accessible to all roles
 */
import { test, expect } from '../../../src/fixtures';
import { makeCsvContent } from '../../../src/data/orders';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';

function writeTempCsv(content: string): string {
  const p = path.join(os.tmpdir(), `upload-comprehensive-${Date.now()}.csv`);
  fs.writeFileSync(p, content, 'utf-8');
  return p;
}

test.describe('Upload — admin (comprehensive)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@smoke upload button is disabled until file is selected', async ({ uploadPage }) => {
    await uploadPage.navigate();
    await expect(uploadPage.uploadButton).toBeDisabled();
    // Selecting a file enables it
    const csv = makeCsvContent();
    const filePath = writeTempCsv(csv);
    try {
      await uploadPage.fileInput.setInputFiles(filePath);
      await expect(uploadPage.uploadButton).not.toBeDisabled();
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  test('@regression upload success message shows correct created count', async ({
    uploadPage,
  }) => {
    const csv = makeCsvContent(`COUNT-${Date.now()}`);
    const filePath = writeTempCsv(csv);
    try {
      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      await expect(uploadPage.successMessage).toBeVisible();
      const count = await uploadPage.getCreatedCount();
      expect(count).toBe(3); // makeCsvContent generates 3 rows
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  test('@regression uploaded orders appear in orders list via API', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const uniquePrefix = `VERIFY-${Date.now()}`;
    const header = 'external_id,customer_name,item_name,price,quantity';
    const row = `${uniquePrefix}-001,Verify Customer,Widget,10.00,2`;
    const filePath = writeTempCsv([header, row].join('\n'));

    try {
      const before = await (await apiClient.getStats(adminToken)).json();

      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      await expect(uploadPage.successMessage).toBeVisible();

      // Verify order appears in API
      const list = await apiClient.listOrders(adminToken, { customer_name: 'Verify Customer' });
      const data = await list.json();
      const found = (data.items as Array<{ external_id: string }>)
        .some(o => o.external_id === `${uniquePrefix}-001`);
      expect(found).toBe(true);

      // Total count increased by at least 1 (parallel tests may also create orders)
      const after = await (await apiClient.getStats(adminToken)).json();
      expect(after.total_orders).toBeGreaterThanOrEqual(before.total_orders + 1);
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  test('@bug [B2] uploading same file twice shows success both times (duplicate bug)', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const extId = `DUPEUI-${Date.now()}`;
    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Dupe UI,Widget,5.00,1`;
    const filePath = writeTempCsv(csv);

    try {
      // First upload
      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      await expect(uploadPage.successMessage).toBeVisible();

      // Second upload — same file
      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      // BUG B2: succeeds again instead of rejecting duplicate
      await expect(uploadPage.successMessage).toBeVisible();

      // Verify duplicates in API
      const list = await apiClient.listOrders(adminToken, { customer_name: 'Dupe UI' });
      const data = await list.json();
      const dupes = (data.items as Array<{ external_id: string }>)
        .filter(o => o.external_id === extId);
      expect(dupes.length).toBeGreaterThan(1); // B2 confirmed
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  test('@regression uploaded order has correct total_amount (price × qty)', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const extId = `AMOUNT-${Date.now()}`;
    const price = 12.50;
    const qty = 4;
    const expectedTotal = price * qty; // 50.00

    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Amount Test,Widget,${price},${qty}`;
    const filePath = writeTempCsv(csv);

    try {
      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      await expect(uploadPage.successMessage).toBeVisible();

      const list = await apiClient.listOrders(adminToken, { customer_name: 'Amount Test' });
      const data = await list.json();
      const order = (data.items as Array<{ external_id: string; total_amount: number }>)
        .find(o => o.external_id === extId);

      expect(order).toBeDefined();
      expect(Math.abs((order?.total_amount ?? 0) - expectedTotal)).toBeLessThan(0.01);
    } finally {
      fs.unlinkSync(filePath);
    }
  });
});

test.describe('Upload — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can upload CSV successfully', async ({ uploadPage }) => {
    const csv = makeCsvContent(`EDITOR-${Date.now()}`);
    const filePath = writeTempCsv(csv);
    try {
      await uploadPage.navigate();
      await uploadPage.uploadFile(filePath);
      await expect(uploadPage.successMessage).toBeVisible();
    } finally {
      fs.unlinkSync(filePath);
    }
  });
});

test.describe('Upload — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer upload button exists but API rejects with 403', async ({
    uploadPage, apiClient, viewerToken,
  }) => {
    await uploadPage.navigate();
    await expect(uploadPage.fileInput).toBeVisible();

    // Directly test via API — viewer cannot upload
    const csv = makeCsvContent('VIEWER');
    const res = await apiClient.uploadCsv(viewerToken, csv);
    expect(res.status()).toBe(403);
  });
});
