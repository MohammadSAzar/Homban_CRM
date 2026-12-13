import { describe, expect, it, vi } from 'vitest';
import { ApiError, createAuthApi } from './api';
import { testUser } from './testHelpers';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('browser session HTTP contract', () => {
  it('uses only relative same-origin cookie requests and rotated CSRF, never JWT headers', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ csrf_token: 'before' }))
      .mockResolvedValueOnce(json({ csrf_token: 'after' }))
      .mockResolvedValueOnce(json({ ...testUser, phone_number: 'test-only', is_workspace_owner: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = createAuthApi(fetcher);
    await api.login({ username: 'test-advisor', password: 'test-only-password' });
    expect(await api.me()).toEqual(testUser);
    await api.activity();
    await api.logout();
    expect(fetcher.mock.calls.map(call => call[0])).toEqual([
      '/api/v1/auth/session/csrf/', '/api/v1/auth/session/login/', '/api/v1/auth/me/',
      '/api/v1/auth/session/activity/', '/api/v1/auth/session/logout/',
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ username: 'test-advisor', password: 'test-only-password' });
    for (const [, init] of fetcher.mock.calls) {
      expect(init).toMatchObject({ credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store' });
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
      expect(new Headers(init?.headers).has('X-Workspace-Slug')).toBe(false);
    }
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('X-CSRFToken')).toBe('before');
    expect(new Headers(fetcher.mock.calls[3][1]?.headers).get('X-CSRFToken')).toBe('after');
    expect(new Headers(fetcher.mock.calls[4][1]?.headers).get('X-CSRFToken')).toBe('after');
  });

  it('bootstraps CSRF for restored sessions, coalescing concurrent requests', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async path => String(path).endsWith('csrf/')
      ? json({ csrf_token: 'restored' }) : new Response(null, { status: 204 }));
    const api = createAuthApi(fetcher);
    await Promise.all([api.activity(), api.activity()]);
    expect(fetcher.mock.calls.filter(call => String(call[0]).endsWith('csrf/'))).toHaveLength(1);
  });

  it('does not replay a rejected POST; the next explicit request obtains fresh CSRF', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ csrf_token: 'stale' }))
      .mockResolvedValueOnce(json({ detail: 'denied' }, 403))
      .mockResolvedValueOnce(json({ csrf_token: 'fresh' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = createAuthApi(fetcher);
    await expect(api.logout()).rejects.toMatchObject({ status: 403 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await api.logout();
    expect(new Headers(fetcher.mock.calls[3][1]?.headers).get('X-CSRFToken')).toBe('fresh');
  });

  it('distinguishes HTTP denial, malformed data and network outage', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ workspace_mode: 'invented' }))
      .mockRejectedValueOnce(new TypeError('test network outage'));
    const api = createAuthApi(fetcher);
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    await expect(api.me()).rejects.toMatchObject({ status: 502 });
    await expect(api.me()).rejects.toEqual(new ApiError(0));
  });
});
