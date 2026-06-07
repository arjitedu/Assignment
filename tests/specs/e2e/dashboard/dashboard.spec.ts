/**
 * Dashboard page E2E tests — with proper test.step() annotations.
 * Covers: stats cards, recent orders table, navigation.
 */
import { test, expect } from '../../../src/fixtures';

test.describe('Dashboard — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('@smoke dashboard page loads with summary cards', async ({ dashboardPage }) => {
    await test.step('Wait for all stat cards to load', async () => {
      await dashboardPage.waitForStatsLoaded();
    });

    await test.step('Verify 4 summary cards are visible', async () => {
      await expect(dashboardPage.summaryCards).toHaveCount(4);
    });
  });

  test('@smoke stats cards display numeric values after load', async ({ dashboardPage }) => {
    await test.step('Wait for stats to load (no loading placeholder)', async () => {
      await dashboardPage.waitForStatsLoaded();
    });

    await test.step('Verify Total Orders is a positive integer', async () => {
      const total = await dashboardPage.getTotalOrders();
      expect(total).toBeGreaterThan(0);
    });
  });

  test('@smoke total revenue card shows dollar value', async ({ dashboardPage }) => {
    await test.step('Wait for stats to load', async () => {
      await dashboardPage.waitForStatsLoaded();
    });

    await test.step('Verify Total Revenue starts with $', async () => {
      const revenue = await dashboardPage.getTotalRevenue();
      expect(revenue).toMatch(/^\$/);
    });
  });

  test('@smoke recent orders heading and table are visible', async ({ dashboardPage }) => {
    await test.step('Verify Recent Orders section heading', async () => {
      await expect(dashboardPage.recentOrdersHeading).toBeVisible();
    });

    await test.step('Verify orders table is rendered', async () => {
      await expect(dashboardPage.ordersTable).toBeVisible();
    });
  });

  test('@regression recent orders table shows at most 10 rows', async ({ dashboardPage }) => {
    await test.step('Wait for stats and table to load', async () => {
      await dashboardPage.waitForStatsLoaded();
    });

    await test.step('Assert row count is between 1 and 10', async () => {
      const rowCount = await dashboardPage.ordersTableRows.count();
      expect(rowCount).toBeLessThanOrEqual(10);
      expect(rowCount).toBeGreaterThan(0);
    });
  });

  test('@smoke "View all orders" link navigates to /orders', async ({ page, dashboardPage }) => {
    await test.step('Verify "View all orders" link is visible', async () => {
      await expect(dashboardPage.viewAllOrdersLink).toBeVisible();
    });

    await test.step('Click link and verify navigation to /orders', async () => {
      await dashboardPage.viewAllOrdersLink.click();
      await expect(page).toHaveURL('/orders');
    });
  });

  test('@regression navbar shows Dashboard, Orders, Upload, Sign out', async ({ page }) => {
    await test.step('Verify all nav links present after login+refresh', async () => {
      await expect(page.locator('nav').getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
      await expect(page.locator('nav').getByRole('link', { name: 'Orders', exact: true })).toBeVisible();
      await expect(page.locator('nav').getByRole('link', { name: 'Upload', exact: true })).toBeVisible();
      await expect(page.locator('nav').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    });
  });
});

test.describe('Dashboard — viewer', () => {
  test.use({ storageState: 'playwright/.auth/viewer.json' });

  test('@regression viewer sees dashboard stats', async ({ page, dashboardPage }) => {
    await test.step('Navigate to dashboard as viewer', async () => {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
    });

    await test.step('Wait for stats to load', async () => {
      await dashboardPage.waitForStatsLoaded();
    });

    await test.step('Verify all 4 stat cards visible for viewer', async () => {
      await expect(dashboardPage.summaryCards).toHaveCount(4);
    });
  });
});
