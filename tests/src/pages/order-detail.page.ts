import { type Page, type Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class OrderDetailPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigate(orderId: string): Promise<void> {
    await this.goto(`/orders/${orderId}`);
  }

  // ── Fields ────────────────────────────────────────────────────────────────

  get customerName(): Locator {
    return this.page.locator('h1');
  }

  get statusBadge(): Locator {
    return this.page.locator('span.rounded-full');
  }

  get externalIdValue(): Locator {
    return this.page.locator('dd.font-mono');
  }

  get totalAmountValue(): Locator {
    // Second <dd> in the definition list
    return this.page.locator('dl dd').nth(1);
  }

  get createdAtValue(): Locator {
    return this.page.locator('dl dd').nth(2);
  }

  get updatedAtValue(): Locator {
    return this.page.locator('dl dd').nth(3);
  }

  // ── Items table ───────────────────────────────────────────────────────────

  get itemsTable(): Locator {
    return this.page.locator('table');
  }

  get itemRows(): Locator {
    return this.page.locator('table tbody tr');
  }

  async getItemCount(): Promise<number> {
    return this.itemRows.count();
  }

  // ── Navigation ────────────────────────────────────────────────────────────

  get backLink(): Locator {
    return this.page.getByRole('link', { name: /back to orders/i });
  }

  get errorMessage(): Locator {
    return this.page.locator('.text-red-600');
  }
}
