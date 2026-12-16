export const transactionLabels = { sale: 'فروش', rent: 'اجاره' } as const;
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
  if (!Object.hasOwn(transactionLabels, text(item.transaction_type)) || !Object.hasOwn(statusLabels, text(item.status)) ||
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
export async function fetchFiles(query: FileQuery, signal: AbortSignal): Promise<FilePage> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 15_000);
  try {
    const response = await fetch(filesUrl(query), { method: 'GET', credentials: 'same-origin', mode: 'same-origin',
      redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new FilesError(response.status);
    let value: unknown;
    try { value = await response.json(); } catch { throw new FilesError(502); }
    return parseFilePage(value);
  } catch (error) {
    if (error instanceof FilesError) throw error;
    throw new FilesError(0);
  } finally { clearTimeout(timeout); signal.removeEventListener('abort', abort); }
}
