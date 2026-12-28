import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFileDetail, fetchFiles, FilesError, filesUrl, initialQuery, parseFileDetail, parseFilePage } from './api';
import { response, wireDetail, wireFile, wirePage } from './testHelpers';
import { formatDecimal, formatMoney } from './format';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('canonical Files read contract', () => {
  it('builds only supported same-origin query parameters', () => {
    expect(filesUrl(initialQuery)).toBe('/api/v1/property-files/?page=1');
    expect(filesUrl({ page: 2, transaction_type: 'rent', status: 'archived', is_valuable: 'false' }))
      .toBe('/api/v1/property-files/?page=2&transaction_type=rent&status=archived&is_valuable=false');
    expect(() => filesUrl({ ...initialQuery, page: 0 })).toThrow(FilesError);
  });
  it('uses browser credentials and never follows pagination URLs or requests details', async () => {
    const fetcher = vi.fn().mockResolvedValue(response(wirePage([], { next: 'https://untrusted.invalid/api/' })));
    vi.stubGlobal('fetch', fetcher);
    const page = await fetchFiles(initialQuery, new AbortController().signal);
    expect(page.hasNext).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('/api/v1/property-files/?page=1', expect.objectContaining({
      method: 'GET', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/json' },
    }));
  });
  it('projects only safe display fields and preserves decimal strings', () => {
    const parsed = parseFilePage(wirePage([wireFile({ owner_phone: 'PRIVATE', address: 'PRIVATE', description: 'PRIVATE', images: ['PRIVATE'] })]));
    expect(JSON.stringify(parsed)).not.toContain('PRIVATE');
    expect(parsed.results[0].total_price).toBe('999999999999999999.99');
    expect(parsed.results[0].bedrooms).toBe(0);
    expect(parsed.results[0].deposit_amount).toBeNull();
  });
  it.each([
    null, {}, wirePage([], { count: -1 }), wirePage([], { next: {} }),
    wirePage([wireFile({ area: 90 })]), wirePage([wireFile({ total_price: '1e18' })]),
    wirePage([wireFile({ total_price: '1.999' })]), wirePage([wireFile({ status: 'approved' })]),
    wirePage([wireFile({ bedrooms: -1 })]), wirePage([wireFile({ is_valuable: 'false' })]),
    wirePage(Array.from({ length: 51 }, () => wireFile())),
  ])('rejects malformed or oversized responses', value => { expect(() => parseFilePage(value)).toThrow(FilesError); });
  it.each([400, 401, 403, 404, 500])('retains HTTP %s without returning empty success', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({}, status)));
    await expect(fetchFiles(initialQuery, new AbortController().signal)).rejects.toMatchObject({ status });
  });
  it('distinguishes malformed JSON and network failures', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => { throw new Error('test'); } });
    vi.stubGlobal('fetch', fetcher);
    await expect(fetchFiles(initialQuery, new AbortController().signal)).rejects.toMatchObject({ status: 502 });
    fetcher.mockRejectedValue(new Error('offline'));
    await expect(fetchFiles(initialQuery, new AbortController().signal)).rejects.toMatchObject({ status: 0 });
  });
  it('propagates cancellation and bounds timeout', async () => {
    vi.useFakeTimers();
    let active!: AbortSignal;
    vi.stubGlobal('fetch', vi.fn((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      active = options.signal as AbortSignal;
      active.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    })));
    const controller = new AbortController();
    const first = fetchFiles(initialQuery, controller.signal);
    const firstAssertion = expect(first).rejects.toMatchObject({ status: 0 });
    controller.abort();
    expect(active.aborted).toBe(true);
    await firstAssertion;
    const second = fetchFiles(initialQuery, new AbortController().signal);
    const secondAssertion = expect(second).rejects.toMatchObject({ status: 0 });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(active.aborted).toBe(true);
    await secondAssertion;
  });
});
describe('canonical detail projection', () => {
  const id = wireFile().id;
  it('only fetches a valid UUID and excludes image references', async () => {
    const fetcher = vi.fn().mockResolvedValue(response(wireDetail()));
    vi.stubGlobal('fetch', fetcher);
    const signal = new AbortController().signal;
    await expect(fetchFileDetail('../other', signal)).rejects.toMatchObject({ status: 400 });
    const detail = await fetchFileDetail(id, signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(`/api/v1/property-files/${id}/`, expect.objectContaining({
      method: 'GET', credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
    }));
    expect(detail.total_price).toBe('999999999999999999.99');
    expect(JSON.stringify(detail)).not.toContain('PRIVATE-IMAGE');
  });
  it.each([{ id: '00000000-0000-4000-8000-000000000002' }, { id: 'invalid' }, { parking: 0 },
    { city: null }, { region: 'invalid' }, { assigned_to: { ...wireFile().assigned_to, id: 'invalid' } },
    { unit_floor: -3 }, { storage_count: "over_3" }, { parking_count: 0 }, { storage_count: 2 },
    { source: 'other' }, { building_age: -2 }, { address: null }, { owner_phone: 0 },
    { valuable_reasons: [{}] }, { updated_at: 'invalid' }, { price_per_square_meter: null },
    { deposit_amount: '0.00' }, { transaction_type: 'rent' }, { area: '0.00' }])(
    'rejects invalid detail %o', change => {
      expect(() => parseFileDetail(wireDetail(change), id)).toThrow(FilesError);
    });
});
describe('exact Persian decimal presentation', () => {
  it('does not lose precision or confuse zero with missing values', () => {
    expect(formatMoney('999999999999999999.99')).toBe('۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹ تومان');
    expect(formatMoney('0.00')).toBe('۰ تومان');
    expect(formatMoney(null)).toBe('نامشخص');
    expect(formatDecimal('90.25')).toBe('۹۰٫۲۵');
    expect(formatDecimal('90.10')).toBe('۹۰٫۱');
  });
});
