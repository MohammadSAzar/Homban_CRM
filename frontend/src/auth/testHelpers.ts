import { vi } from 'vitest';
import type { AuthApi, CurrentUser } from './api';

// Isolated test data only. Production imports never reference this module.
export const testUser: CurrentUser = {
  id: '00000000-0000-4000-8000-000000000003', username: 'test-advisor', first_name: 'کاربر', last_name: 'آزمایشی',
  role: 'consultant', role_display: 'مشاور', workspace_id: 'test-workspace',
  workspace_name: 'مجموعه آزمایشی', workspace_mode: 'personal',
};
export function fakeApi(): AuthApi {
  return { csrf: vi.fn().mockResolvedValue('test-csrf'), me: vi.fn().mockResolvedValue(testUser), login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined), activity: vi.fn().mockResolvedValue(undefined), clear: vi.fn() };
}
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
