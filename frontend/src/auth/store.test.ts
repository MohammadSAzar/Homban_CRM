import { describe, expect, it, vi } from 'vitest';
import { ApiError, type CurrentUser } from './api';
import { AuthStore, messages } from './store';
import { deferred, fakeApi, testUser } from './testHelpers';

describe('session lifecycle', () => {
  it('restores from me on startup and a new application instance without login', async () => {
    const api = fakeApi();
    const first = new AuthStore(api);
    await Promise.all([first.check(), first.check()]);
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(first.getSnapshot()).toMatchObject({ status: 'authenticated', user: testUser });
    const reloaded = new AuthStore(api);
    await reloaded.check();
    expect(reloaded.getSnapshot().status).toBe('authenticated');
    expect(api.login).not.toHaveBeenCalled();
    expect(api.activity).not.toHaveBeenCalled();
  });

  it.each([401, 403, 0, 503])('handles bootstrap status %s without confusing outage and logout', async status => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValue(new ApiError(status));
    const store = new AuthStore(api);
    await store.check();
    expect(store.getSnapshot().status).toBe(status === 401 ? 'anonymous' : 'unavailable');
    expect(api.logout).not.toHaveBeenCalled();
  });

  it('keeps invalid credentials distinct from a successful login followed by outage', async () => {
    const api = fakeApi();
    const store = new AuthStore(api);
    vi.mocked(api.login).mockRejectedValueOnce(new ApiError(401));
    await store.login({ username: 'test', password: 'test-only' });
    expect(store.getSnapshot()).toMatchObject({ status: 'anonymous', message: messages.invalid });
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(0));
    await store.login({ username: 'test', password: 'test-only' });
    expect(store.getSnapshot().status).toBe('unavailable');
    await store.check();
    expect(store.getSnapshot().status).toBe('authenticated');
  });

  it('ignores a delayed current-user response after successful logout', async () => {
    const api = fakeApi();
    const publish = vi.fn();
    const store = new AuthStore(api, publish);
    await store.check();
    const late = deferred<CurrentUser>();
    vi.mocked(api.me).mockReturnValueOnce(late.promise);
    const check = store.check();
    await store.logout();
    late.resolve(testUser);
    await check;
    expect(store.getSnapshot()).toMatchObject({ status: 'anonymous', user: null });
    expect(publish).toHaveBeenCalledWith('signed-out');
  });

  it('does not announce successful logout after network failure and allows retry', async () => {
    const api = fakeApi();
    const publish = vi.fn();
    const store = new AuthStore(api, publish);
    await store.check();
    vi.mocked(api.logout).mockRejectedValueOnce(new ApiError(0));
    await store.logout();
    expect(store.getSnapshot()).toMatchObject({ status: 'unavailable', logoutFailed: true, message: messages.logoutFailed });
    expect(publish).not.toHaveBeenCalled();
    await store.logout();
    expect(store.getSnapshot().status).toBe('anonymous');
    expect(publish).toHaveBeenCalledWith('signed-out');
  });

  it('reports an already invalid session without claiming a successful logout', async () => {
    const api = fakeApi();
    const store = new AuthStore(api);
    vi.mocked(api.logout).mockRejectedValueOnce(new ApiError(401));
    await store.logout();
    expect(store.getSnapshot()).toMatchObject({ status: 'anonymous', message: messages.expired });
  });

  it('cross-tab logout invalidates pending login and current-user results', async () => {
    const api = fakeApi();
    const late = deferred<void>();
    vi.mocked(api.login).mockReturnValueOnce(late.promise);
    const store = new AuthStore(api);
    const login = store.login({ username: 'test', password: 'test-only' });
    store.receive('signed-out');
    late.resolve();
    await login;
    expect(store.getSnapshot().status).toBe('anonymous');
    expect(api.me).not.toHaveBeenCalled();
  });

  it('cross-tab new login reloads identity rather than trusting a message payload', async () => {
    const api = fakeApi();
    const store = new AuthStore(api);
    store.receive('session-changed');
    await store.check();
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().user).toEqual(testUser);
  });

  it('activity cannot restore logged-out state or renew an anonymous session', async () => {
    const api = fakeApi();
    const store = new AuthStore(api);
    await store.activity();
    expect(api.activity).not.toHaveBeenCalled();
    await store.check();
    const late = deferred<void>();
    vi.mocked(api.activity).mockReturnValueOnce(late.promise);
    const activity = store.activity();
    await store.logout();
    late.reject(new ApiError(503));
    await activity;
    expect(store.getSnapshot().status).toBe('anonymous');
  });

  it('handles server expiry during foreground activity without pretending renewal succeeded', async () => {
    const api = fakeApi();
    const store = new AuthStore(api);
    await store.check();
    vi.mocked(api.activity).mockRejectedValueOnce(new ApiError(401));
    await store.activity();
    expect(store.getSnapshot()).toMatchObject({ status: 'anonymous', user: null, message: messages.expired });
  });
});
