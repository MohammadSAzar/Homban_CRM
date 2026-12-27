import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { useAuth } from '../auth/AuthProvider';
import { fetchFiles, FilesError, initialQuery, statusLabels, transactionLabels, type FilePage, type FileQuery, type FileSummary } from './api';
import { formatDecimal, formatMoney, persianDigits } from './format';

function Price({ file }: { file: FileSummary }) {
  return <div className="file-price">{file.transaction_type === 'sale' ?
    <bdi>{formatMoney(file.total_price)}</bdi> :
    <><span>ودیعه: <bdi>{formatMoney(file.deposit_amount)}</bdi></span>
      <span>اجاره ماهانه: <bdi>{formatMoney(file.monthly_rent)}</bdi></span></>}
  </div>;
}

// TODO(F0.4): Review or remove this temporary character limit and check full-name access when Property File Detail ships.
const TEMPORARY_LOCATION_NAME_LIMIT = 14;

function LocationName({ name }: { name: string }) {
  const characters = Array.from(name);
  if (characters.length <= TEMPORARY_LOCATION_NAME_LIMIT) return <bdi title={name}>{name}</bdi>;

  const end = TEMPORARY_LOCATION_NAME_LIMIT - 1;
  const prefix = characters.slice(0, end).join('');
  const wholeWords = /\s/.test(characters[end]) ? prefix : prefix.replace(/\s+\S*$/, '');
  return <>
    <bdi title={name} aria-hidden="true">{wholeWords.trimEnd() || prefix}…</bdi>
    <span className="visually-hidden" dir="auto">{name}</span>
  </>;
}

function FileIdentity({ file }: { file: FileSummary }) {
  const region = file.region_name ?? 'منطقه نامشخص';
  return <span className="file-identity">
    <bdi className="file-code" dir="ltr">{file.code}</bdi>
    <span className="file-location">
      <LocationName name={file.city_name}/> / <LocationName name={region}/>
    </span>
  </span>;
}

function Transaction({ file }: { file: FileSummary }) {
  return <span className="badge transaction">{transactionLabels[file.transaction_type]}</span>;
}

function Status({ file }: { file: FileSummary }) {
  return <div className="files-badges">
    <span className={`badge status-${file.status}`}>{statusLabels[file.status]}</span>
    {file.is_valuable && <span className="badge valuable"><Icon name="star"/>ارزشمند</span>}
  </div>;
}

function Results({ files }: { files: FileSummary[] }) {
  return <>
    <div className="files-table"><table><caption className="visually-hidden">فایل‌های قابل دسترسی</caption>
      <thead><tr>{['شهر، منطقه و کد فایل', 'نوع معامله', 'مساحت (متر مربع)', 'خواب', 'مبلغ (تومان)', 'مشاور مسئول', 'وضعیت'].map(label =>
        <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{files.map(file => <tr key={file.id}>
        <th scope="row"><div className="file-heading"><span className="file-symbol"><Icon name="building"/></span><FileIdentity file={file}/></div></th>
        <td><Transaction file={file}/></td>
        <td>{formatDecimal(file.area)}</td><td>{persianDigits(String(file.bedrooms))}</td>
        <td><Price file={file}/></td><td><bdi>{file.assignee}</bdi></td><td><Status file={file}/></td>
      </tr>)}</tbody>
    </table></div>
    <ul className="files-cards" aria-label="فایل‌های قابل دسترسی">{files.map(file => <li key={file.id}>
      <article>
        <div className="card-flags"><Transaction file={file}/><Status file={file}/></div>
        <h2><FileIdentity file={file}/></h2>
        <div className="card-meta">
          <span>{formatDecimal(file.area)} متر مربع</span><span>{persianDigits(String(file.bedrooms))} خواب</span>
          <span><Icon name="user"/><span className="visually-hidden">مشاور مسئول: </span><bdi>{file.assignee}</bdi></span>
        </div>
        <Price file={file}/>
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

export function FilesPage() {
  const { store, status, user } = useAuth();
  const [query, setQuery] = useState<FileQuery>({ ...initialQuery });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    // Keep only the query through a foreground check. Reload rows under fresh authorization.
    if (status !== 'authenticated' || !user) {
      setResult(null);
      return;
    }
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
  }, [query, revision, store, status, user]);
  if (status !== 'authenticated' || !user) return null;
  // Never render results belonging to a previous request while its replacement starts.
  const visible = result?.query === query && result.revision === revision ? result : null;
  const filtered = Boolean(query.transaction_type || query.status || query.is_valuable);
  function filter(key: 'transaction_type' | 'status' | 'is_valuable', value: string) {
    setQuery(previous => ({ ...previous, [key]: value, page: 1 }));
  }
  return <section className="files-page" aria-labelledby="files-heading">
    <h1 id="files-heading" className="visually-hidden">فایل‌ها</h1>
    <div className="files-summary">
      <p role="status"><Icon name="folder"/>{!visible ? 'در حال دریافت فایل‌ها…' :
        visible.kind === 'ready' ? `${persianDigits(String(visible.page.count))} فایل مطابق فیلترها` : 'فایل‌ها'}</p>
      <span><Icon name="order"/>جدیدترین ابتدا</span>
    </div>
    <div className="files-filters" role="group" aria-label="فیلتر فایل‌ها">
      <label htmlFor="files-transaction">نوع معامله<select id="files-transaction" value={query.transaction_type} onChange={event => filter('transaction_type', event.target.value)}>
        <option value="">همه</option>{Object.entries(transactionLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-status">وضعیت<select id="files-status" value={query.status} onChange={event => filter('status', event.target.value)}>
        <option value="">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-valuable">ارزشمندی<select id="files-valuable" value={query.is_valuable} onChange={event => filter('is_valuable', event.target.value)}>
        <option value="">همه</option><option value="true">ارزشمند</option><option value="false">بدون نشان ارزشمندی</option></select></label>
      <button className="secondary-button" onClick={() => setQuery({ ...initialQuery })}><Icon name="clear"/>پاک کردن فیلترها</button>
      <button className="primary-button" disabled={!visible} onClick={() => setRevision(value => value + 1)}><Icon name="refresh"/>تازه‌سازی</button>
    </div>
    {!visible && <div className="files-loading" aria-hidden="true"/>}
    {visible?.kind === 'error' && <div className="panel files-message"><p role="alert">{errorMessage(visible.status)}</p>
      {visible.status !== 403 && <button className="secondary-button" onClick={() => {
        if (visible.status === 404) setQuery(previous => ({ ...previous, page: 1 }));
        else if (visible.status === 400) setQuery({ ...initialQuery });
        else if (visible.status === 401) void store.check();
        else setRevision(value => value + 1);
      }}>{visible.status === 404 ? 'بازگشت به صفحه اول' : visible.status === 400 ? 'پاک کردن فیلترها' : visible.status === 401 ? 'بررسی دوباره نشست' : 'تلاش دوباره'}</button>}
    </div>}
    {visible?.kind === 'ready' && <>
      {visible.page.results.length ? <Results files={visible.page.results}/> : <p className="panel files-message">{filtered ? 'فایلی با این فیلترها پیدا نشد.' : 'هنوز فایلی برای نمایش در محدوده دسترسی شما وجود ندارد.'}</p>}
      <nav className="files-pagination" aria-label="صفحه‌بندی فایل‌ها">
        <button className="secondary-button" disabled={query.page <= 1 || !visible.page.hasPrevious} onClick={() => setQuery(previous => ({ ...previous, page: previous.page - 1 }))}><Icon name="previous"/>قبلی</button>
        <span>صفحه {persianDigits(String(query.page))}<small>حداکثر ۵۰ فایل در صفحه</small></span>
        <button className="secondary-button" disabled={!visible.page.hasNext} onClick={() => setQuery(previous => ({ ...previous, page: previous.page + 1 }))}>بعدی<Icon name="next"/></button>
      </nav>
    </>}
  </section>;
}
