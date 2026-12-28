import { useState, type Dispatch, type SetStateAction } from 'react';
import { Link, Route, useLocation, useMatch, useParams } from 'react-router-dom';
import { FileDetailPage } from './FileDetailPage';
import { PropertyFileForm } from './PropertyFileForm';
import { FileEditPage } from './FileEditPage';
import { canCreateFile, isFileId, isPropertyActor } from '../navigation';
import { useFileRequest } from './useFileRequest';
import { Icon } from '../Icon';
import { useAuth } from '../auth/AuthProvider';
import { fetchFiles, initialQuery, statusLabels, transactionLabels, type FileQuery, type FileSummary } from './api';
import { formatDecimal, formatMoney, persianDigits } from './format';

function Price({ file }: { file: FileSummary }) {
  return <div className="file-price">{file.transaction_type === 'sale' ?
    <bdi>{formatMoney(file.total_price)}</bdi> :
    <><span>ودیعه: <bdi>{formatMoney(file.deposit_amount)}</bdi></span>
      <span>اجاره ماهانه: <bdi>{formatMoney(file.monthly_rent)}</bdi></span></>}
  </div>;
}

// Keep compact list labels. Full names are available here and on the detail page.
const LIST_LOCATION_NAME_LIMIT = 14;

function LocationName({ name }: { name: string }) {
  const characters = Array.from(name);
  if (characters.length <= LIST_LOCATION_NAME_LIMIT) return <bdi title={name}>{name}</bdi>;

  const end = LIST_LOCATION_NAME_LIMIT - 1;
  const prefix = characters.slice(0, end).join('');
  const wholeWords = /\s/.test(characters[end]) ? prefix : prefix.replace(/\s+\S*$/, '');
  return <>
    <bdi title={name} aria-hidden="true">{wholeWords.trimEnd() || prefix}…</bdi>
    <span className="visually-hidden" dir="auto">{name}</span>
  </>;
}

function FileIdentity({ file }: { file: FileSummary }) {
  const region = file.region_name ?? 'منطقه نامشخص';
  return <Link className="file-identity" to={`/files/${file.id}`}>
    <span className="visually-hidden">مشاهده جزئیات فایل </span>
    <bdi className="file-code" dir="ltr">{file.code}</bdi>
    <span className="file-location">
      <LocationName name={file.city_name}/> / <LocationName name={region}/><Icon name="next"/>
    </span>
  </Link>;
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
export function FilesPage() {
  const { fileId } = useParams();
  const edit = useMatch('/files/:fileId/edit');
  const { status, user } = useAuth();
  const [query, setQuery] = useState<FileQuery>({ ...initialQuery });
  if (edit && user) return fileId && isFileId(fileId) && isPropertyActor(user.role)
    ? <FileEditPage key={fileId} fileId={fileId} user={user}/>
    : <div className="panel files-message"><p role="alert">ویرایش این فایل در دسترس نیست.</p>
        <Link className="secondary-button" to="/files" replace>بازگشت به فایل‌ها</Link></div>;
  if (fileId === 'new' && user) return canCreateFile(user.role) ? <PropertyFileForm user={user}/> :
    <p className="panel files-message" role="alert">اجازه ثبت فایل ندارید.</p>;
  if (status !== 'authenticated' || !user) return null;
  return fileId === undefined ? <FileList query={query} setQuery={setQuery}/> :
    <FileDetailPage key={fileId} fileId={fileId}/>;
}

// Both routes render the same parent at the same depth so only its query survives navigation.
export const fileRoutes = <>
  <Route path="/files/:fileId?" element={<FilesPage/>}/>
  <Route path="/files/:fileId/edit" element={<FilesPage/>}/>
</>;

function FileList({ query, setQuery }: { query: FileQuery; setQuery: Dispatch<SetStateAction<FileQuery>> }) {
  const { state } = useLocation();
  const { store, user } = useAuth();
  const { visible, retry } = useFileRequest(query, fetchFiles);
  const filtered = Boolean(query.transaction_type || query.status || query.is_valuable);
  function filter(key: 'transaction_type' | 'status' | 'is_valuable', value: string) {
    setQuery(previous => ({ ...previous, [key]: value, page: 1 }));
  }
  return <section className="files-page" aria-labelledby="files-heading">
    <h1 id="files-heading" className="visually-hidden">فایل‌ها</h1>
    {state === 'fileUnavailable' && <p role="alert">این فایل دیگر در دسترس نیست.</p>}
    <div className="files-summary">
      <p role="status"><Icon name="folder"/>{!visible ? 'در حال دریافت فایل‌ها…' :
        visible.kind === 'ready' ? `${persianDigits(String(visible.data.count))} فایل مطابق فیلترها` : 'فایل‌ها'}</p>
      <span><Icon name="order"/>جدیدترین ابتدا</span>
      {canCreateFile(user?.role) && <Link className="primary-button create-link" to="/files/new"><Icon name="plus"/>ثبت فایل</Link>}
    </div>
    <div className="files-filters" role="group" aria-label="فیلتر فایل‌ها">
      <label htmlFor="files-transaction">نوع معامله<select id="files-transaction" value={query.transaction_type} onChange={event => filter('transaction_type', event.target.value)}>
        <option value="">همه</option>{Object.entries(transactionLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-status">وضعیت<select id="files-status" value={query.status} onChange={event => filter('status', event.target.value)}>
        <option value="">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label htmlFor="files-valuable">ارزشمندی<select id="files-valuable" value={query.is_valuable} onChange={event => filter('is_valuable', event.target.value)}>
        <option value="">همه</option><option value="true">ارزشمند</option><option value="false">بدون نشان ارزشمندی</option></select></label>
      <button className="secondary-button" onClick={() => setQuery({ ...initialQuery })}><Icon name="clear"/>پاک کردن فیلترها</button>
      <button className="primary-button" disabled={!visible} onClick={() => retry()}><Icon name="refresh"/>تازه‌سازی</button>
    </div>
    {!visible && <div className="files-loading" aria-hidden="true"/>}
    {visible?.kind === 'error' && <div className="panel files-message"><p role="alert">{errorMessage(visible.status)}</p>
      {visible.status !== 403 && <button className="secondary-button" onClick={() => {
        if (visible.status === 404) setQuery(previous => ({ ...previous, page: 1 }));
        else if (visible.status === 400) setQuery({ ...initialQuery });
        else if (visible.status === 401) void store.check();
        else retry();
      }}>{visible.status === 404 ? 'بازگشت به صفحه اول' : visible.status === 400 ? 'پاک کردن فیلترها' : visible.status === 401 ? 'بررسی دوباره نشست' : 'تلاش دوباره'}</button>}
    </div>}
    {visible?.kind === 'ready' && <>
      {visible.data.results.length ? <Results files={visible.data.results}/> : <p className="panel files-message">{filtered ? 'فایلی با این فیلترها پیدا نشد.' : 'هنوز فایلی برای نمایش در محدوده دسترسی شما وجود ندارد.'}</p>}
      <nav className="files-pagination" aria-label="صفحه‌بندی فایل‌ها">
        <button className="secondary-button" disabled={query.page <= 1 || !visible.data.hasPrevious} onClick={() => setQuery(previous => ({ ...previous, page: previous.page - 1 }))}><Icon name="previous"/>قبلی</button>
        <span>صفحه {persianDigits(String(query.page))}<small>حداکثر ۵۰ فایل در صفحه</small></span>
        <button className="secondary-button" disabled={!visible.data.hasNext} onClick={() => setQuery(previous => ({ ...previous, page: previous.page + 1 }))}>بعدی<Icon name="next"/></button>
      </nav>
    </>}
  </section>;
}
