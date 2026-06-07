import type { OrderStatus } from './users';

/** Minimal order shape for API test payloads.
 * Index signature allows casting to Record<string, unknown> for API client methods. */
export interface OrderPayload {
  external_id: string;
  customer_name: string;
  items: Array<{ name: string; price: number; quantity: number }>;
  status?: OrderStatus;
  [key: string]: unknown; // allows spreading as Record<string, unknown>
}

/** Generate a unique external ID to avoid constraint collisions in tests. */
export function uniqueExternalId(prefix = 'TEST'): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
}

/** A minimal valid order payload for API tests. */
export function makeOrderPayload(overrides: Partial<OrderPayload> = {}): OrderPayload {
  return {
    external_id: uniqueExternalId(),
    customer_name: 'Test Customer',
    items: [{ name: 'Widget', price: 10.0, quantity: 2 }],
    status: 'pending',
    ...overrides,
  };
}

/**
 * CSV fixture content for upload tests.
 * Ten rows — matches the seed/orders_upload.csv structure.
 */
export function makeCsvContent(externalIdPrefix = 'AUTO'): string {
  const header = 'external_id,customer_name,item_name,price,quantity';
  const ts = Date.now();
  const rows = [
    `${externalIdPrefix}-${ts}-001,Alice Upload,Widget A,10.00,2`,
    `${externalIdPrefix}-${ts}-002,Bob Upload,Gadget B,5.50,3`,
    `${externalIdPrefix}-${ts}-003,Carol Upload,Doohickey C,1.25,1`,
  ];
  return [header, ...rows].join('\n');
}
