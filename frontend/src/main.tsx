import { StrictMode, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { destinations, initialDestination, quickActions } from './navigation';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { AuthBoundary } from './auth/AuthBoundary';
import { FilesPage } from './files/FilesPage';
import './styles.css';

function Navigation({ label, className }: { label: string; className: string }) {
  return <nav aria-label={label} className={className}>{destinations.map(item =>
    <NavLink key={item.path} to={item.path}>{item.label}</NavLink>)}</nav>;
}
function Placeholder({ title }: { title: string }) {
  return <section className="panel"><span className="badge">در دست آماده‌سازی</span>
    <h1>{title}</h1><p>این صفحه هنوز آماده استفاده نیست. در این نسخه امکان ثبت یا مشاهده اطلاعات وجود ندارد.</p>
    <Link to="/home">بازگشت به خانه</Link></section>;
}
function Home() {
  return <section className="panel"><span className="badge">فضای مشاور</span><h1>امروز از کجا شروع کنیم؟</h1>
    <p>مسیرهای اصلی کار شما، در یک نگاه.</p><div className="actions">{quickActions.map(action =>
      <Link className="action" key={action.path} to={action.path}>{action.label}<small>به‌زودی</small></Link>)}</div>
    <p className="notice">مشاهده فهرست فایل‌ها فعال است؛ مسیرهای ثبت اطلاعات هنوز آماده نیستند.</p></section>;
}
function App() {
  const { user, store } = useAuth();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
    main.current?.focus();
    document.title = `${[...destinations, ...quickActions].find(item => item.path === location.pathname)?.label ?? 'همبان'} | همبان`;
  }, [location.pathname]);
  return <><a className="skip" href="#content">رفتن به محتوای اصلی</a>
    <aside className="sidebar"><strong className="brand">همبان</strong><p>فضای مشاور</p>
      <Navigation label="ناوبری اصلی دسکتاپ" className="desktop-nav"/>
      <small>فضای اختصاصی مدیران در مراحل بعد طراحی می‌شود.</small></aside>
    <div className="workspace"><header><Link className="brand" to="/">همبان</Link>
      <div className="session-identity"><strong>{[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username}</strong>
        <span>{user?.workspace_name} · {user?.role_display}</span>
        {user?.workspace_mode === null && <small>نوع مجموعه هنوز مشخص نشده است.</small>}</div>
      <button type="button" className="secondary-button logout-button" onClick={() => void store.logout()}>خروج از حساب</button>
      <details ref={menu} className="quick-add" onKeyDown={event => {
        if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
      }}><summary>＋ افزودن</summary><div className="quick-menu"><p>مسیرهای آینده ثبت اطلاعات</p>{quickActions.map(action =>
        <Link key={action.path} to={action.path}>{action.label} <small>— به‌زودی</small></Link>)}</div></details></header>
      <main id="content" ref={main} tabIndex={-1}><Routes>
        <Route path="/" element={<Navigate replace to={initialDestination(window.matchMedia('(min-width: 64rem)').matches)}/>}/>
        <Route path="/home" element={<Home/>}/>
        <Route path="/files" element={<FilesPage/>}/>
        {destinations.filter(item => item.path !== '/home' && item.path !== '/files').map(item => <Route key={item.path} path={item.path} element={<Placeholder title={item.label}/>}/>)}
        {quickActions.map(item => <Route key={item.path} path={item.path} element={<Placeholder title={item.label}/>}/>)}
        <Route path="*" element={<section className="panel"><h1>صفحه پیدا نشد</h1><Link to="/">بازگشت به همبان</Link></section>}/>
      </Routes></main></div><Navigation label="ناوبری اصلی موبایل" className="mobile-nav"/></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><AuthProvider><AuthBoundary><App/></AuthBoundary></AuthProvider></BrowserRouter></StrictMode>);
