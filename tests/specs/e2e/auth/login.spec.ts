/**
 * Login page E2E tests.
 * Covers: valid login for all roles, invalid credentials, form validation.
 */
import { test, expect } from '../../../src/fixtures';
import { USERS, INVALID_USER } from '../../../src/data/users';

test.describe('Login page', () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // unauthenticated

  test('@smoke valid login as admin redirects to dashboard', async ({ loginPage, page }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
      await expect(page).toHaveURL('/login');
    });

    await test.step('Enter admin credentials and submit', async () => {
      await loginPage.loginAndWait(USERS.admin.email, USERS.admin.password);
    });

    await test.step('Refresh page so post-login nav components appear', async () => {
      await page.reload({ waitUntil: 'networkidle' });
    });

    await test.step('Assert redirected to dashboard with nav visible', async () => {
      await expect(page).toHaveURL('/');
      await expect(loginPage.navOrders).toBeVisible();
      await expect(loginPage.navUpload).toBeVisible();
    });
  });

  test('@smoke valid login as editor redirects to dashboard', async ({ loginPage, page }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
    });

    await test.step('Enter editor credentials and submit', async () => {
      await loginPage.loginAndWait(USERS.editor.email, USERS.editor.password);
    });

    await test.step('Refresh and verify dashboard', async () => {
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page).toHaveURL('/');
      await expect(loginPage.navOrders).toBeVisible();
    });
  });

  test('@smoke valid login as viewer redirects to dashboard', async ({ loginPage, page }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
    });

    await test.step('Enter viewer credentials and submit', async () => {
      await loginPage.loginAndWait(USERS.viewer.email, USERS.viewer.password);
    });

    await test.step('Refresh and verify on dashboard', async () => {
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page).toHaveURL('/');
    });
  });

  test('@regression invalid credentials shows error message', async ({ loginPage }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
    });

    await test.step('Submit invalid credentials', async () => {
      await loginPage.login(INVALID_USER.email, INVALID_USER.password);
    });

    await test.step('Assert error message is shown and still on /login', async () => {
      await expect(loginPage.errorMessage).toBeVisible({ timeout: 5_000 });
      const text = await loginPage.getErrorText();
      expect(text).toContain('Invalid email or password');
    });
  });

  test('@regression wrong password shows error message', async ({ loginPage }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
    });

    await test.step('Submit valid email with wrong password', async () => {
      await loginPage.login(USERS.admin.email, 'wrongpassword');
    });

    await test.step('Assert error message appears', async () => {
      await expect(loginPage.errorMessage).toBeVisible({ timeout: 5_000 });
    });
  });

  test('@regression login form does not submit with empty fields', async ({ page, loginPage }) => {
    await test.step('Navigate to login page', async () => {
      await loginPage.navigate();
    });

    await test.step('Click submit without filling any fields', async () => {
      await loginPage.submitButton.click();
    });

    await test.step('Assert still on /login (HTML5 validation blocked submit)', async () => {
      await expect(page).toHaveURL('/login');
    });
  });

  test('@regression unauthenticated access to / redirects to /login', async ({ page }) => {
    await test.step('Navigate directly to protected route', async () => {
      await page.goto('/');
    });

    await test.step('Assert redirected to login', async () => {
      await expect(page).toHaveURL(/\/login/);
    });
  });

  test('@regression sign out clears session and redirects to login', async ({ page, loginPage }) => {
    await test.step('Login as admin', async () => {
      await loginPage.navigate();
      await loginPage.loginAndWait(USERS.admin.email, USERS.admin.password);
      await page.reload({ waitUntil: 'networkidle' });
    });

    await test.step('Sign out', async () => {
      await loginPage.signOut();
      await expect(page).toHaveURL(/\/login/);
    });

    await test.step('Verify protected routes redirect to login after sign out', async () => {
      await page.goto('/');
      await expect(page).toHaveURL(/\/login/);
    });
  });
});
