import { type Page, type Locator } from '@playwright/test';

/**
 * BasePage — inherited by every page object.
 * Provides common navigation and utility methods.
 */
export class BasePage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** Navigate to an absolute or relative URL and wait for network idle. */
  async goto(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: 'networkidle' });
  }

  /** Reload and wait for network idle (needed for post-login UI components). */
  async reload(): Promise<void> {
    await this.page.reload({ waitUntil: 'networkidle' });
  }

  /** Wait for an element to be visible. */
  async waitForVisible(locator: Locator, timeout = 10_000): Promise<void> {
    await locator.waitFor({ state: 'visible', timeout });
  }

  /** Return current page URL path. */
  get currentPath(): string {
    return new URL(this.page.url()).pathname;
  }

  // ── NavBar helpers ───────────────────────────────────────────────────────
  // IMPORTANT: All nav locators are scoped to <nav> element with exact:true.
  // Without this, Playwright's substring matching finds "View all orders →"
  // on the Dashboard page when searching for "Orders", causing strict mode
  // violations (2 elements found instead of 1).

  get nav(): Locator {
    return this.page.locator('nav');
  }

  get navDashboard(): Locator {
    return this.nav.getByRole('link', { name: 'Dashboard', exact: true });
  }

  get navOrders(): Locator {
    return this.nav.getByRole('link', { name: 'Orders', exact: true });
  }

  get navUpload(): Locator {
    return this.nav.getByRole('link', { name: 'Upload', exact: true });
  }

  get navSignOut(): Locator {
    return this.nav.getByRole('button', { name: 'Sign out', exact: true });
  }

  async signOut(): Promise<void> {
    await this.navSignOut.click();
    await this.page.waitForURL('**/login');
  }
}
