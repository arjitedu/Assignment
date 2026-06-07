/**
 * API layer tests — Auth endpoints.
 * Covers: login success, login failure, registration, token format.
 * These run without a browser (project: api).
 */
import { test, expect } from '../../src/fixtures';
import { USERS, INVALID_USER } from '../../src/data/users';

test.describe('POST /auth/login', () => {
  test('@smoke admin login returns access_token', async ({ apiClient }) => {
    const res = await apiClient.login(USERS.admin.email, USERS.admin.password);
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.access_token).toBeTruthy();
    expect(body.token_type).toBe('bearer');
  });

  test('@smoke editor login returns access_token', async ({ apiClient }) => {
    const res = await apiClient.login(USERS.editor.email, USERS.editor.password);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.access_token).toBeTruthy();
  });

  test('@smoke viewer login returns access_token', async ({ apiClient }) => {
    const res = await apiClient.login(USERS.viewer.email, USERS.viewer.password);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.access_token).toBeTruthy();
  });

  test('@regression invalid credentials returns 401', async ({ apiClient }) => {
    const res = await apiClient.login(INVALID_USER.email, INVALID_USER.password);
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.detail).toBe('invalid credentials');
  });

  test('@regression wrong password returns 401', async ({ apiClient }) => {
    const res = await apiClient.login(USERS.admin.email, 'wrong');
    expect(res.status()).toBe(401);
  });

  test('@regression malformed email returns 422', async ({ apiClient }) => {
    const res = await apiClient.login('not-an-email', 'password123');
    expect(res.status()).toBe(422);
  });

  test('@regression empty body returns 422', async ({ apiClient }) => {
    const res = await apiClient.login('', '');
    expect(res.status()).toBe(422);
  });
});

test.describe('POST /auth/register', () => {
  test('@regression duplicate email registration returns 400', async ({ apiClient }) => {
    // Admin already exists — re-registering should fail
    const res = await apiClient.register(USERS.admin.email, 'somepassword', 'viewer');
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.detail).toContain('email already registered');
  });

  test('@regression valid registration returns 201', async ({ apiClient }) => {
    // Use a unique email to avoid collision
    const uniqueEmail = `test-${Date.now()}@example.com`;
    const res = await apiClient.register(uniqueEmail, 'password123', 'viewer');
    expect(res.status()).toBe(201);

    const body = await res.json();
    expect(body.email).toBe(uniqueEmail);
    expect(body.role).toBe('viewer');
    expect(body.id).toBeTruthy();
    // Password must NOT be returned
    expect(body.hashed_password).toBeUndefined();
    expect(body.password).toBeUndefined();
  });

  test('@regression registration with invalid role returns 422', async ({ apiClient }) => {
    const res = await apiClient.register(`role-test-${Date.now()}@example.com`, 'password', 'superadmin');
    expect(res.status()).toBe(422);
  });
});
