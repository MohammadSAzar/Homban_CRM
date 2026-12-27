// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { AuthProvider } from './AuthProvider';
import { AuthBoundary, safeReturnPath } from './AuthBoundary';
import { AuthStore, messages } from './store';
import { deferred, fakeApi, testUser } from './testHelpers';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('BroadcastChannel', undefined);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(store: AuthStore, path = '/files') {
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><AuthProvider store={store}>
    <AuthBoundary><h1>فضای محافظت‌شده</h1></AuthBoundary>
  </AuthProvider></MemoryRouter>));
}
function input(name: string) { return host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!; }
async function submit() {
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
}

describe('login and route boundary', () => {
  it('protects routes, labels inputs and rejects blank credentials locally', async () => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValue(new ApiError(401));
    await render(new AuthStore(api));
    expect(host.textContent).not.toContain('فضای محافظت‌شده');
    expect(host.querySelector('label[for="username"]')?.textContent).toBe('نام کاربری');
    expect(input('password').type).toBe('password');
    expect(input('password').autocomplete).toBe('current-password');
    await submit();
    expect(api.login).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('نام کاربری و رمز عبور را وارد کنید');
  });

  it('submits real contract fields, clears the password, blocks duplicate submission and loads me', async () => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(401)).mockResolvedValue(testUser);
    const pending = deferred<void>();
    vi.mocked(api.login).mockReturnValue(pending.promise);
    await render(new AuthStore(api));
    input('username').value = ' test-advisor ';
    input('password').value = ' test-only-password ';
    await submit();
    expect(api.login).toHaveBeenCalledWith({ username: 'test-advisor', password: ' test-only-password ' });
    expect(input('password').value).toBe('');
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    await submit();
    expect(api.login).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve());
    expect(host.textContent).toContain('فضای محافظت‌شده');
    expect(host.querySelector('form')).toBeNull();
  });

  it('shows invalid credentials without rendering protected content', async () => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(401));
    vi.mocked(api.login).mockRejectedValueOnce(new ApiError(401));
    await render(new AuthStore(api), '/login');
    input('username').value = 'test';
    input('password').value = 'test-only';
    await submit();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(messages.invalid);
    expect(input('password').value).toBe('');
    expect(host.textContent).not.toContain('فضای محافظت‌شده');
  });

  it('restores an existing session without showing a login form', async () => {
    const api = fakeApi();
    await render(new AuthStore(api));
    expect(host.textContent).toContain('فضای محافظت‌شده');
    expect(host.querySelector('form')).toBeNull();
    expect(api.login).not.toHaveBeenCalled();
  });

  it('shows outage and allows retry without an automatic login redirect', async () => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(0)).mockResolvedValue(testUser);
    await render(new AuthStore(api));
    expect(host.querySelector('form')).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(messages.unavailable);
    await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
    expect(host.textContent).toContain('فضای محافظت‌شده');
  });

  it('removes protected content when another tab logs out', async () => {
    const store = new AuthStore(fakeApi());
    await render(store);
    await act(async () => store.receive('signed-out'));
    expect(host.textContent).not.toContain('فضای محافظت‌شده');
    expect(host.querySelector('form')).not.toBeNull();
  });

  it('only accepts existing local advisor return routes', () => {
    expect(safeReturnPath('/files')).toBe('/files');
    const detail = '/files/00000000-0000-4000-8000-000000000001';
    expect(safeReturnPath(detail)).toBe(detail);
    for (const path of ['https://foreign.example', '//foreign.example', '/admin/', '/login', null,
      '/files/bad', detail + '/edit', detail + '?redirect=/', detail + '#fragment', detail + '%2F']) {
      expect(safeReturnPath(path)).toBe('/');
    }
  });
});
