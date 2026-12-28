import type { FileDetail } from './api';
import { amenities, amounts, decimal, emptyDraft, floorPairError, keys, labels, prepare, thresholds, type Choice, type Draft, type Options } from './creation';
import { asciiDigits, persianDigits } from '../inputs/numbers';

export function editDraft(file: FileDetail): Draft {
  const draft = emptyDraft();
  for (const key of keys(labels)) {
    if (key === 'valuable_reasons') continue;
    draft[key] = String(file[key] ?? '');
  }
  for (const key of keys(thresholds)) draft.expanded[key] = Number(draft[key]) > thresholds[key];
  draft.owner_phone = persianDigits(file.owner_phone);
  draft.visit_contact_phone = persianDigits(file.visit_contact_phone);
  draft.reasons = [...file.valuable_reasons];
  return draft;
}

// Compare decimal strings without losing precision or turning an empty field into zero.
function comparable(value: string) {
  return value.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

export function matchesPatch(file: FileDetail, data: ReturnType<typeof prepare>['data']) {
  return keys(data).every(key => {
    const value = data[key];
    const actual = file[key];
    if (Array.isArray(value)) return Array.isArray(actual) && value.length === actual.length &&
      value.every((reason, i) => reason === actual[i]);
    if ((key === 'area' || Object.hasOwn(amounts, key)) && typeof value === 'string' && typeof actual === 'string')
      return comparable(value) === comparable(actual);
    return actual === value;
  });
}

export function prepareEdit(draft: Draft, options: Options, regions: Choice[], original: Draft) {
  const result = prepare(draft, options, regions);
  const { data, errors, pendingReason } = result;
  for (const key of keys(labels)) {
    const value = data[key];
    let unchanged = draft[key] === original[key];
    if (key === 'valuable_reasons') {
      unchanged = !pendingReason && draft.reasons.length === original.reasons.length &&
        draft.reasons.every((reason, i) => original.reasons[i] === reason);
    } else if (key === 'region' && draft.city !== original.city) {
      unchanged = false;
    } else if (key === 'area' || Object.hasOwn(amounts, key)) {
      if (key !== 'area' && draft.transaction_type !== original.transaction_type) unchanged = false;
      else {
        const amount = decimal(draft[key], key === 'area' ? 10 : 18);
        unchanged = amount !== null && comparable(amount) === comparable(original[key]);
      }
    } else if (key === 'total_floors' && /^\d+$/.test(asciiDigits(draft[key])) && original[key]) {
      unchanged = Number(asciiDigits(draft[key])) === Number(original[key]);
    } else if (key === 'owner_phone' || key === 'visit_contact_phone') {
      unchanged ||= value === asciiDigits(original[key]);
    } else if (Object.hasOwn(thresholds, key) && !draft[key] && draft.expanded[key as keyof typeof thresholds]) {
      unchanged = false;
    } else if (typeof value === 'number' || typeof value === 'string') {
      unchanged ||= String(value) === original[key];
    }
    // Historical exact quantities, inactive references and out-of-range values
    // may stay unchanged. Never send them through the current write validators.
    if (unchanged) {
      delete data[key];
      delete errors[key];
    }
  }
  if ('unit_floor' in data || 'total_floors' in data) {
    const unit = draft.unit_floor ? Number(asciiDigits(draft.unit_floor)) : null;
    const total = draft.total_floors ? Number(asciiDigits(draft.total_floors)) : null;
    const error = floorPairError(unit, total);
    if (error) errors.unit_floor = error;
  }
  for (const name of keys(amenities)) {
    const count = `${name}_count` as const;
    if (draft[name] !== 'true' && draft[count]) errors[count] = 'برای ثبت تعداد، گزینه دارد را انتخاب کنید.';
  }
  if (data.status === 'archived' || (original.status === 'archived' && data.status))
    errors.status = 'تغییر وضعیت بایگانی مجاز نیست.';
  if (data.transaction_type === 'sale') {
    data.deposit_amount = null;
    data.monthly_rent = null;
  } else if (data.transaction_type === 'rent') {
    data.total_price = null;
  }
  return result;
}
