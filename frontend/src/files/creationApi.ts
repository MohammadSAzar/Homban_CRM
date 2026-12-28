import type { CurrentUser } from '../auth/api';
import { isFileId } from '../navigation';
import { FilesError, parseFileDetail, readFiles, type FileDetail } from './api';
import { matchesPatch } from './editing';
import { labels, type Choice, type Errors, type Field, type Options, type prepare } from './creation';

type Json = Record<string, unknown>;
function object(value: unknown): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FilesError(502);
  return value as Json;
}
function id(value: unknown) {
  if (typeof value !== 'string' || !isFileId(value)) throw new FilesError(502);
  return value;
}
function label(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new FilesError(502);
  return value;
}

// Reconstruct relative URLs; never follow a server-supplied pagination URL.
async function choices(resource: 'cities' | 'regions' | 'property-files/eligible-consultants',
  signal: AbortSignal, project: (row: Json) => Choice | null, filter = '') {
  const options = new Map<string, Choice>();
  let total: number | undefined;
  for (let page = 1; ; page++) {
    if (signal.aborted) throw new FilesError(0);
    const body = object(await readFiles(`/api/v1/${resource}/?page=${page}${filter}`, signal));
    if (typeof body.count !== 'number' || !Number.isSafeInteger(body.count) || body.count < 0 ||
        (total !== undefined && total !== body.count) || !Array.isArray(body.results) ||
        body.results.length !== Math.min(50, body.count - (page - 1) * 50)) throw new FilesError(502);
    total = body.count;
    for (const item of body.results) {
      const option = project(object(item));
      if (!option) continue;
      // A repeated identity across pages can conceal a missing choice after a roster change.
      if (options.has(option.id)) throw new FilesError(502);
      options.set(option.id, option);
    }
    if (page * 50 >= total) return [...options.values()];
  }
}

async function assignment(user: CurrentUser, signal: AbortSignal) {
  if (user.role === 'consultant') return null;
  if (user.role !== 'range_manager' && user.role !== 'agency_manager') throw new FilesError(403);
  return choices('property-files/eligible-consultants', signal, row => ({ id: id(row.id), name: label(row.name) }));
}

export async function loadOptions(user: CurrentUser, signal: AbortSignal): Promise<Options> {
  const [cities, consultants] = await Promise.all([
    choices('cities', signal, row => row.is_active === true ? { id: id(row.id), name: label(row.name) } : null, '&is_active=true'),
    assignment(user, signal),
  ]);
  return { cities, consultants };
}

export async function loadRegions(city: string, signal: AbortSignal) {
  if (!city) return [];
  return choices('regions', signal, row => row.city === city && row.is_active === true ?
    { id: id(row.id), name: label(row.name) } : null, `&city=${id(city)}&is_active=true`);
}

function fieldErrors(body: unknown): Errors {
  const errors: Errors = {};
  for (const field of Object.keys(object(body))) {
    const key = field === 'reason' ? 'valuable_reasons' : field;
    if (Object.hasOwn(labels, key)) {
      const name = key as Field;
      const title = name === 'area' ? 'مساحت' : name === 'bedrooms' ? 'تعداد خواب' : labels[name];
      errors[name] = title + ' را بررسی کنید.';
    } else errors.form = 'اطلاعات را بررسی کنید.';
  }
  return Object.keys(errors).length ? errors : { form: 'اطلاعات فایل را بررسی کنید.' };
}

export type Outcome = { kind: 'saved'; id: string } | { kind: 'invalid'; errors: Errors } |
  { kind: 'denied' | 'expired' | 'uncertain' };

type Payload = ReturnType<typeof prepare>['data'];

export function createFile(data: Payload, csrf: string, controller: AbortController) {
  return saveFile(data, csrf, controller);
}

export function updateFile(file: FileDetail, data: Payload, csrf: string, controller: AbortController) {
  return saveFile(data, csrf, controller, file);
}

async function saveFile(data: Payload, csrf: string, controller: AbortController, file?: FileDetail): Promise<Outcome> {
  const fileId = file && id(file.id);
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/api/v1/property-files/' + (fileId ? fileId + '/' : ''), {
      method: fileId ? 'PATCH' : 'POST', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf },
      body: JSON.stringify(data), signal: controller.signal,
    });
    if (response.status === 401) return { kind: 'expired' };
    if (response.status === 403 || (fileId && response.status === 404)) return { kind: 'denied' };
    if (response.status === 400) return { kind: 'invalid', errors: fieldErrors(await response.json()) };
    if (response.status !== (fileId ? 200 : 201)) return { kind: 'uncertain' };
    const body = object(await response.json());
    const detail = parseFileDetail(body, fileId ?? id(body.id));
    if (controller.signal.aborted) return { kind: 'uncertain' };
    if (file) {
      if (detail.code !== file.code || detail.source !== file.source || !matchesPatch(detail, data))
        return { kind: 'uncertain' };
    } else if (detail.transaction_type !== data.transaction_type || detail.city !== data.city ||
        detail.region !== data.region || (data.assigned_to && detail.assigned_to !== data.assigned_to))
      return { kind: 'uncertain' };
    return { kind: 'saved', id: detail.id };
  } catch {
    // The transaction may have committed even if the response was lost or incomplete.
    return { kind: 'uncertain' };
  } finally { clearTimeout(timer); }
}
