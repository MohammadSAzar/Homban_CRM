import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useBeforeUnload, useBlocker, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { ApiError, type CurrentUser } from '../auth/api';
import { Icon } from '../Icon';
import { TagInput } from '../inputs/TagInput';
import { FieldFeedback } from '../inputs/FieldFeedback';
import { NumericInput } from '../inputs/NumericInput';
import { MoneyInput } from '../inputs/MoneyInput';
import { asciiDigits, persianDigits } from '../inputs/numbers';
import { NEVER_OCCUPIED, OVER_THREE, statusLabels, transactionLabels } from './api';
import { amenities, amounts, contacts, emptyDraft, keys, labels, physical, prepare, thresholds, type SelectField, type Choice, type Errors, type Field } from './creation';
import { createFile, loadOptions, loadRegions } from './creationApi';
import { useFileRequest } from './useFileRequest';
import './creation.css';

const quantityOptions = ['', '1', '2', '3', OVER_THREE];

function optionLabel(key: SelectField, n: number) {
  if (key === 'bedrooms' && !n) return 'بدون خواب';
  if (key === 'building_age' && n === NEVER_OCCUPIED) return 'کلید نخورده';
  if (key === 'building_age') return n ? persianDigits(String(n)) + ' سال' : 'نوساز';
  if (key === 'unit_floor' && n <= 0) return n ? 'منفی ' + persianDigits(String(-n)) : 'همکف';
  if (key === 'units_per_floor' && n === 1) return 'تک‌واحدی';
  return persianDigits(String(n));
}

function Options({ items }: { items: Choice[] }) {
  return <><option value="">انتخاب کنید</option>{items.map(item =>
    <option value={item.id} key={item.id}>{item.name}</option>)}</>;
}

function useGuard(dirty: boolean, busy: boolean) {
  const blocker = useBlocker(() => busy || (dirty && !window.confirm('تغییرات ثبت نشده‌اند. از این صفحه خارج می‌شوید؟')));
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  useBeforeUnload(event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = true; }
  });
}

export function FileCreatePage({ user }: { user: CurrentUser }) {
  const { status, store } = useAuth();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(emptyDraft);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [phase, setPhase] = useState<'editing' | 'sending' | 'uncertain' | 'denied' | 'expired'>('editing');
  const [created, setCreated] = useState('');
  const pending = useRef<AbortController | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  const choices = useFileRequest(user, loadOptions);
  const areas = useFileRequest(draft.city, loadRegions);
  const options = choices.visible?.kind === 'ready' ? choices.visible.data : null;
  const regions = areas.visible?.kind === 'ready' ? areas.visible.data : null;
  const validation = options && regions ? prepare(draft, options, regions) : null;
  const errors: Errors = { ...serverErrors };
  if (validation) {
    for (const key of keys(labels)) {
      const compareFloors = key === 'unit_floor' && draft.total_floors && draft.unit_floor;
      if (key === 'valuable_reasons' && validation.pendingReason) continue;
      if ((submitted || touched[key] || compareFloors) && validation.errors[key]) errors[key] = validation.errors[key];
    }
  }
  const failure = choices.visible?.kind === 'error' || areas.visible?.kind === 'error';
  const forbidden = [choices.visible, areas.visible].some(result =>
    result?.kind === 'error' && (result.status === 401 || result.status === 403));
  const denied = phase === 'denied' || phase === 'expired' || forbidden;
  const busy = phase === 'sending' && !created;
  useGuard(dirty && !denied && !created && phase !== 'uncertain', busy && !denied);

  useEffect(() => () => { pending.current?.abort(); pending.current = null; }, []);
  useEffect(() => {
    if (denied) {
      pending.current?.abort();
      pending.current = null;
      setDraft(emptyDraft());
      setServerErrors({});
      setDirty(false);
      if (forbidden) setPhase('denied');
    }
  }, [denied, forbidden]);
  useEffect(() => {
    if (created && status === 'authenticated') void navigate(`/files/${created}`, { replace: true });
  }, [created, status, navigate]);
  // Focus once per rejected submission, never on a subsequent field edit.
  useEffect(() => {
    if (!failureCount) return;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled');
    (invalid ?? alert.current)?.focus();
  }, [failureCount]);

  function rejectSubmission(messages: Errors) {
    setServerErrors(messages);
    setFailureCount(count => count + 1);
  }

  function change(key: Field, value: string, expanded?: boolean) {
    const count = Object.hasOwn(amenities, key) ? `${key as keyof typeof amenities}_count` as const : null;
    setDraft(current => ({
      ...current, [key]: value,
      ...(key === 'city' ? { region: '' } : {}),
      ...(count && value !== 'true' ? { [count]: '' } : {}),
      expanded: expanded === undefined ? current.expanded : { ...current.expanded, [key]: expanded },
    }));
    setDirty(true);
    setServerErrors(current => {
      const next = { ...current };
      delete next[key];
      if (count) delete next[count];
      if (key === 'total_floors') delete next.unit_floor;
      if (key === 'city') delete next.region;
      if (key === 'transaction_type') for (const name of keys(amounts)) delete next[name];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const session = store.getSnapshot();
    if (pending.current || phase !== 'editing' || denied || session.status !== 'authenticated' ||
        session.user !== user || !validation) return;
    setSubmitted(true);
    if (Object.keys(validation.errors).length) {
      if (validation.pendingReason) {
        setServerErrors(current => ({ ...current, valuable_reasons: validation.errors.valuable_reasons }));
      }
      setFailureCount(count => count + 1);
      return;
    }
    setServerErrors({});
    const controller = new AbortController();
    pending.current = controller;
    setPhase('sending');
    let token: string;
    try {
      token = await store.csrf();
      if (store.getSnapshot() !== session || !token) throw new Error();
    } catch (error) {
      if (pending.current !== controller) return;
      pending.current = null;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setPhase('denied');
        if (error.status === 401) void store.checkAfterUnauthorized();
        return;
      }
      setPhase('editing');
      rejectSubmission({ form: 'درخواست ارسال نشد. نشست و ارتباط را بررسی کنید.' });
      return;
    }
    if (pending.current !== controller) return;
    const outcome = await createFile(validation.data, token, controller);
    if (pending.current !== controller) return;
    if (outcome.kind === 'created') setCreated(outcome.id);
    else if (outcome.kind === 'invalid') {
      pending.current = null;
      setPhase('editing');
      rejectSubmission(outcome.errors);
    } else {
      setPhase(outcome.kind);
      if (outcome.kind === 'uncertain') setFailureCount(count => count + 1);
      if (outcome.kind === 'denied') store.clearCsrf();
      if (outcome.kind === 'expired') void store.checkAfterUnauthorized();
    }
  }

  function attributes(key: Field) {
    return { name: key, id: 'new-' + key, value: draft[key],
      'aria-invalid': Boolean(errors[key]), 'aria-describedby': errors[key] ? 'error-' + key : undefined };
  }
  function numeric(key: Field) {
    return { ...attributes(key), onValueChange: (value: string) => change(key, value) };
  }
  function control(key: Field) {
    return { ...attributes(key),
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const element = event.currentTarget;
        if (element instanceof HTMLInputElement && element.type === 'tel') {
          // Localize digits only. Keep international prefixes, spacing and punctuation.
          const localized = persianDigits(asciiDigits(element.value));
          if (element.value !== localized) {
            const { selectionStart, selectionEnd, selectionDirection } = element;
            element.value = localized;
            element.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? 'none');
          }
        }
        change(key, element.value);
      } };
  }
  function field(key: Field, element: React.ReactNode, wide = false) {
    return <FieldFeedback key={key} id={'error-' + key} label={labels[key]} error={errors[key]} wide={wide}>
      <label htmlFor={'new-' + key}>{labels[key]}{Object.hasOwn(amounts, key) && ' (تومان)'}
        {['city', 'region', 'assigned_to', 'area', 'bedrooms', ...keys(amounts)].includes(key) && <span aria-hidden="true"> *</span>}
      </label>{element}
    </FieldFeedback>;
  }

  function physicalChoice(key: SelectField) {
    const min = { unit_floor: -2, building_age: NEVER_OCCUPIED, units_per_floor: 1, bedrooms: 0 }[key];
    const max = thresholds[key];
    const expanded = draft.expanded[key];
    return field(key, <>
      <select {...attributes(key)} required={key === 'bedrooms'} value={expanded ? 'more' : draft[key]}
        aria-invalid={!expanded && Boolean(errors[key])}
        onChange={event => {
          const value = event.currentTarget.value;
          change(key, value === 'more' ? '' : value, value === 'more');
        }}>
        <option value="">{key === 'bedrooms' ? 'انتخاب کنید' : 'نامشخص'}</option>
        {Array.from({ length: max - min + 1 }, (_, index) => index + min).map(n =>
          <option value={n} key={n}>{optionLabel(key, n)}</option>)}
        <option value="more">بیش از {persianDigits(String(max))}</option>
      </select>
      {expanded && <NumericInput {...numeric(key)} id={'exact-' + key} required mode="integer"
        className="exact-value" aria-label={labels[key] + ' دقیق'} placeholder="عدد دقیق"/>}
    </>);
  }

  function amenityControl(key: keyof typeof amenities) {
    const count = `${key}_count` as const;
    const index = quantityOptions.indexOf(draft[count]);
    return <div key={key} className="amenity-control">
      {field(key, <select {...control(key)}>
        <option value="">نامشخص</option><option value="true">دارد</option><option value="false">ندارد</option>
      </select>)}
      {draft[key] === 'true' && field(count, <div className="quantity">
        <button type="button" aria-label={'افزایش ' + labels[count]} disabled={index === quantityOptions.length - 1}
          onClick={() => change(count, quantityOptions[index + 1])}>+</button>
        <select {...control(count)}>
          {quantityOptions.map(value => <option key={value} value={value}>
            {value === OVER_THREE ? 'بیش از ۳' : value ? persianDigits(value) : 'نامشخص'}
          </option>)}
        </select>
        <button type="button" aria-label={'کاهش ' + labels[count]} disabled={index === 0}
          onClick={() => change(count, quantityOptions[index - 1])}>−</button>
      </div>)}
    </div>;
  }
  const back = <Link className="secondary-button" to="/files" replace>بازگشت به فایل‌ها</Link>;
  if (status !== 'authenticated') return null;
  if (denied) return <div className="panel files-message"><p role="alert">دسترسی ثبت فایل تأیید نشد. نشست و مجوز خود را بررسی کنید.</p>{back}</div>;
  if (created) return <p role="status">در حال نمایش فایل ثبت‌شده…</p>;
  if (phase === 'uncertain') return <div className="panel files-message">
    <p role="alert" ref={alert} tabIndex={-1}>نتیجه ثبت مشخص نیست. ممکن است فایل ثبت شده باشد. دوباره ارسال نکنید و فهرست فایل‌ها را بررسی کنید.</p>{back}</div>;

  const problem = !options?.cities.length ? 'شهر فعالی در دسترس نیست.' :
    options.consultants?.length === 0 ? 'مشاور مجاز در دسترس نیست.' :
    draft.city && regions?.length === 0 ? 'برای این شهر منطقه فعالی در دسترس نیست.' : '';
  return <form ref={form} className="create-file" autoComplete="off" noValidate onSubmit={submit}
    onBlur={event => {
      const key = event.target.getAttribute('name');
      if (key && Object.hasOwn(labels, key)) setTouched(current => ({ ...current, [key]: true }));
    }}>
    <h1 className="visually-hidden">ثبت فایل ملکی</h1>
    {failure ? <div className="panel files-message">
      <p role="alert">دریافت گزینه‌ها انجام نشد.</p>
      <button type="button" className="secondary-button" onClick={() => {
        if (choices.visible?.kind === 'error') choices.retry();
        if (areas.visible?.kind === 'error') areas.retry();
      }}>تلاش دوباره</button></div> :
      !options || !regions ? <p role="status">در حال دریافت گزینه‌ها…</p> :
      problem && <p role="alert">{problem}</p>}
    {submitted && Object.keys(errors).length > 0 && <div role="alert" tabIndex={-1} ref={alert} className="create-errors">
      {errors.form || 'موارد مشخص‌شده را بررسی کنید.'}
      {keys(labels).filter(key => errors[key]).slice(0, 3).map(key =>
        <a key={key} href={'#new-' + key} onClick={event => {
          event.preventDefault();
          (document.getElementById('exact-' + key) ?? document.getElementById('new-' + key))?.focus();
        }}>{labels[key]}</a>)}
    </div>}
    <fieldset className="create-layout" disabled={busy}>
      <div>
        <section className="panel">
          <h2><Icon name="building"/>اطلاعات اصلی</h2>
          <FieldFeedback id="error-transaction_type" label={labels.transaction_type} error={errors.transaction_type}>
          <fieldset className="deal-choice">
            <legend>نوع معامله *</legend>
            {keys(transactionLabels).map(type => <label key={type}>
              <input type="radio" name="transaction_type" id={type === 'sale' ? 'new-transaction_type' : undefined}
                value={type} required checked={draft.transaction_type === type}
                aria-invalid={Boolean(errors.transaction_type)} aria-describedby={errors.transaction_type ? 'error-transaction_type' : undefined}
                onChange={() => change('transaction_type', type)}/>{transactionLabels[type]}</label>)}
          </fieldset>
          </FieldFeedback>
          <div className="create-fields">
            {field('city', <select {...control('city')} required disabled={!options}><Options items={options?.cities ?? []}/></select>)}
            {field('region', <select {...control('region')} required disabled={!draft.city || !regions}><Options items={regions ?? []}/></select>)}
            {field('address', <textarea {...control('address')} rows={2}/>, true)}
            {field('area', <NumericInput {...numeric('area')} required mode="decimal"/>)}
            {keys(physical).map(key => key === 'total_floors'
              ? field(key, <NumericInput {...numeric(key)} mode="integer"/>) : physicalChoice(key))}
          </div>
          {draft.transaction_type && <div className="create-fields prices">
            {keys(amounts).filter(key => (key === 'total_price') === (draft.transaction_type === 'sale')).map(key =>
              field(key, <MoneyInput {...numeric(key)} required
                context={key === 'total_price' ? 'sale' : key === 'deposit_amount' ? 'deposit' : 'rent'}/>, key === 'total_price'))}
          </div>}
        </section>
        <section className="panel">
          <h2><Icon name="home"/>امکانات و توضیحات</h2>
          <div className="create-fields amenity-grid">
            {keys(amenities).map(amenityControl)}
            {field('description', <textarea {...control('description')} rows={3}/>, true)}
          </div>
        </section>
      </div>
      <div>
        <section className="panel">
          <h2><Icon name="user"/>مالک و هماهنگی بازدید</h2>
          <div className="create-fields">
            {keys(contacts).map(key => field(key, key === 'owner_name' ? <input {...control(key)}/> :
              <input {...control(key)} type="tel" dir="ltr"/>, true))}
          </div>
        </section>
        <section className="panel">
          <h2><Icon name="folder"/>ثبت و وضعیت فایل</h2>
          <div className="create-fields">
            <div className="wide source">منبع ثبت <strong>دستی</strong></div>
            {user.role === 'consultant' ? <div className="wide source">مشاور مسئول <bdi>{user.username}</bdi></div> :
              field('assigned_to', <select {...control('assigned_to')} required disabled={!options}>
                <Options items={options?.consultants ?? []}/></select>, true)}
            {field('status', <select {...control('status')}>{keys(statusLabels).map(key =>
              <option key={key} value={key}>{statusLabels[key]}</option>)}</select>)}
            <FieldFeedback id="error-is_valuable" label={labels.is_valuable} error={errors.is_valuable}>
            <label className="valuable-choice"><input type="checkbox" name="is_valuable" id="new-is_valuable"
              aria-invalid={Boolean(errors.is_valuable)} aria-describedby={errors.is_valuable ? 'error-is_valuable' : undefined}
              checked={draft.is_valuable === 'true'}
              onChange={event => change('is_valuable', String(event.target.checked))}/><Icon name="star"/>ارزشمند</label>
            </FieldFeedback>
            {field('valuable_reasons', <TagInput {...attributes('valuable_reasons')} maxItems={100} maxChars={150}
              state={{ text: draft.valuable_reasons, items: draft.reasons, editing: draft.editingReason }}
              onUpdate={({ items, text, editing }) => {
                change('valuable_reasons', text);
                setDraft(current => ({ ...current, reasons: items, editingReason: editing }));
              }}/>, true)}
          </div>
        </section>
      </div>
    </fieldset>
    <div className="create-actions">{back}
      <button className="primary-button" type="submit" disabled={busy || !options || !regions || Boolean(problem)}>
        <Icon name="plus"/>{busy ? 'در حال ثبت…' : 'ثبت فایل'}
      </button>
    </div>
  </form>;
}
