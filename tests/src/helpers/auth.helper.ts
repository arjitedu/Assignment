import { type Page, type BrowserContext } from '@playwright/test';
import { LoginPage } from '../pages/login.page';
import { USERS, type UserRole } from '../data/users';

/**
 * Perform UI login for the given role and optionally refresh the page
 * so that post-login UI components (navbar links, etc.) become visible.
 */
export async function loginAs(
  page: Page,
  role: UserRole,
  { refresh = true }: { refresh?: boolean } = {}
): Promise<void> {
  const user = USERS[role];
  const loginPage = new LoginPage(page);
  await loginPage.navigate();
  await loginPage.loginAndWait(user.email, user.password);

  // IMPORTANT: Some UI components (NavBar links, role-specific elements) are
  // only visible after a page refresh post-login. This matches the observed
  // behavior documented in the assignment requirements.
  if (refresh) {
    await page.reload({ waitUntil: 'networkidle' });
  }
}

/**
 * Load saved auth storage state into a context.
 * Used in test fixtures to avoid logging in before every test.
 */
export function authStatePath(role: UserRole): string {
  return `playwright/.auth/${role}.json`;
}
