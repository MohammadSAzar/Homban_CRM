import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Icon } from '../Icon';
import { useAuth } from '../auth/AuthProvider';
import { canEditFile, isFileId } from '../navigation';
import { NEVER_OCCUPIED, OVER_THREE, fetchFileDetail, sourceLabels, statusLabels, transactionLabels, type FileDetail } from './api';
import { formatToman } from '../inputs/money';
import { formatDecimal, persianDigits } from './format';
import { useFileRequest } from './useFileRequest';
import './detail.css';

const dateTime = new Intl.DateTimeFormat('fa-IR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran',
});
const unknown = 'نامشخص';

function numberLabel(value: number | null, unit = '') {
  return value === null ? unknown : persianDigits(String(value)) + unit;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function Phone({ value }: { value: string }) {
  return value.trim() ? <bdi dir="ltr">{persianDigits(value)}</bdi> : <>ثبت نشده</>;
}

function Details({ file }: { file: FileDetail }) {
  const { user } = useAuth();
  const sale = file.transaction_type === 'sale';
  const amenities = [
    ['پارکینگ', file.parking, file.parking_count], ['انباری', file.storage, file.storage_count],
    ['آسانسور', file.elevator, file.elevator_count], ['بالکن', file.balcony, file.balcony_count],
  ] as const;
  return <article>
    <div className="detail-overview">
      <div className="detail-identity">
        <div className="files-badges">
          <span className="badge transaction">{transactionLabels[file.transaction_type]}</span>
          <span className={`badge status-${file.status}`}>{statusLabels[file.status]}</span>
          {file.is_valuable && <span className="badge valuable"><Icon name="star"/>ارزشمند</span>}
        </div>
        <h1>
          <span>{formatDecimal(file.area)} متر مربع</span>
          <span>{numberLabel(file.bedrooms)} خواب</span>
        </h1>
        <div className="detail-code">کد فایل <bdi dir="ltr">{file.code}</bdi></div>
        {user && canEditFile(user, file.assigned_to) &&
          <Link className="primary-button detail-edit" to={`/files/${file.id}/edit`}><Icon name="edit"/>ویرایش فایل</Link>}
      </div>
      <dl className="detail-finance">
        <Field label={sale ? 'قیمت کل' : 'ودیعه'}><bdi>{formatToman(sale ? file.total_price : file.deposit_amount)}</bdi></Field>
        <Field label={sale ? 'قیمت هر متر مربع' : 'اجاره ماهانه'}><bdi>{formatToman(sale ? file.price_per_square_meter : file.monthly_rent)}</bdi></Field>
      </dl>
    </div>
    <div className="detail-columns">
      <div>
        <section className="panel">
          <h2><Icon name="building"/>مشخصات ملک</h2>
          <dl className="detail-specs">
            <Field label="مساحت">{formatDecimal(file.area)} متر مربع</Field>
            <Field label="اتاق خواب">{numberLabel(file.bedrooms)}</Field>
            <Field label="سن بنا">{file.building_age === NEVER_OCCUPIED ? 'کلید نخورده'
              : file.building_age === 0 ? 'نوساز' : numberLabel(file.building_age, ' سال')}</Field>
            <Field label="طبقه واحد">{file.unit_floor !== null && file.unit_floor < 0
              ? 'منفی ' + numberLabel(-file.unit_floor) : numberLabel(file.unit_floor)}</Field>
            <Field label="تعداد طبقات">{numberLabel(file.total_floors)}</Field>
            <Field label="واحد در هر طبقه">{numberLabel(file.units_per_floor)}</Field>
          </dl>
          <h3>امکانات</h3>
          <dl className="detail-amenities">{amenities.map(([label, value, count]) =>
            <Field key={label} label={label}>
              <span className={value === true ? 'available' : ''}>{value === null ? unknown : value ? 'دارد' : 'ندارد'}{count !== null && ` (${count === OVER_THREE ? 'بیش از ۳' : numberLabel(count)})`}</span>
            </Field>)}</dl>
        </section>
        <section className="panel">
          <h2><Icon name="pin"/>موقعیت ملک</h2>
          <dl>
            <Field label="شهر"><bdi>{file.city_name}</bdi></Field>
            <Field label="منطقه"><bdi>{file.region_name ?? unknown}</bdi></Field>
            <Field label="نشانی دقیق"><bdi>{file.address.trim() ? file.address : 'ثبت نشده'}</bdi></Field>
          </dl>
        </section>
        <section className="panel">
          <h2><Icon name="task"/>توضیحات</h2>
          <p dir="auto">{file.description.trim() ? file.description : 'توضیحی ثبت نشده است.'}</p>
          <h3>دلایل ارزشمندی</h3>
          {file.valuable_reasons.length ? <ul>{file.valuable_reasons.map((reason, index) =>
            <li key={index}><bdi>{reason}</bdi></li>)}</ul> : <p>دلیلی ثبت نشده است.</p>}
        </section>
      </div>
      <div>
        <section className="panel detail-contact">
          <h2><Icon name="user"/>اطلاعات تماس</h2>
          <dl>
            <Field label="نام مالک"><bdi>{file.owner_name.trim() ? file.owner_name : 'ثبت نشده'}</bdi></Field>
            <Field label="تلفن مالک"><Phone value={file.owner_phone}/></Field>
            <Field label="تلفن هماهنگی بازدید"><Phone value={file.visit_contact_phone}/></Field>
          </dl>
        </section>
        <section className="panel">
          <h2><Icon name="folder"/>اطلاعات ثبت فایل</h2>
          <dl>
            <Field label="مشاور مسئول"><bdi>{file.assignee}</bdi></Field>
            <Field label="منبع ثبت">{sourceLabels[file.source]}</Field>
            <Field label="زمان ثبت"><time dateTime={file.created_at}>{dateTime.format(new Date(file.created_at))}</time></Field>
            <Field label="آخرین ویرایش"><time dateTime={file.updated_at}>{dateTime.format(new Date(file.updated_at))}</time></Field>
          </dl>
        </section>
      </div>
    </div>
  </article>;
}

function failureMessage(status: number) {
  if (status === 401) return 'دسترسی نشست تأیید نشد. نشست را دوباره بررسی کنید.';
  if (status === 403) return 'اجازه مشاهده جزئیات فایل را ندارید.';
  if (status === 404) return 'این فایل در دسترس نیست.';
  if (status === 502) return 'پاسخ جزئیات فایل قابل نمایش نیست.';
  return 'دریافت جزئیات فایل انجام نشد. دوباره تلاش کنید.';
}

function DetailRequest({ fileId }: { fileId: string }) {
  const { store, user } = useAuth();
  const { state } = useLocation();
  const { visible, retry } = useFileRequest(fileId, fetchFileDetail);
  if (!visible) return <p className="panel files-message" role="status">در حال دریافت جزئیات فایل…</p>;
  if (visible.kind === 'ready' && user?.role === 'consultant' && visible.data.assigned_to !== user.id)
    return <Navigate replace to="/files" state="fileUnavailable"/>;
  if (state === 'fileSaved' && visible.kind === 'error' && [403, 404].includes(visible.status))
    return <Navigate replace to="/files" state="fileUnavailable"/>;
  if (visible.kind === 'ready') return <Details file={visible.data}/>;
  return <div className="panel files-message">
    <p role="alert">{failureMessage(visible.status)}</p>
    {visible.status === 401 ? <button className="secondary-button" onClick={() => void store.check()}>بررسی دوباره نشست</button> :
      visible.status !== 403 && visible.status !== 404 &&
        <button className="secondary-button" onClick={retry}>تلاش دوباره</button>}
  </div>;
}

export function FileDetailPage({ fileId }: { fileId: string }) {
  return <section className="file-detail" aria-label="جزئیات فایل">
    <Link className="detail-back" to="/files" replace><Icon name="previous"/>بازگشت به فایل‌ها</Link>
    {isFileId(fileId) ? <DetailRequest fileId={fileId}/> :
      <p className="panel files-message" role="alert">شناسه فایل معتبر نیست.</p>}
  </section>;
}
