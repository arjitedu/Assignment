import { type Page, type Locator } from '@playwright/test';
import { BasePage } from './base.page';
import * as path from 'path';

export class UploadPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  async navigate(): Promise<void> {
    await this.goto('/upload');
  }

  // ── Form elements ─────────────────────────────────────────────────────────

  get fileInput(): Locator {
    return this.page.locator('input[type="file"]');
  }

  get uploadButton(): Locator {
    return this.page.getByRole('button', { name: /upload/i });
  }

  get successMessage(): Locator {
    return this.page.locator('.bg-green-50');
  }

  get errorMessage(): Locator {
    return this.page.locator('.bg-red-50');
  }

  // ── Actions ───────────────────────────────────────────────────────────────

  /**
   * Upload a CSV file by providing its absolute path.
   * Waits for the success or error message to appear.
   */
  async uploadFile(filePath: string): Promise<void> {
    await this.fileInput.setInputFiles(filePath);
    await this.uploadButton.click();
    // Wait for either success or error response
    await Promise.race([
      this.successMessage.waitFor({ state: 'visible', timeout: 15_000 }),
      this.errorMessage.waitFor({ state: 'visible', timeout: 15_000 }),
    ]);
  }

  async getSuccessText(): Promise<string> {
    return this.successMessage.innerText();
  }

  async getErrorText(): Promise<string> {
    return this.errorMessage.innerText();
  }

  /** Parse the "Successfully created N orders." message, return N. */
  async getCreatedCount(): Promise<number> {
    const text = await this.getSuccessText();
    const match = text.match(/(\d+)/);
    return match ? parseInt(match[1], 10) : 0;
  }
}
