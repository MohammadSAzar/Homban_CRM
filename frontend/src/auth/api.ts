export interface CurrentUser {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  role: string;
  role_display: string;
  workspace_id: string;
  workspace_name: string;
  workspace_mode: 'personal' | 'team' | null;
}

export interface Credentials { username: string; password: string }
export class ApiError extends Error {
  constructor(public readonly status: number) {
    super('Authentication request failed');
  }
}

export interface AuthApi {
  csrf(): Promise<string>;
  me(): Promise<CurrentUser>;
  login(credentials: Credentials): Promise<void>;
  logout(): Promise<void>;
  activity(): Promise<void>;
  clear(): void;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function csrfToken(value: unknown): string {
  if (!object(value) || typeof value.csrf_token !== 'string' || !value.csrf_token) throw new ApiError(502);
  return value.csrf_token;
}

function currentUser(value: unknown): CurrentUser {
  const keys = ['id', 'username', 'first_name', 'last_name', 'role', 'role_display', 'workspace_id', 'workspace_name'] as const;
  if (!object(value) || keys.some(key => typeof value[key] !== 'string') ||
      ![null, 'personal', 'team'].includes(value.workspace_mode as string | null)) throw new ApiError(502);
  // Deliberately omit phone_number and is_workspace_owner: the shell needs neither.
  return Object.fromEntries([...keys.map(key => [key, value[key]]), ['workspace_mode', value.workspace_mode]]) as unknown as CurrentUser;
}

export function createAuthApi(fetcher: typeof fetch = globalThis.fetch.bind(globalThis)): AuthApi {
  let token: string | null = null;
  let generation = 0;
  let csrfFlight: Promise<string> | null = null;

  async function request(path: 'me/' | 'session/csrf/' | 'session/login/' | 'session/logout/' | 'session/activity/', body?: unknown, csrf?: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetcher(`/api/v1/auth/${path}`, {
        method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin',
        mode: 'same-origin', redirect: 'error', cache: 'no-store', signal: controller.signal,
        headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(csrf ? { 'X-CSRFToken': csrf } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new ApiError(response.status);
      if (response.status === 204) return undefined;
      try { return await response.json(); } catch { throw new ApiError(502); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0);
    } finally { clearTimeout(timeout); }
  }

  function clear() { generation += 1; token = null; csrfFlight = null; }
  function csrf(): Promise<string> {
    if (token) return Promise.resolve(token);
    if (csrfFlight) return csrfFlight;
    const version = generation;
    const flight = request('session/csrf/').then(value => {
      const next = csrfToken(value);
      if (version !== generation) throw new ApiError(0);
      token = next;
      return next;
    }).finally(() => { if (csrfFlight === flight) csrfFlight = null; });
    csrfFlight = flight;
    return flight;
  }

  async function post(path: 'session/login/' | 'session/logout/' | 'session/activity/', body: unknown) {
    try { return await request(path, body, await csrf()); }
    catch (error) {
      if (error instanceof ApiError && error.status === 403) clear();
      // No automatic mutation replay. The next explicit attempt bootstraps CSRF.
      throw error;
    }
  }

  return {
    csrf,
    me: async () => currentUser(await request('me/')),
    login: async credentials => {
      clear();
      const version = generation;
      const next = csrfToken(await post('session/login/', credentials));
      if (version === generation) token = next;
    },
    logout: async () => { await post('session/logout/', {}); clear(); },
    activity: async () => { await post('session/activity/', {}); },
    clear,
  };
}
