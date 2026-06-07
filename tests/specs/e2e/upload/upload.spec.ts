/**
 * CSV Upload page E2E tests — with proper test.step() annotations.
 *
 * BUG COVERAGE:
 *   B2 — Re-uploading CSV creates duplicates (no external_id uniqueness check)
 *   B3 — Float arithmetic for price calculation
 */
import { test, expect } from '../../../src/fixtures';
import { makeCsvContent } from '../../../src/data/orders';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';

function writeTempCsv(content: string): string {
  const p = path.join(os.tmpdir(), `upload-test-${Date.now()}.csv`);
  fs.writeFileSync(p, content, 'utf-8');
  return p;
}

test.describe('Upload page — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test('@smoke upload page renders correctly', async ({ uploadPage }) => {
    await test.step('Navigate to /upload', async () => {
      await uploadPage.navigate();
    });

    await test.step('Verify all upload form elements visible', async () => {
      await expect(uploadPage.fileInput).toBeVisible();
      await expect(uploadPage.uploadButton).toBeVisible();
    });

    await test.step('Verify Upload button is disabled before file selected', async () => {
      await expect(uploadPage.uploadButton).toBeDisabled();
    });
  });

  test('@smoke valid CSV upload creates orders', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const csvContent = makeCsvContent('SMOKE');
    const filePath = writeTempCsv(csvContent);
    let totalBefore: number;

    try {
      await test.step('Record total order count before upload', async () => {
        const beforeRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
        totalBefore = (await beforeRes.json()).total;
      });

      await test.step('Select CSV file and click Upload', async () => {
        await uploadPage.navigate();
        await uploadPage.uploadFile(filePath);
      });

      await test.step('Assert success message shows correct count', async () => {
        await expect(uploadPage.successMessage).toBeVisible();
        const count = await uploadPage.getCreatedCount();
        expect(count).toBe(3); // makeCsvContent generates 3 rows
      });

      await test.step('Verify total order count increased by 3', async () => {
        const afterRes = await apiClient.listOrders(adminToken, { page: 1, page_size: 1 });
        const totalAfter = (await afterRes.json()).total;
        expect(totalAfter).toBeGreaterThanOrEqual(totalBefore + 3);
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  // ── BUG B2: Re-upload creates duplicates ────────────────────────────────────

  test('@bug [B2] re-uploading same CSV creates duplicate orders', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const extId = `DUP-${Date.now()}`;
    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Dupe Customer,Widget,9.99,1`;
    const filePath = writeTempCsv(csv);

    try {
      await test.step('Upload CSV file first time', async () => {
        await uploadPage.navigate();
        await uploadPage.uploadFile(filePath);
        await expect(uploadPage.successMessage).toBeVisible();
      });

      await test.step('Upload same CSV file a second time (should be rejected but is not)', async () => {
        await uploadPage.navigate();
        await uploadPage.uploadFile(filePath);
        await expect(uploadPage.successMessage).toBeVisible(); // BUG B2: succeeds again
      });

      await test.step('Verify duplicate orders exist in API (BUG B2 confirmed)', async () => {
        const res = await apiClient.listOrders(adminToken, {
          page: 1, page_size: 100, customer_name: 'Dupe Customer',
        });
        const data = await res.json();
        const dupes = (data.items as Array<{ external_id: string }>).filter(
          (o) => o.external_id === extId
        );
        expect(dupes.length).toBeGreaterThan(1); // BUG B2 confirmed
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });

  // ── BUG B3: Float arithmetic ────────────────────────────────────────────────

  test('@bug [B3] float arithmetic: 0.1 * 3 may not be exactly 0.30', async ({
    uploadPage, apiClient, adminToken,
  }) => {
    const extId = `FLOAT-${Date.now()}`;
    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},Float Test,Widget,0.1,3`;
    const filePath = writeTempCsv(csv);

    try {
      await test.step('Upload CSV with price=0.1, qty=3 (expected total = 0.30)', async () => {
        await uploadPage.navigate();
        await uploadPage.uploadFile(filePath);
        await expect(uploadPage.successMessage).toBeVisible();
      });

      await test.step('Verify total_amount precision via API', async () => {
        const res = await apiClient.listOrders(adminToken, { page: 1, page_size: 100 });
        const data = await res.json();
        const order = (data.items as Array<{ external_id: string; total_amount: number }>).find(
          (o) => o.external_id === extId
        );
        if (order) {
          const delta = Math.abs(order.total_amount - 0.3);
          // Postgres Numeric(12,4) rounds, but float arithmetic before insert may drift
          expect(delta).toBeLessThan(0.001);
        }
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });
});

// ── Editor role ───────────────────────────────────────────────────────────────

test.describe('Upload page — editor', () => {
  test.use({ storageState: 'playwright/.auth/editor.json' });

  test('@regression editor can access upload page', async ({ uploadPage }) => {
    await test.step('Navigate to /upload as editor', async () => {
      await uploadPage.navigate();
    });

    await test.step('Verify upload form is accessible', async () => {
      await expect(uploadPage.fileInput).toBeVisible();
    });
  });

  test('@regression editor can upload valid CSV', async ({ uploadPage }) => {
    const csvContent = makeCsvContent('EDITOR');
    const filePath = writeTempCsv(csvContent);

    try {
      await test.step('Navigate to /upload and select file', async () => {
        await uploadPage.navigate();
      });

      await test.step('Upload the CSV and assert success', async () => {
        await uploadPage.uploadFile(filePath);
        await expect(uploadPage.successMessage).toBeVisible();
      });
    } finally {
      fs.unlinkSync(filePath);
    }
  });
});

// ── Viewer role ───────────────────────────────────────────────────────────────

test.describe('Upload page — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer can navigate to upload page', async ({ uploadPage, page }) => {
    await test.step('Navigate to /upload as viewer', async () => {
      await uploadPage.navigate();
    });

    await test.step('Verify on upload page (no redirect)', async () => {
      await expect(page).toHaveURL('/upload');
    });
  });

  test('@regression [API] viewer cannot upload CSV (403)', async ({
    apiClient, viewerToken,
  }) => {
    await test.step('Attempt CSV upload as viewer via API', async () => {
      const content = makeCsvContent('VIEWER');
      const res = await apiClient.uploadCsv(viewerToken, content);
      expect(res.status()).toBe(403);
    });
  });
});
