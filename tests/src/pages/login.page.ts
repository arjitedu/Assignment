import { type Page, type Locator } from '@playwright/test';
import { BasePage } from './base.page';

export class LoginPage extends BasePage {
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    super(page);
    this.emailInput = page.getByLabel('Email');
    this.passwordInput = page.getByLabel('Password');
    this.submitButton = page.getByRole('button', { name: /sign in/i });
    this.errorMessage = page.locator('.bg-red-50');
  }

  async navigate(): Promise<void> {
    await this.goto('/login');
  }

  /**
   * Fill credentials and submit the login form.
   * After successful login, always call page.reload() before asserting
   * dashboard/nav components — some UI elements render only after a refresh.
   */
  async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }

  async loginAndWait(email: string, password: string): Promise<void> {
    await this.login(email, password);
    // Wait for redirect away from /login
    await this.page.waitForURL((url) => !url.pathname.includes('/login'), {
      timeout: 10_000,
    });
  }

  get isErrorVisible(): Promise<boolean> {
    return this.errorMessage.isVisible();
  }

  async getErrorText(): Promise<string> {
    return this.errorMessage.innerText();
  }
}
