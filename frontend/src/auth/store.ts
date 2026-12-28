import { ApiError, type AuthApi, type Credentials, type CurrentUser } from './api';

export type AuthSignal = 'signed-out' | 'session-changed';
export interface AuthState {
  status: 'loading' | 'revalidating' | 'anonymous' | 'authenticated' | 'unavailable';
  user: CurrentUser | null;
  operation: 'login' | 'logout' | null;
  message: string;
  logoutFailed: boolean;
}

// Scope local screen state only. The API still authorizes each request.
export function sessionScope(user: CurrentUser) {
  return JSON.stringify([user.id, user.workspace_id, user.role, user.workspace_mode]);
}

export const messages = {
  unavailable: 'ارتباط با سامانه برقرار نشد. دوباره تلاش کنید؛ وضعیت نشست شما هنوز مشخص نیست.',
  forbidden: 'دسترسی این درخواست تأیید نشد. دوباره تلاش کنید یا با پشتیبانی مجموعه تماس بگیرید.',
  invalid: 'نام کاربری یا رمز عبور نادرست است، یا حساب و مجموعه دسترسی فعال ندارند.',
  expired: 'نشست شما معتبر نیست یا پایان یافته است. دوباره وارد شوید.',
  csrf: 'اعتبار درخواست تأیید نشد. دوباره تلاش کنید تا اطلاعات امنیتی تازه شود.',
  logoutFailed: 'خروج از حساب تأیید نشد. برای پایان دادن به نشست، خروج را دوباره امتحان کنید.',
};

export class AuthStore {
  private state: AuthState = { status: 'loading', user: null, operation: null, message: '', logoutFailed: false };
  private listeners = new Set<() => void>();
  private generation = 0;
  private checkFlight: Promise<void> | null = null;
  private activityFlight: Promise<void> | null = null;
  private unauthorizedGeneration = -1;

  constructor(private api: AuthApi, private publish: (signal: AuthSignal) => void = () => {}) {}
  getSnapshot = () => this.state;
  csrf = () => this.api.csrf();
  clearCsrf = () => this.api.clear();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(status: AuthState['status'], message = '', user: CurrentUser | null = null,
              operation: AuthState['operation'] = null, logoutFailed = false) {
    this.state = { status, user, operation, message, logoutFailed };
    this.listeners.forEach(listener => listener());
  }
  private invalidate() {
    this.generation += 1;
    this.checkFlight = null;
    this.activityFlight = null;
    this.api.clear();
  }
  private failure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      this.invalidate();
      this.set('anonymous', messages.expired);
    } else this.set('unavailable', error instanceof ApiError && error.status === 403 ? messages.forbidden : messages.unavailable);
  }

  check = (mode: 'blocking' | 'foreground' = 'blocking'): Promise<void> => {
    if (this.state.operation) return Promise.resolve();
    if (this.checkFlight) return this.checkFlight;
    const version = this.generation;
    const previous = mode === 'foreground' && this.state.status === 'authenticated' ? this.state.user : null;
    if (previous) this.set('revalidating', '', previous);
    else this.set('loading');
    const flight = this.api.me().then(user => {
      if (version !== this.generation || (previous && this.state.status !== 'revalidating')) return;
      if (previous && sessionScope(previous) !== sessionScope(user)) this.invalidate();
      this.set('authenticated', '', user);
    }).catch(error => { if (version === this.generation) this.failure(error); })
      .finally(() => { if (this.checkFlight === flight) this.checkFlight = null; });
    this.checkFlight = flight;
    return flight;
  };

  // A protected GET may trigger one automatic recheck per session generation.
  // check() remounts protected routes: repeated endpoint 401s must not form a loop.
  checkAfterUnauthorized = (): Promise<void> => {
    if (this.unauthorizedGeneration === this.generation) return Promise.resolve();
    this.unauthorizedGeneration = this.generation;
    return this.check();
  };

  login = async (credentials: Credentials): Promise<void> => {
    if (this.state.operation) return;
    this.invalidate();
    const version = this.generation;
    this.set('anonymous', '', null, 'login');
    let accepted = false;
    try {
      await this.api.login(credentials);
      accepted = true;
      if (version !== this.generation) return;
      const user = await this.api.me();
      if (version !== this.generation) return;
      this.set('authenticated', '', user);
      this.publish('session-changed');
    } catch (error) {
      if (version !== this.generation) return;
      if (accepted) { this.failure(error); return; }
      if (error instanceof ApiError && [400, 401, 403].includes(error.status)) {
        this.set('anonymous', error.status === 403 ? messages.csrf : messages.invalid);
      } else this.set('unavailable', messages.unavailable);
    }
  };

  logout = async (): Promise<void> => {
    if (this.state.operation) return;
    this.invalidate(); // Invalidate pending me/activity before sending logout.
    const version = this.generation;
    this.set('loading', '', null, 'logout');
    try {
      await this.api.logout();
      if (version !== this.generation) return;
      this.invalidate();
      this.set('anonymous', 'از حساب خارج شدید.');
      this.publish('signed-out');
    } catch (error) {
      if (version !== this.generation) return;
      if (error instanceof ApiError && error.status === 401) {
        this.invalidate();
        this.set('anonymous', messages.expired); // Not a claim that logout succeeded.
        this.publish('signed-out');
      } else this.set('unavailable', messages.logoutFailed, null, null, true);
    }
  };

  activity = (): Promise<void> => {
    if (this.state.status !== 'authenticated' || this.state.operation) return Promise.resolve();
    if (this.activityFlight) return this.activityFlight;
    const version = this.generation;
    const flight = this.api.activity().catch(error => {
      if (version === this.generation) this.failure(error);
    }).finally(() => { if (this.activityFlight === flight) this.activityFlight = null; });
    this.activityFlight = flight;
    return flight;
  };

  receive = (signal: AuthSignal) => {
    this.invalidate();
    if (signal === 'signed-out') this.set('anonymous', 'نشست حساب در زبانه دیگری پایان یافت.');
    else { this.set('loading'); void this.check(); }
  };
}
