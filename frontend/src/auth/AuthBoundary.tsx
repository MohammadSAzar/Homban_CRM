import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { destinations, isFileId, quickActions } from '../navigation';
import { useAuth } from './AuthProvider';
import { Login } from './Login';
import { sessionScope } from './store';
import { ToastProvider } from '../feedback/Toast';

export function safeReturnPath(value: unknown): string {
  if (value === '/add/file') return '/files/new';
  if (typeof value === 'string' && value.startsWith('/files/') &&
      isFileId(value.endsWith('/edit') ? value.slice(7, -5) : value.slice(7))) return value;
  return typeof value === 'string' && [...destinations, ...quickActions].some(item => item.path === value) ? value : '/';
}

export function AuthBoundary({ children }: { children: ReactNode }) {
  const { status, user, operation, message, logoutFailed, store } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (status === 'loading') document.title = 'بررسی نشست | همبان';
    if (status === 'unavailable') document.title = 'ارتباط با سامانه | همبان';
  }, [status]);
  if (status === 'loading') return <main className="auth-page"><section className="auth-card" role="status" aria-live="polite">
    <span className="brand">همبان</span><p>{operation === 'logout' ? 'در حال خروج از حساب…' : 'در حال بررسی نشست شما…'}</p>
  </section></main>;
  if (status === 'unavailable') return <main className="auth-page"><section className="auth-card">
    <h1>ارتباط با سامانه</h1><p role="alert">{message}</p>
    <div className="auth-buttons">{logoutFailed && <button className="primary-button" onClick={() => void store.logout()}>تلاش دوباره برای خروج</button>}
      <button className="secondary-button" onClick={() => void store.check()}>بررسی دوباره نشست</button></div>
  </section></main>;
  if (status === 'anonymous') {
    if (location.pathname !== '/login') return <Navigate replace to="/login" state={{ from: safeReturnPath(location.pathname) }}/>;
    return <Login/>;
  }
  if (location.pathname === '/login') {
    const state: unknown = location.state;
    const from = state && typeof state === 'object' && 'from' in state ? state.from : undefined;
    return <Navigate replace to={safeReturnPath(from)}/>;
  }
  if (!user) return null;
  // Keep the same screen mounted but inaccessible while checking a returning tab.
  const pending = status === 'revalidating';
  return <>
    {pending && <p role="status">در حال بررسی نشست شما…</p>}
    <div key={sessionScope(user)} hidden={pending}>
      <ToastProvider suspended={pending}>{children}</ToastProvider>
    </div>
  </>;
}
