import { isFileId } from '../navigation';

export const transactionLabels = { sale: 'فروش', rent: 'اجاره' } as const;
export const sourceLabels = { manual: 'دستی' } as const;
export const statusLabels = { active: 'فعال', inactive: 'غیرفعال', sold: 'فروخته‌شده', rented: 'اجاره‌داده‌شده', archived: 'بایگانی‌شده' } as const;
export type Transaction = keyof typeof transactionLabels;
export type FileStatus = keyof typeof statusLabels;
export interface FileQuery {
  transaction_type: '' | Transaction;
  status: '' | FileStatus;
  is_valuable: '' | 'true' | 'false';
  page: number;
}
export const initialQuery: FileQuery = { transaction_type: '', status: '', is_valuable: '', page: 1 };
export interface FileSummary {
  id: string; code: string; assignee: string;
  transaction_type: Transaction; status: FileStatus;
  city_name: string; region_name: string | null;
  area: string; bedrooms: number; is_valuable: boolean;
  total_price: string | null; deposit_amount: string | null; monthly_rent: string | null;
}
export interface FilePage { count: number; hasNext: boolean; hasPrevious: boolean; results: FileSummary[] }
export class FilesError extends Error {
  constructor(public readonly status: number) { super('Files request failed'); }
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FilesError(502);
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw new FilesError(502);
  return value;
}
function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new FilesError(502);
  return value;
}
function decimal(value: unknown, digits: number): string {
  if (typeof value !== 'string' || !new RegExp(`^\\d{1,${digits}}(?:\\.\\d{1,2})?$`).test(value)) throw new FilesError(502);
  return value;
}
function money(value: unknown): string | null { return value === null ? null : decimal(value, 18); }
function row(value: unknown): FileSummary {
  const item = record(value);
  const owner = record(item.assigned_to);
  if (!isFileId(text(item.id)) || !Object.hasOwn(transactionLabels, text(item.transaction_type)) || !Object.hasOwn(statusLabels, text(item.status)) ||
      typeof item.is_valuable !== 'boolean') throw new FilesError(502);
  // Deliberate projection: never retain contact/address/private fields, even if returned unexpectedly.
  return {
    id: text(item.id), code: text(item.code),
    assignee: [text(owner.first_name), text(owner.last_name)].filter(Boolean).join(' ') || text(owner.username),
    transaction_type: item.transaction_type as Transaction, status: item.status as FileStatus,
    city_name: text(item.city_name), region_name: item.region_name === null ? null : text(item.region_name),
    area: decimal(item.area, 10), bedrooms: integer(item.bedrooms), is_valuable: item.is_valuable,
    total_price: money(item.total_price), deposit_amount: money(item.deposit_amount), monthly_rent: money(item.monthly_rent),
  };
}
export function parseFilePage(value: unknown): FilePage {
  const page = record(value);
  if (!Array.isArray(page.results) || page.results.length > 50 ||
      ![page.next, page.previous].every(link => link === null || typeof link === 'string')) throw new FilesError(502);
  return { count: integer(page.count), hasNext: page.next !== null, hasPrevious: page.previous !== null, results: page.results.map(row) };
}
export function filesUrl(query: FileQuery): string {
  if (!Number.isSafeInteger(query.page) || query.page < 1 ||
      (query.transaction_type !== '' && !Object.hasOwn(transactionLabels, query.transaction_type)) ||
      (query.status !== '' && !Object.hasOwn(statusLabels, query.status)) ||
      !['', 'true', 'false'].includes(query.is_valuable)) throw new FilesError(400);
  const params = new URLSearchParams({ page: String(query.page) });
  for (const key of ['transaction_type', 'status', 'is_valuable'] as const) if (query[key]) params.set(key, query[key]);
  return `/api/v1/property-files/?${params}`;
}
export const NEVER_OCCUPIED = -1;
export const OVER_THREE = 'over_3';
type Quantity = number | typeof OVER_THREE | null;
export interface FileDetail extends FileSummary {
  city: string; region: string; assigned_to: string;
  price_per_square_meter: string | null;
  building_age: number | null; unit_floor: number | null;
  total_floors: number | null; units_per_floor: number | null;
  parking_count: Quantity; storage_count: Quantity; elevator_count: Quantity; balcony_count: Quantity;
  parking: boolean | null; storage: boolean | null; elevator: boolean | null; balcony: boolean | null;
  address: string; owner_name: string; owner_phone: string; visit_contact_phone: string;
  description: string; valuable_reasons: string[]; source: keyof typeof sourceLabels;
  created_at: string; updated_at: string;
}

function optionalInteger(value: unknown) { return value === null ? null : integer(value); }
function amenity(value: unknown) {
  if (value !== null && typeof value !== 'boolean') throw new FilesError(502);
  return value;
}
function quantity(value: unknown, presence: unknown): Quantity {
  if (value === OVER_THREE && presence === true) return OVER_THREE;
  const count = optionalInteger(value);
  if (count !== null && (presence !== true || count < 1 || count > 65535)) throw new FilesError(502);
  return count;
}
function timestamp(value: unknown) {
  const stamp = text(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) ||
      !Number.isFinite(Date.parse(stamp))) throw new FilesError(502);
  return stamp;
}

export function parseFileDetail(value: unknown, id: string): FileDetail {
  const item = record(value);
  const summary = row(item);
  const sale = summary.transaction_type === 'sale';
  const unitPrice = money(item.price_per_square_meter);
  const validAmounts = sale
    ? summary.total_price !== null && unitPrice !== null && summary.deposit_amount === null && summary.monthly_rent === null
    : summary.total_price === null && unitPrice === null && summary.deposit_amount !== null && summary.monthly_rent !== null;
  if (summary.id !== id.toLowerCase() || !summary.code.trim() || !/[1-9]/.test(summary.area) ||
      !validAmounts || item.source !== 'manual' || !Array.isArray(item.valuable_reasons)) throw new FilesError(502);
  const city = text(item.city);
  const region = text(item.region);
  const assigned_to = text(record(item.assigned_to).id);
  if (![city, region, assigned_to].every(isFileId)) throw new FilesError(502);
  // Only the authorized detail and edit views consume private fields. Exclude images.
  return {
    ...summary, city, region, assigned_to, price_per_square_meter: unitPrice,
    building_age: item.building_age === NEVER_OCCUPIED ? NEVER_OCCUPIED : optionalInteger(item.building_age), unit_floor: item.unit_floor === -1 || item.unit_floor === -2 ? item.unit_floor : optionalInteger(item.unit_floor),
    parking_count: quantity(item.parking_count, item.parking), storage_count: quantity(item.storage_count, item.storage),
    elevator_count: quantity(item.elevator_count, item.elevator), balcony_count: quantity(item.balcony_count, item.balcony),
    total_floors: optionalInteger(item.total_floors), units_per_floor: optionalInteger(item.units_per_floor),
    parking: amenity(item.parking), storage: amenity(item.storage),
    elevator: amenity(item.elevator), balcony: amenity(item.balcony),
    address: text(item.address), owner_name: text(item.owner_name), owner_phone: text(item.owner_phone),
    visit_contact_phone: text(item.visit_contact_phone), description: text(item.description),
    valuable_reasons: item.valuable_reasons.map(text), source: item.source,
    created_at: timestamp(item.created_at), updated_at: timestamp(item.updated_at),
  };
}

export async function fetchFileDetail(id: string, signal: AbortSignal): Promise<FileDetail> {
  if (!isFileId(id)) throw new FilesError(400);
  return parseFileDetail(await readFiles(`/api/v1/property-files/${id.toLowerCase()}/`, signal), id);
}

export async function fetchFiles(query: FileQuery, signal: AbortSignal): Promise<FilePage> {
  return parseFilePage(await readFiles(filesUrl(query), signal));
}

export async function readFiles(url: string, signal: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 15_000);
  try {
    const response = await fetch(url, { method: 'GET', credentials: 'same-origin', mode: 'same-origin',
      redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new FilesError(response.status);
    let value: unknown;
    try { value = await response.json(); } catch { throw new FilesError(502); }
    return value;
  } catch (error) {
    if (error instanceof FilesError) throw error;
    throw new FilesError(0);
  } finally { clearTimeout(timeout); signal.removeEventListener('abort', abort); }
}
