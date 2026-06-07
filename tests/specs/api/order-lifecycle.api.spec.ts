/**
 * Order Full Lifecycle Tests — DB data integrity
 *
 * Tests the complete order lifecycle from creation to deletion,
 * verifying data integrity at every step via API:
 *
 * create → verify → update status → re-verify → update name → re-verify → delete → re-verify
 *
 * Also tests:
 * - Stats update correctly at each lifecycle step
 * - Order appears in list with correct data
 * - Pagination is consistent before/after operations
 * - All status transitions and their effect on stats
 */
import { test, expect } from '../../src/fixtures';
import { makeOrderPayload, uniqueExternalId } from '../../src/data/orders';

test.describe('Order full lifecycle — data integrity', () => {

  test('@regression complete lifecycle: create → read → update → delete', async ({
    apiClient, adminToken,
  }) => {
    // ── Step 1: Create ───────────────────────────────────────────────────────
    const payload = makeOrderPayload({
      customer_name: 'Lifecycle Test Customer',
      status: 'pending',
      items: [{ name: 'Widget', price: 25.00, quantity: 2 }],
    });
    const createRes = await apiClient.createOrder(adminToken, payload as Record<string, unknown>);
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    const orderId = created.id;

    expect(created.customer_name).toBe('Lifecycle Test Customer');
    expect(created.status).toBe('pending');
    expect(created.total_amount).toBeCloseTo(50.00, 2);
    expect(created.external_id).toBe(payload.external_id);

    // ── Step 2: Read ─────────────────────────────────────────────────────────
    const getRes = await apiClient.getOrder(adminToken, orderId);
    expect(getRes.status()).toBe(200);
    const fetched = await getRes.json();
    expect(fetched.id).toBe(orderId);
    expect(fetched.customer_name).toBe(created.customer_name);
    expect(fetched.status).toBe('pending');

    // ── Step 3: Verify in list ────────────────────────────────────────────────
    const listRes = await apiClient.listOrders(adminToken, { customer_name: 'Lifecycle Test Customer' });
    const listData = await listRes.json();
    const found = listData.items.find((o: { id: string }) => o.id === orderId);
    expect(found).toBeDefined();
    expect(found.status).toBe('pending');

    // ── Step 4: Update status ─────────────────────────────────────────────────
    const updateRes = await apiClient.updateOrder(adminToken, orderId, { status: 'processing' });
    expect(updateRes.status()).toBe(200);
    const updated = await updateRes.json();
    expect(updated.status).toBe('processing');
    expect(updated.updated_at).toBeDefined();

    // ── Step 5: Verify updated in GET ─────────────────────────────────────────
    const getUpdated = await apiClient.getOrder(adminToken, orderId);
    expect((await getUpdated.json()).status).toBe('processing');

    // ── Step 6: Update customer_name ──────────────────────────────────────────
    const renameRes = await apiClient.updateOrder(adminToken, orderId, {
      customer_name: 'Renamed Customer',
    });
    expect(renameRes.status()).toBe(200);
    expect((await renameRes.json()).customer_name).toBe('Renamed Customer');

    // ── Step 7: Update to completed ──────────────────────────────────────────
    await apiClient.updateOrder(adminToken, orderId, { status: 'completed' });

    // ── Step 8: Delete (soft) ────────────────────────────────────────────────
    const deleteRes = await apiClient.deleteOrder(adminToken, orderId);
    expect(deleteRes.status()).toBe(204);

    // ── Step 9: Verify soft-deleted — status is 'failed', still exists ───────
    const afterDelete = await apiClient.getOrder(adminToken, orderId);
    expect(afterDelete.status()).toBe(200);
    const afterDeleteBody = await afterDelete.json();
    expect(afterDeleteBody.status).toBe('failed');
    expect(afterDeleteBody.customer_name).toBe('Renamed Customer'); // other fields unchanged
    expect(afterDeleteBody.total_amount).toBeCloseTo(50.00, 2);     // amount unchanged
  });

  test('@regression stats reflect each lifecycle step', async ({
    apiClient, adminToken, testData,
  }) => {
    const statsBefore = await (await apiClient.getStats(adminToken)).json();

    // Create pending order
    // NOTE: Use >= not exact counts — parallel tests may also create orders simultaneously
    const order = await testData.createOrder({ status: 'pending' });
    const after1 = await (await apiClient.getStats(adminToken)).json();
    expect(after1.total_orders).toBeGreaterThanOrEqual(statsBefore.total_orders + 1);
    expect(after1.by_status.pending).toBeGreaterThanOrEqual(statsBefore.by_status.pending + 1);

    // Update to processing
    await apiClient.updateOrder(adminToken, order.id as string, { status: 'processing' });
    const after2 = await (await apiClient.getStats(adminToken)).json();
    expect(after2.by_status.processing).toBeGreaterThanOrEqual(statsBefore.by_status.processing + 1);

    // Update to completed
    await apiClient.updateOrder(adminToken, order.id as string, { status: 'completed' });
    const after3 = await (await apiClient.getStats(adminToken)).json();
    expect(after3.by_status.completed).toBeGreaterThanOrEqual(statsBefore.by_status.completed + 1);

    // Delete (sets to failed)
    await apiClient.deleteOrder(adminToken, order.id as string);
    const after4 = await (await apiClient.getStats(adminToken)).json();
    expect(after4.by_status.failed).toBeGreaterThanOrEqual(statsBefore.by_status.failed + 1);
    expect(after4.total_orders).toBeGreaterThanOrEqual(statsBefore.total_orders + 1);
  });

  test('@regression order created via CSV appears in list with correct data', async ({
    apiClient, adminToken,
  }) => {
    const extId = `LIFECYCLE-CSV-${Date.now()}`;
    const csv = `external_id,customer_name,item_name,price,quantity\n${extId},CSV Lifecycle,Widget,15.00,3`;

    await apiClient.uploadCsv(adminToken, csv);

    // Find the uploaded order
    const listRes = await apiClient.listOrders(adminToken, { customer_name: 'CSV Lifecycle' });
    const listData = await listRes.json();
    const order = listData.items.find((o: { external_id: string }) => o.external_id === extId);

    expect(order).toBeDefined();
    expect(order.customer_name).toBe('CSV Lifecycle');
    expect(order.status).toBe('pending'); // default status for CSV uploads
    expect(Math.abs(order.total_amount - 45.00)).toBeLessThan(0.01); // 15 * 3
    expect(order.items[0].name).toBe('Widget');
    expect(order.items[0].price).toBeCloseTo(15.00, 2);
    expect(order.items[0].quantity).toBe(3);
  });

  test('@regression all status transitions are valid', async ({
    apiClient, adminToken, testData,
  }) => {
    const order = await testData.createOrder({ status: 'pending' });
    const id = order.id as string;

    // All transitions
    const flow = [
      'pending', 'processing', 'completed', 'failed',
      'pending', 'completed', 'processing', 'pending',
    ];

    for (const status of flow) {
      const res = await apiClient.updateOrder(adminToken, id, { status });
      expect(res.status()).toBe(200);
      const body = await res.json();
      expect(body.status).toBe(status);
    }
  });

  test('@regression pagination consistent before and after creating orders', async ({
    apiClient, adminToken, testData,
  }) => {
    const before = await (await apiClient.listOrders(adminToken, { page: 1, page_size: 5 })).json();
    const totalBefore = before.total;

    // Create 3 orders
    await testData.createOrder();
    await testData.createOrder();
    await testData.createOrder();

    const after = await (await apiClient.listOrders(adminToken, { page: 1, page_size: 5 })).json();
    // Use >= because parallel tests may also have created orders in the same window
    expect(after.total).toBeGreaterThanOrEqual(totalBefore + 3);
    expect(after.total_pages).toBeGreaterThanOrEqual(before.total_pages);
  });
});
