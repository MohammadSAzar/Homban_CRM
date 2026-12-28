import { StrictMode, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { availableActions, destinations, initialDestination, quickActions } from './navigation';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { AuthBoundary } from './auth/AuthBoundary';
import { fileRoutes } from './files/FilesPage';
import { ToastRegion } from './feedback/Toast';
import { Icon } from './Icon';
import './styles.css';
import './files/files.css';

const routeIcons = {
  '/home': 'home', '/files': 'folder', '/customers': 'people', '/map': 'pin', '/chat': 'chat',
  '/files/new': 'building', '/add/customer': 'user', '/add/task': 'task',
} as const;

function Brand() {
  return <Link className="brand" to="/" aria-label="همبان">
    <svg viewBox="0 0 36 32" width="36" height="32" aria-hidden="true">
      <path fill="currentColor" d="M1 25V14L18 1l17 13v11l-5-3v-6L18 7 6 16v6Z"/>
      <path fill="currentColor" d="m18 14 2.5 5.2 5.8.8-4.2 4.1 1 5.8-5.1-2.7-5.1 2.7 1-5.8L9.7 20l5.8-.8Z"/>
    </svg><span>همبان</span>
  </Link>;
}

function Navigation({ label, className }: { label: string; className: string }) {
  return <nav aria-label={label} className={className}>{destinations.map(item =>
    <NavLink key={item.path} to={item.path}><Icon name={routeIcons[item.path]}/>{item.label}</NavLink>)}</nav>;
}
function Placeholder({ title }: { title: string }) {
  return <section className="panel"><span className="badge">در دست آماده‌سازی</span>
    <h1>{title}</h1><p>این صفحه هنوز آماده استفاده نیست. در این نسخه امکان ثبت یا مشاهده اطلاعات وجود ندارد.</p>
    <Link to="/home">بازگشت به خانه</Link></section>;
}
function Home() {
  const { user } = useAuth();
  return <section className="home-page">
    <div className="welcome"><span>فضای مشاور</span>
      <h1>سلام، <bdi>{user?.first_name || user?.username}</bdi></h1>
      <Link to="/files"><Icon name="folder"/>مشاهده فایل‌ها<Icon name="next"/></Link>
    </div>
    <div className="panel"><h2>دسترسی سریع</h2><div className="actions">{availableActions(user?.role).map(action =>
      <Link className="action" key={action.path} to={action.path}><Icon name={routeIcons[action.path]}/>
        {action.label}{action.path !== '/files/new' && <small>به‌زودی</small>}</Link>)}</div>
    </div>
  </section>;
}
function App() {
  const { user, store } = useAuth();
  const location = useLocation();
  const title = /^\/files\/[^/]+\/edit\/?$/.test(location.pathname) ? 'ویرایش فایل' :
    /^\/files\/new\/?$/.test(location.pathname) ? 'افزودن فایل' : /^\/files\/[^/]+\/?$/.test(location.pathname) ? 'جزئیات فایل' :
    [...destinations, ...quickActions].find(item => item.path === location.pathname)?.label ?? 'همبان';
  const main = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
    main.current?.focus();
    main.current?.querySelector('.toast')?.scrollIntoView({ block: 'nearest' });
    document.title = `${title} | همبان`;
  }, [location.pathname, title]);
  return <><a className="skip" href="#content">رفتن به محتوای اصلی</a>
    <aside className="sidebar"><Brand/><p>فضای مشاور</p>
      <Navigation label="ناوبری اصلی دسکتاپ" className="desktop-nav"/>
    </aside>
    <div className="workspace"><header className="app-header">
      <Brand/><strong className="screen-title" aria-hidden="true">{title}</strong>
      <div className="account"><span className="avatar"><Icon name="user"/></span>
      <div className="session-identity"><strong><bdi>{[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username}</bdi></strong>
        <span><bdi>{user?.workspace_name}</bdi> · {user?.role_display}</span>
        {user?.workspace_mode === null && <small>نوع مجموعه هنوز مشخص نشده است.</small>}</div></div>
      <button type="button" className="secondary-button logout-button" onClick={() => void store.logout()} title="خروج از حساب"><Icon name="exit"/><span>خروج از حساب</span></button>
      <details ref={menu} className="quick-add" onKeyDown={event => {
        if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
      }}><summary aria-label="افزودن"><Icon name="plus"/><span>افزودن</span></summary><div className="quick-menu"><p>ثبت سریع</p>{availableActions(user?.role).map(action =>
        <Link key={action.path} to={action.path}><Icon name={routeIcons[action.path]}/>{action.label}{action.path !== '/files/new' && <small>به‌زودی</small>}</Link>)}</div></details></header>
      <main id="content" ref={main} tabIndex={-1}><ToastRegion/><Routes>
        <Route path="/" element={<Navigate replace to={initialDestination(window.matchMedia('(min-width: 64rem)').matches)}/>}/>
        <Route path="/home" element={<Home/>}/>
        {fileRoutes}
        {destinations.filter(item => item.path !== '/home' && item.path !== '/files').map(item => <Route key={item.path} path={item.path} element={<Placeholder title={item.label}/>}/>)}
        <Route path="/add/file" element={<Navigate replace to="/files/new"/>}/>
        {quickActions.filter(item => item.path !== '/files/new').map(item => <Route key={item.path} path={item.path} element={<Placeholder title={item.label}/>}/>)}
        <Route path="*" element={<section className="panel"><h1>صفحه پیدا نشد</h1><Link to="/">بازگشت به همبان</Link></section>}/>
      </Routes></main></div><Navigation label="ناوبری اصلی موبایل" className="mobile-nav"/></>;
}
// The data router supports blocking navigation away from an unsaved form, including Back.
const router = createBrowserRouter([{ path: '*', element: <AuthProvider><AuthBoundary><App/></AuthBoundary></AuthProvider> }]);
createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router}/></StrictMode>);
