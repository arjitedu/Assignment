import { type Page, type Locator } from '@playwright/test';
import { BasePage } from './base.page';
import type { OrderStatus } from '../data/users';

export class OrdersPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigate(): Promise<void> {
    await this.goto('/orders');
  }

  // ── Filters ───────────────────────────────────────────────────────────────

  get statusFilter(): Locator {
    return this.page.locator('select');
  }

  get customerNameFilter(): Locator {
    return this.page.getByPlaceholder('Customer name…');
  }

  get startDateFilter(): Locator {
    return this.page.locator('input[type="date"]').first();
  }

  get endDateFilter(): Locator {
    return this.page.locator('input[type="date"]').last();
  }

  async filterByStatus(status: OrderStatus | ''): Promise<void> {
    await this.statusFilter.selectOption(status);
    await this.page.waitForLoadState('networkidle');
  }

  async filterByCustomer(name: string): Promise<void> {
    await this.customerNameFilter.fill(name);
    await this.page.waitForTimeout(500); // debounce
    await this.page.waitForLoadState('networkidle');
  }

  async filterByDateRange(start: string, end: string): Promise<void> {
    await this.startDateFilter.fill(start);
    await this.endDateFilter.fill(end);
    await this.page.waitForLoadState('networkidle');
  }

  // ── Table ─────────────────────────────────────────────────────────────────

  get ordersTable(): Locator {
    return this.page.locator('table');
  }

  get tableRows(): Locator {
    return this.page.locator('table tbody tr');
  }

  get emptyState(): Locator {
    return this.page.locator('text=No orders found.');
  }

  /** Get the customer name from the nth table row (0-indexed). */
  async getCustomerName(rowIndex: number): Promise<string> {
    return this.tableRows.nth(rowIndex).locator('td').first().innerText();
  }

  /** Get the status badge text from the nth table row — returns lowercase for reliable comparison. */
  async getStatusBadge(rowIndex: number): Promise<string> {
    const text = await this.tableRows.nth(rowIndex).locator('span').innerText();
    return text.toLowerCase().trim(); // CSS text-transform:capitalize makes it "Pending" — normalize to lowercase
  }

  /** Click on a customer name link to navigate to order detail. */
  async clickOrder(rowIndex: number): Promise<void> {
    await this.tableRows.nth(rowIndex).locator('a').first().click();
  }

  /** Get number of visible table rows. */
  async getRowCount(): Promise<number> {
    return this.tableRows.count();
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  /** Returns the Delete button in row at index (only visible for admin). */
  deleteButtonAt(rowIndex: number): Locator {
    return this.tableRows.nth(rowIndex).getByRole('button', { name: /delete/i });
  }

  async deleteOrder(rowIndex: number): Promise<void> {
    // Set up dialog handler before clicking
    this.page.once('dialog', (dialog) => dialog.accept());
    await this.deleteButtonAt(rowIndex).click();
    await this.page.waitForLoadState('networkidle');
  }

  // ── Pagination ────────────────────────────────────────────────────────────

  get paginationContainer(): Locator {
    return this.page.locator('.flex.items-center.gap-2.mt-4');
  }

  get previousButton(): Locator {
    return this.page.getByRole('button', { name: 'Previous' });
  }

  get nextButton(): Locator {
    return this.page.getByRole('button', { name: 'Next' });
  }

  get pageIndicator(): Locator {
    return this.page.locator('span.text-sm.text-gray-600');
  }

  async getCurrentPageText(): Promise<string> {
    return this.pageIndicator.innerText();
  }

  // ── Loading state ─────────────────────────────────────────────────────────

  get loadingIndicator(): Locator {
    return this.page.locator('text=Loading…');
  }

  async waitForTableLoaded(): Promise<void> {
    // Wait for loading indicator to disappear
    await this.loadingIndicator.waitFor({ state: 'hidden', timeout: 10_000 });
  }
}
