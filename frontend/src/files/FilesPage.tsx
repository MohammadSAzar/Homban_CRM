import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { fetchFiles, FilesError, initialQuery, statusLabels, transactionLabels, type FilePage, type FileQuery, type FileSummary } from './api';
import { formatDecimal, formatMoney, persianDigits } from './format';

function Price({ file }: { file: FileSummary }) {
  return file.transaction_type === 'sale' ? <span>{formatMoney(file.total_price)}</span> :
    <><span>ودیعه: {formatMoney(file.deposit_amount)}</span><br/><span>اجاره ماهانه: {formatMoney(file.monthly_rent)}</span></>;
}
function Location({ file }: { file: FileSummary }) { return <>{file.city_name} / {file.region_name ?? 'منطقه نامشخص'}</>; }
function Status({ file }: { file: FileSummary }) { return <><span className="badge">{statusLabels[file.status]}</span>{file.is_valuable && <span className="badge">ارزشمند</span>}</>; }
function Results({ files }: { files: FileSummary[] }) {
  return <>
    <div className="files-table"><table><caption className="visually-hidden">فایل‌های قابل دسترسی</caption>
      <thead><tr>{['کد فایل', 'نوع معامله', 'وضعیت', 'شهر / منطقه', 'مساحت (متر مربع)', 'خواب', 'مبلغ (تومان)', 'مشاور مسئول'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{files.map(file => <tr key={file.id}><th scope="row"><bdi dir="ltr">{file.code}</bdi></th>
        <td>{transactionLabels[file.transaction_type]}</td><td><Status file={file}/></td><td><Location file={file}/></td>
        <td>{formatDecimal(file.area)}</td><td>{persianDigits(String(file.bedrooms))}</td><td><Price file={file}/></td><td>{file.assignee}</td></tr>)}</tbody>
    </table></div>
    <ul className="files-cards" aria-label="فایل‌های قابل دسترسی">{files.map(file => <li key={file.id}>
      <article><h2><bdi dir="ltr">{file.code}</bdi> · {transactionLabels[file.transaction_type]}</h2><div className="files-badges"><Status file={file}/></div>
        <dl><div><dt>شهر / منطقه</dt><dd><Location file={file}/></dd></div>
          <div><dt>مساحت</dt><dd>{formatDecimal(file.area)} متر مربع</dd></div>
          <div><dt>خواب</dt><dd>{persianDigits(String(file.bedrooms))}</dd></div>
          <div><dt>مبلغ</dt><dd><Price file={file}/></dd></div>
          <div><dt>مشاور مسئول</dt><dd>{file.assignee}</dd></div></dl>
      </article></li>)}</ul>
  </>;
}
function errorMessage(status: number) {
  if (status === 401) return 'دسترسی نشست تأیید نشد. نشست را بررسی کنید یا دوباره وارد شوید.';
  if (status === 403) return 'اجازه مشاهده فایل‌ها را ندارید.';
  if (status === 404) return 'این صفحه دیگر در دسترس نیست. به صفحه اول برگردید.';
  if (status === 400) return 'فیلترهای انتخاب‌شده معتبر نیستند. فیلترها را پاک کنید.';
  if (status === 502) return 'پاسخ فایل‌ها قابل نمایش نیست. دوباره تلاش کنید.';
  return 'دریافت فایل‌ها انجام نشد. ارتباط را بررسی و دوباره تلاش کنید.';
}
type Result = { query: FileQuery; revision: number } & ({ kind: 'ready'; page: FilePage } | { kind: 'error'; status: number });

function AuthorizedFiles() {
  const { store, user } = useAuth();
  const [query, setQuery] = useState<FileQuery>({ ...initialQuery });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const version = ++generation.current;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && generation.current === version &&
      store.getSnapshot().status === 'authenticated' && store.getSnapshot().user === user;
    // Cancel immediately on an auth transition, rather than waiting for React cleanup.
    const unsubscribe = store.subscribe(() => { if (!current()) controller.abort(); });
    void fetchFiles(query, controller.signal).then(page => {
      if (current()) setResult({ kind: 'ready', query, revision, page });
    }).catch(error => {
      if (!current()) return;
      const status = error instanceof FilesError ? error.status : 0;
      setResult({ kind: 'error', query, revision, status });
      if (status === 401) void store.checkAfterUnauthorized();
    });
    return () => { ++generation.current; controller.abort(); unsubscribe(); };
  }, [query, revision, store, user]);
  // Never render results belonging to a previous request while its replacement starts.
  const visible = result?.query === query && result.revision === revision ? result : null;
  const filtered = Boolean(query.transaction_type || query.status || query.is_valuable);
  function filter(key: 'transaction_type' | 'status' | 'is_valuable', value: string) {
    setQuery(previous => ({ ...previous, [key]: value, page: 1 }));
  }
  return <section className="panel files-page" aria-labelledby="files-heading">
    <h1 id="files-heading">فایل‌ها</h1><p>فایل‌های قابل دسترسی شما؛ جدیدترین فایل‌ها ابتدا نمایش داده می‌شوند.</p>
    <div className="files-filters" role="group" aria-label="فیلتر فایل‌ها">
      <label htmlFor="files-transaction">نوع معامله<select id="files-transaction" value={query.transaction_type} onChange={event => filter('transaction_type', event.target.value)}>
        <option value="">همه</option>{Object.entries(transactionLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-status">وضعیت<select id="files-status" value={query.status} onChange={event => filter('status', event.target.value)}>
        <option value="">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-valuable">ارزشمندی<select id="files-valuable" value={query.is_valuable} onChange={event => filter('is_valuable', event.target.value)}>
        <option value="">همه</option><option value="true">ارزشمند</option><option value="false">بدون نشان ارزشمندی</option></select></label>
      <button className="secondary-button" onClick={() => setQuery({ ...initialQuery })}>پاک کردن فیلترها</button>
      <button className="secondary-button" disabled={!visible} onClick={() => setRevision(value => value + 1)}>تازه‌سازی</button>
    </div>
    {!visible && <p role="status">در حال دریافت فایل‌ها…</p>}
    {visible?.kind === 'error' && <div><p role="alert">{errorMessage(visible.status)}</p>
      {visible.status !== 403 && <button className="secondary-button" onClick={() => {
        if (visible.status === 404) setQuery(previous => ({ ...previous, page: 1 }));
        else if (visible.status === 400) setQuery({ ...initialQuery });
        else if (visible.status === 401) void store.check();
        else setRevision(value => value + 1);
      }}>{visible.status === 404 ? 'بازگشت به صفحه اول' : visible.status === 400 ? 'پاک کردن فیلترها' : visible.status === 401 ? 'بررسی دوباره نشست' : 'تلاش دوباره'}</button>}
    </div>}
    {visible?.kind === 'ready' && <>
      <p role="status">{persianDigits(String(visible.page.count))} فایل مطابق فیلترها</p>
      {visible.page.results.length ? <Results files={visible.page.results}/> : <p>{filtered ? 'فایلی با این فیلترها پیدا نشد.' : 'هنوز فایلی برای نمایش در محدوده دسترسی شما وجود ندارد.'}</p>}
      <nav className="files-pagination" aria-label="صفحه‌بندی فایل‌ها">
        <button className="secondary-button" disabled={query.page <= 1 || !visible.page.hasPrevious} onClick={() => setQuery(previous => ({ ...previous, page: previous.page - 1 }))}>قبلی</button>
        <span>صفحه {persianDigits(String(query.page))} · حداکثر ۵۰ فایل در صفحه</span>
        <button className="secondary-button" disabled={!visible.page.hasNext} onClick={() => setQuery(previous => ({ ...previous, page: previous.page + 1 }))}>بعدی</button>
      </nav>
    </>}
  </section>;
}
export function FilesPage() {
  const { status, user } = useAuth();
  if (status !== 'authenticated' || !user) return null;
  // Separate component state across identities; backend remains the authorization authority.
  return <AuthorizedFiles key={JSON.stringify([user.id, user.workspace_id, user.role, user.workspace_mode])}/>;
}
