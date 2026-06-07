/** Canonical test users and their credentials. */

export type UserRole = 'admin' | 'editor' | 'viewer';
export type OrderStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface TestUser {
  email: string;
  password: string;
  role: UserRole;
}

export const USERS: Record<UserRole, TestUser> = {
  admin: {
    email: process.env.ADMIN_EMAIL ?? 'admin@example.com',
    password: process.env.ADMIN_PASSWORD ?? 'password123',
    role: 'admin',
  },
  editor: {
    email: process.env.EDITOR_EMAIL ?? 'editor@example.com',
    password: process.env.EDITOR_PASSWORD ?? 'password123',
    role: 'editor',
  },
  viewer: {
    email: process.env.VIEWER_EMAIL ?? 'viewer@example.com',
    password: process.env.VIEWER_PASSWORD ?? 'password123',
    role: 'viewer',
  },
};

export const INVALID_USER = {
  email: 'nobody@example.com',
  password: 'wrongpassword',
};
