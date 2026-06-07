/**
 * Order Detail page E2E tests.
 * Covers: field rendering, items table, back navigation, 404 handling.
 *
 * BUG COVERAGE:
 *   F6 — timestamps displayed without timezone indication
 */
import { test, expect } from '../../../src/fixtures';

test.describe('Order Detail — admin', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });

  let firstOrderId: string;

  test.beforeAll(async ({ request }) => {
    // Get the first order ID from the API to use in navigation tests
    const { ApiClient } = await import('../../../src/api/api-client');
    const { USERS } = await import('../../../src/data/users');
    const { getAuthToken } = await import('../../../src/api/api-client');

    const token = await getAuthToken(request, USERS.admin.email, USERS.admin.password);
    const client = new ApiClient(request);
    const res = await client.listOrders(token, { page: 1, page_size: 1 });
    const data = await res.json();

    if (data.items && data.items.length > 0) {
      firstOrderId = data.items[0].id;
    }
  });

  test('@smoke order detail page renders all fields', async ({ orderDetailPage, page }) => {
    if (!firstOrderId) test.skip();

    await orderDetailPage.navigate(firstOrderId);

    // All key fields must be visible
    await expect(orderDetailPage.customerName).toBeVisible();
    await expect(orderDetailPage.statusBadge).toBeVisible();
    await expect(orderDetailPage.externalIdValue).toBeVisible();
    await expect(orderDetailPage.totalAmountValue).toBeVisible();
    await expect(orderDetailPage.createdAtValue).toBeVisible();
    await expect(orderDetailPage.updatedAtValue).toBeVisible();
  });

  test('@smoke items table is present with at least one row', async ({ orderDetailPage }) => {
    if (!firstOrderId) test.skip();

    await orderDetailPage.navigate(firstOrderId);

    await expect(orderDetailPage.itemsTable).toBeVisible();
    const itemCount = await orderDetailPage.getItemCount();
    expect(itemCount).toBeGreaterThan(0);
  });

  test('@smoke back link navigates to /orders', async ({ orderDetailPage, page }) => {
    if (!firstOrderId) test.skip();

    await orderDetailPage.navigate(firstOrderId);
    await orderDetailPage.backLink.click();
    await expect(page).toHaveURL('/orders');
  });

  // ── BUG F6: timestamps shown without timezone indication ──────────────────

  test('@bug [F6] created_at timestamp is displayed (timezone note: UTC shown as local)', async ({ orderDetailPage }) => {
    if (!firstOrderId) test.skip();

    await orderDetailPage.navigate(firstOrderId);

    const createdAt = await orderDetailPage.createdAtValue.innerText();
    // A timestamp should be non-empty
    expect(createdAt.trim().length).toBeGreaterThan(0);

    // BUG F6: The timestamp is rendered with toLocaleString() without specifying
    // timeZone, so UTC timestamps are silently displayed as local time.
    // Document the bug: no UTC/timezone label is visible
    const pageContent = await orderDetailPage.page.content();
    const hasTimezoneLabel = pageContent.includes('UTC') || pageContent.includes('GMT');
    // This assertion documents the bug: timezone label is ABSENT
    expect(hasTimezoneLabel).toBe(false);
  });

  // ── 404 handling ──────────────────────────────────────────────────────────

  test('@regression non-existent order ID shows error state', async ({ orderDetailPage }) => {
    await orderDetailPage.navigate('00000000-0000-0000-0000-000000000000');

    await expect(orderDetailPage.errorMessage).toBeVisible({ timeout: 8_000 });
    const msg = await orderDetailPage.errorMessage.innerText();
    expect(msg.toLowerCase()).toContain('not found');
  });

  // ── Total amount rendering ────────────────────────────────────────────────

  test('@regression total amount is formatted with 2 decimal places', async ({ orderDetailPage }) => {
    if (!firstOrderId) test.skip();

    await orderDetailPage.navigate(firstOrderId);

    const amount = await orderDetailPage.totalAmountValue.innerText();
    // Should be in the format $XX.XX
    expect(amount).toMatch(/^\$[\d,]+\.\d{2}$/);
  });
});
