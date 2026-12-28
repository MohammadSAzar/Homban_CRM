import { NEVER_OCCUPIED, OVER_THREE, statusLabels, transactionLabels, type FileStatus, type Transaction } from './api';
import { asciiDigits, persianDigits, normalizeNumber, ungroup } from '../inputs/numbers';

export const physical = {
  bedrooms: 'اتاق خواب', building_age: 'سن بنا', unit_floor: 'طبقه واحد',
  total_floors: 'تعداد طبقات', units_per_floor: 'واحد در هر طبقه',
};
export const amenities = { parking: 'پارکینگ', storage: 'انباری', elevator: 'آسانسور', balcony: 'بالکن' };
export const thresholds = { bedrooms: 5, building_age: 30, unit_floor: 30, units_per_floor: 20 };
export type SelectField = keyof typeof thresholds;
export const counts = { parking_count: 'تعداد پارکینگ', storage_count: 'تعداد انباری',
  elevator_count: 'تعداد آسانسور', balcony_count: 'تعداد بالکن' };
export const amounts = { total_price: 'قیمت کل', deposit_amount: 'ودیعه', monthly_rent: 'اجاره ماهانه' };
export const contacts = { owner_name: 'نام مالک', owner_phone: 'تلفن مالک', visit_contact_phone: 'تلفن هماهنگی بازدید' };
export const labels = {
  ...physical, ...amenities, ...counts, ...amounts, ...contacts, transaction_type: 'نوع معامله', status: 'وضعیت',
  city: 'شهر', region: 'منطقه', area: 'مساحت (متر مربع)', assigned_to: 'مشاور مسئول', address: 'نشانی دقیق',
  description: 'توضیحات', is_valuable: 'ارزشمند', valuable_reasons: 'دلایل ارزشمندی',
};
export type Field = keyof typeof labels;
export type Draft = Record<Field, string> & {
  reasons: string[]; editingReason: number | null;
  expanded: Partial<Record<SelectField, boolean>> };
export type Errors = Partial<Record<Field | 'form', string>>;
export type Choice = { id: string; name: string };
export type Options = { cities: Choice[]; consultants: Choice[] | null };
export const keys = <T extends object>(value: T) => Object.keys(value) as Array<keyof T>;

export function emptyDraft(): Draft {
  const draft: Draft = { ...Object.fromEntries(keys(labels).map(key => [key, ''])) as Record<Field, string>, expanded: {}, reasons: [], editingReason: null };
  draft.status = 'active';
  draft.is_valuable = 'false';
  return draft;
}

// Validate grouping before removing it. Never convert an amount or area to Number.
export function decimal(value: string, digits: number) {
  const input = ungroup(normalizeNumber(value.trim()));
  if (!input || !/^(?:\d+|\d*\.\d{1,2})$/.test(input)) return null;
  const plain = input.replace(/^\./, '0.').replace(/^0+(?=\d)/, '');
  return plain.split('.')[0].length <= digits ? plain : null;
}

export function floorPairError(unit: number | null, total: number | null) {
  if (unit !== null && total !== null && unit > 0 && unit > total)
    return 'طبقه واحد از تعداد طبقات بیشتر است.';
}

export function prepare(draft: Draft, options: Options, regions: Choice[]) {
  const errors: Errors = {};
  const data: Partial<Record<Field, string | number | boolean | null | string[]>> = {};
  const required = 'این مورد را مشخص کنید.';
  function choice(key: 'city' | 'region' | 'assigned_to', choices: Choice[]) {
    if (!choices.some(item => item.id === draft[key])) errors[key] = 'یک گزینه معتبر انتخاب کنید.';
    else data[key] = draft[key];
  }
  choice('city', options.cities);
  choice('region', regions);
  if (options.consultants) choice('assigned_to', options.consultants);
  if (!Object.hasOwn(transactionLabels, draft.transaction_type)) errors.transaction_type = 'نوع معامله را انتخاب کنید.';
  else data.transaction_type = draft.transaction_type as Transaction;
  if (!Object.hasOwn(statusLabels, draft.status)) errors.status = 'وضعیت را انتخاب کنید.';
  else data.status = draft.status as FileStatus;

  const area = decimal(draft.area, 10);
  const hundredths = area ? BigInt(area.split('.')[0] + (area.split('.')[1] ?? '').padEnd(2, '0')) : 0n;
  if (!area || hundredths < 2000n || hundredths > 2000000n)
    errors.area = 'مساحت را بین ۲۰ و ۲۰٬۰۰۰ با حداکثر دو رقم اعشار وارد کنید.';
  else data.area = area;
  for (const key of keys(physical)) {
    const value = asciiDigits(draft[key].trim());
    const limit = key !== 'total_floors' && draft.expanded[key] ? thresholds[key] : null;
    if (!value && (key === 'bedrooms' || limit !== null)) errors[key] = required;
    else if (!value) data[key] = null;
    else if (key === 'total_floors' && (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 50))
      errors.total_floors = 'تعداد طبقات باید بین ۱ تا ۵۰ باشد.';
    else if ((!/^\d+$/.test(value) && !(key === 'building_age' && value === String(NEVER_OCCUPIED)) && !(key === 'unit_floor' && /^-[12]$/.test(value))) ||
             Number(value) > 65535 || (key === 'units_per_floor' && Number(value) < 1))
      errors[key] = 'عدد معتبر وارد کنید.';
    else if (limit !== null && Number(value) <= limit)
      errors[key] = 'عدد بزرگ‌تر از ' + persianDigits(String(limit)) + ' وارد کنید.';
    else data[key] = Number(value);
  }
  if (typeof data.unit_floor === 'number' && typeof data.total_floors === 'number') {
    const error = floorPairError(data.unit_floor, data.total_floors);
    if (error) errors.unit_floor = error;
  }
  for (const key of keys(amounts)) {
    if (draft.transaction_type !== (key === 'total_price' ? 'sale' : 'rent')) continue;
    const value = decimal(draft[key], 18);
    if (value === null) errors[key] = 'مبلغ معتبر با حداکثر دو رقم اعشار وارد کنید.';
    else data[key] = value;
  }
  for (const key of keys(amenities)) {
    const count = `${key}_count` as const;
    const value = asciiDigits(draft[count]);
    if (value && (draft[key] !== 'true' || !['1', '2', '3', OVER_THREE].includes(value)))
      errors[count] = 'یک تعداد معتبر انتخاب کنید.';
    else data[count] = value === OVER_THREE ? OVER_THREE : value ? Number(value) : null;
    if (!['', 'true', 'false'].includes(draft[key])) errors[key] = 'گزینه نامعتبر است.';
    else data[key] = draft[key] === '' ? null : draft[key] === 'true';
  }
  for (const key of keys(contacts)) {
    const name = key === 'owner_name';
    const value = name ? draft[key].trim() : asciiDigits(draft[key].trim());
    if (Array.from(value).length > (name ? 150 : 20)) errors[key] = name ? 'نام را کوتاه‌تر وارد کنید.' : 'شماره را بررسی کنید.';
    data[key] = value;
  }
  data.address = draft.address.trim();
  data.description = draft.description.trim();
  if (!['true', 'false'].includes(draft.is_valuable)) errors.is_valuable = 'گزینه نامعتبر است.';
  else data.is_valuable = draft.is_valuable === 'true';
  const reasons = draft.reasons;
  const pendingReason = Boolean(draft.valuable_reasons.trim()) || draft.editingReason !== null;
  if (pendingReason)
    errors.valuable_reasons = draft.editingReason === null ? 'دلیل را اضافه کنید.' : 'ویرایش دلیل را ذخیره کنید.';
  else if (reasons.length > 100 || reasons.some(reason => !reason.trim() || Array.from(reason).length > 150))
    errors.valuable_reasons = 'تعداد یا طول دلیل‌ها را کمتر کنید.';
  else if (new Set(reasons).size !== reasons.length) errors.valuable_reasons = 'دلایل تکراری را حذف کنید.';
  data.valuable_reasons = reasons;
  for (const key of keys(labels)) {
    if (/[\u0000\uD800-\uDFFF]/u.test(draft[key])) errors[key] = 'نویسه نامعتبر را حذف کنید.';
  }
  return { errors, data, pendingReason };
}
