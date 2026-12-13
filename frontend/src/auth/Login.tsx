import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';

export function Login() {
  const { operation, message, store } = useAuth();
  const busy = operation === 'login';
  const [validation, setValidation] = useState('');
  const [visible, setVisible] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = 'ورود | همبان'; heading.current?.focus(); }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const username = String(values.get('username') ?? '').trim();
    const password = String(values.get('password') ?? '');
    if (!username || !password) { setValidation('نام کاربری و رمز عبور را وارد کنید.'); return; }
    setValidation('');
    // Never retain passwords in React state or browser storage.
    (form.elements.namedItem('password') as HTMLInputElement).value = '';
    setVisible(false);
    void store.login({ username, password });
  }
  const error = validation || message;
  return <main className="auth-page"><section className="auth-card" aria-labelledby="login-title">
    <span className="brand">همبان</span><p className="auth-eyebrow">همراه کار روزانه شما</p>
    <h1 id="login-title" ref={heading} tabIndex={-1}>ورود به مجموعه</h1>
    <p>با نام کاربری و رمز عبور مجموعه خود وارد شوید.</p>
    <form onSubmit={submit} noValidate aria-busy={busy} aria-describedby={error ? 'login-message' : undefined}>
      <label htmlFor="username">نام کاربری</label>
      <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
        required disabled={busy} dir="auto" aria-required="true"/>
      <label htmlFor="password">رمز عبور</label>
      <div className="password-field"><input id="password" name="password" type={visible ? 'text' : 'password'}
        autoComplete="current-password" required disabled={busy} dir="ltr" aria-required="true"/>
        <button type="button" className="text-button" aria-controls="password" aria-pressed={visible}
          disabled={busy} onClick={() => setVisible(value => !value)}>{visible ? 'پنهان کردن' : 'نمایش'}</button></div>
      {error && <p id="login-message" className="auth-message" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'در حال ورود…' : 'ورود به همبان'}</button>
      <p className="auth-help">پس از پایان کار در دستگاه مشترک، از حساب خارج شوید.</p>
    </form>
  </section></main>;
}
