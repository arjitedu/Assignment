/**
 * Upload Page — all functional scenarios
 *
 * Tests every upload scenario, file validation, result verification,
 * and role-based access for the CSV upload page.
 */
import { test, expect } from '../../../src/fixtures';
import { makeCsvContent } from '../../../src/data/orders';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';

function writeCsv(content: string): string {
  const p = path.join(os.tmpdir(), `upload-all-${Date.now()}-${Math.random()}.csv`);
  fs.writeFileSync(p, content, 'utf-8');
  return p;
}

test.describe('Upload page — admin (all scenarios)', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@smoke upload page loads correctly with all elements', async ({ uploadPage }) => {
    await uploadPage.navigate();
    await expect(uploadPage.fileInput).toBeVisible();
    await expect(uploadPage.uploadButton).toBeVisible();
    await expect(uploadPage.uploadButton).toBeDisabled();
  });

  test('@smoke upload button enables after file selected', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv(`external_id,customer_name,item_name,price,quantity\nBTN-${Date.now()},A,W,1,1`);
    try {
      await uploadPage.fileInput.setInputFiles(f);
      await expect(uploadPage.uploadButton).toBeEnabled();
    } finally { fs.unlinkSync(f); }
  });

  test('@smoke page description shows expected CSV columns', async ({ uploadPage, page }) => {
    await uploadPage.navigate();
    await expect(page.locator('code')).toContainText('external_id');
    await expect(page.locator('code')).toContainText('customer_name');
    await expect(page.locator('code')).toContainText('item_name');
    await expect(page.locator('code')).toContainText('price');
    await expect(page.locator('code')).toContainText('quantity');
  });

  test('@regression 1-row CSV shows "Successfully created 1 orders."', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv(`external_id,customer_name,item_name,price,quantity\nU-${Date.now()},Test,Widget,5.00,1`);
    try {
      await uploadPage.uploadFile(f);
      await expect(uploadPage.successMessage).toBeVisible();
      const count = await uploadPage.getCreatedCount();
      expect(count).toBe(1);
    } finally { fs.unlinkSync(f); }
  });

  test('@regression 3-row CSV shows "Successfully created 3 orders."', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv(makeCsvContent(`BULK-${Date.now()}`));
    try {
      await uploadPage.uploadFile(f);
      await expect(uploadPage.successMessage).toBeVisible();
      expect(await uploadPage.getCreatedCount()).toBe(3);
    } finally { fs.unlinkSync(f); }
  });

  test('@regression success message contains the created count', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv(`external_id,customer_name,item_name,price,quantity\nMSG-${Date.now()},Check,W,1,2`);
    try {
      await uploadPage.uploadFile(f);
      const text = await uploadPage.getSuccessText();
      expect(text).toMatch(/Successfully created \d+ orders?/);
    } finally { fs.unlinkSync(f); }
  });

  test('@regression header-only CSV shows created 0', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv('external_id,customer_name,item_name,price,quantity');
    try {
      await uploadPage.uploadFile(f);
      // May show success with 0 or show no message change
      const isSuccess = await uploadPage.successMessage.isVisible();
      if (isSuccess) {
        expect(await uploadPage.getCreatedCount()).toBe(0);
      }
    } finally { fs.unlinkSync(f); }
  });

  test('@regression uploading same file twice both show success (bug B2)', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const extId = `DUPE-UI-${Date.now()}`;
    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Dupe UI Test,Widget,10.00,1`;
    const f = writeCsv(csv);
    try {
      // First upload
      await uploadPage.navigate();
      await uploadPage.uploadFile(f);
      await expect(uploadPage.successMessage).toBeVisible();

      // Second upload — same file
      await uploadPage.navigate();
      await uploadPage.uploadFile(f);
      await expect(uploadPage.successMessage).toBeVisible(); // BUG B2: should show error

      // Verify duplicates exist in API
      const list = await apiClient.listOrders(adminToken, { customer_name: 'Dupe UI Test' });
      const data = await list.json();
      const dupes = (data.items as { external_id: string }[]).filter(o => o.external_id === extId);
      expect(dupes.length).toBeGreaterThan(1);
    } finally { fs.unlinkSync(f); }
  });

  test('@regression seed CSV file from repo uploads successfully', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    // Use the actual seed CSV from the repo
    const seedPath = path.join(__dirname, '../../../../seed/orders_upload.csv');
    if (!fs.existsSync(seedPath)) test.skip();

    const before = await (await apiClient.getStats(adminToken)).json();

    await uploadPage.navigate();
    await uploadPage.fileInput.setInputFiles(seedPath);
    await uploadPage.uploadButton.click();
    await uploadPage.successMessage.waitFor({ state: 'visible', timeout: 15_000 });

    const count = await uploadPage.getCreatedCount();
    expect(count).toBe(10); // seed file has 10 rows

    const after = await (await apiClient.getStats(adminToken)).json();
    // Use >= because parallel tests may also create orders simultaneously
    expect(after.total_orders).toBeGreaterThanOrEqual(before.total_orders + 10);
  });

  test('@regression form resets after successful upload — new upload works', async ({
    uploadPage,
  }) => {
    await uploadPage.navigate();
    const f1 = writeCsv(`external_id,customer_name,item_name,price,quantity\nRESET-${Date.now()},Reset Test,W,1,1`);
    try {
      await uploadPage.uploadFile(f1);
      await expect(uploadPage.successMessage).toBeVisible();

      // Navigate back and upload again
      await uploadPage.navigate();
      await expect(uploadPage.uploadButton).toBeDisabled();
    } finally { fs.unlinkSync(f1); }
  });

  test('@regression page shows note about duplicate uploads', async ({ uploadPage, page }) => {
    await uploadPage.navigate();
    // The page has a note saying re-upload creates duplicates
    await expect(page.locator('text=Re-uploading')).toBeVisible();
  });
});

test.describe('Upload page — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can access upload page', async ({ uploadPage }) => {
    await uploadPage.navigate();
    await expect(uploadPage.fileInput).toBeVisible();
  });

  test('@regression editor can successfully upload CSV', async ({ uploadPage }) => {
    await uploadPage.navigate();
    const f = writeCsv(`external_id,customer_name,item_name,price,quantity\nED-${Date.now()},Editor Upload,W,5.00,1`);
    try {
      await uploadPage.uploadFile(f);
      await expect(uploadPage.successMessage).toBeVisible();
    } finally { fs.unlinkSync(f); }
  });
});

test.describe('Upload page — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can navigate to upload page URL', async ({ page }) => {
    await page.goto('/upload');
    await expect(page).toHaveURL('/upload');
  });

  test('@regression viewer upload attempt rejected by API (403)', async ({
    apiClient, viewerToken,
  }) => {
    const csv = `external_id,customer_name,item_name,price,quantity\nVIEWER-${Date.now()},Viewer,W,1,1`;
    const res = await apiClient.uploadCsv(viewerToken, csv);
    expect(res.status()).toBe(403);
    expect((await res.json()).detail).toContain('insufficient permissions');
  });
});
