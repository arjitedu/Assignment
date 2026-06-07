import { type Page, type Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class DashboardPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigate(): Promise<void> {
    await this.goto('/');
  }

  // ── Summary cards ─────────────────────────────────────────────────────────

  get totalOrdersCard(): Locator {
    return this.page.locator('text=Total Orders').locator('..').locator('p.text-2xl');
  }

  get pendingCard(): Locator {
    return this.page.locator('text=Pending').locator('..').locator('p.text-2xl');
  }

  get completedCard(): Locator {
    return this.page.locator('text=Completed').locator('..').locator('p.text-2xl');
  }

  get revenueCard(): Locator {
    return this.page.locator('text=Total Revenue').locator('..').locator('p.text-2xl');
  }

  /** All four summary card containers */
  get summaryCards(): Locator {
    return this.page.locator('.grid > .bg-white.border.rounded.p-4');
  }

  // ── Recent orders table ───────────────────────────────────────────────────

  get recentOrdersHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Recent Orders' });
  }

  get ordersTable(): Locator {
    return this.page.locator('table');
  }

  get ordersTableRows(): Locator {
    return this.page.locator('table tbody tr');
  }

  get viewAllOrdersLink(): Locator {
    return this.page.getByRole('link', { name: /view all orders/i });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /** Wait until stats cards show numeric values (not "…" loading placeholder). */
  async waitForStatsLoaded(): Promise<void> {
    // Cards display "…" while loading; wait until they show a number
    await this.page.waitForFunction(() => {
      const cards = document.querySelectorAll('.grid .text-2xl');
      return Array.from(cards).every((el) => el.textContent !== '…');
    }, undefined, { timeout: 15_000 });
  }

  async getTotalOrders(): Promise<number> {
    const text = await this.totalOrdersCard.innerText();
    return parseInt(text.trim(), 10);
  }

  async getTotalRevenue(): Promise<string> {
    return this.revenueCard.innerText();
  }
}
