import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuthApi } from '../auth/api';
import { testUser } from '../auth/testHelpers';
import { emptyDraft, prepare } from './creation';
import { createFile, loadOptions, loadRegions } from './creationApi';
import { response, wirePage } from './testHelpers';

const city = '00000000-0000-4000-8000-000000000010';
const region = '00000000-0000-4000-8000-000000000020';
const consultant = '00000000-0000-4000-8000-000000000030';
const options = { cities: [{ id: city, name: 'شهر' }], consultants: null };
const regions = [{ id: region, name: 'منطقه' }];
const sale = { ...emptyDraft(), transaction_type: 'sale', city, region, bedrooms: '۰', area: '۹۰٫۲۵',
  total_price: '۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹', parking: 'false', storage: 'true', owner_phone: '۰۰۰',
  building_age: '٠', reasons: ['نور مناسب', 'دسترسی'], is_valuable: 'true' };

afterEach(() => { vi.unstubAllGlobals(); });

describe('canonical creation', () => {
  it('keeps exact strings, tri-state facilities, zero and server-owned fields separate', () => {
    const { data, errors } = prepare(sale, options, regions);
    expect(errors).toEqual({});
    expect(data).toMatchObject({ area: '90.25', total_price: '999999999999999999.99', bedrooms: 0,
      parking: false, storage: true, elevator: null, building_age: 0, unit_floor: null,
      is_valuable: true, valuable_reasons: ['نور مناسب', 'دسترسی'], owner_phone: '000' });
    for (const key of ['assigned_to', 'source', 'workspace', 'code', 'price_per_square_meter', 'monthly_rent', 'deposit_amount'])
      expect(data).not.toHaveProperty(key);
  });
  it('requires both rent amounts and omits the previous sale amount', () => {
    const rent = { ...sale, transaction_type: 'rent' };
    expect(prepare(rent, options, regions).errors).toMatchObject({ deposit_amount: expect.any(String), monthly_rent: expect.any(String) });
    const result = prepare({ ...rent, deposit_amount: '۰', monthly_rent: '٢٥٫٥٠' }, options, regions);
    expect(result.errors).toEqual({});
    expect(result.data).toMatchObject({ deposit_amount: '0', monthly_rent: '25.50' });
    expect(result.data).not.toHaveProperty('total_price');
  });
  it('applies MySQL integer and decimal bounds without discarding zeros or imposing a phone pattern', () => {
    const valid = prepare({ ...sale, area: '۲۰٫۰۱', bedrooms: '۶۵۵۳۵', unit_floor: '0',
      owner_phone: '+۹۸ (۲۱) ۱۲۳-۴۵۶', visit_contact_phone: '001-2 ext ٣' }, options, regions);
    expect(valid.errors).toEqual({});
    expect(valid.data).toMatchObject({ area: '20.01', bedrooms: 65535, unit_floor: 0, total_floors: null,
      owner_phone: '+98 (21) 123-456', visit_contact_phone: '001-2 ext 3' });
    expect(prepare({ ...sale, area: '20000.00' }, options, regions).errors).toEqual({});
  });
  it.each([{ area: '19.99' }, { area: '20000.01' }, { area: '20.001' }, { unit_floor: '-3' },
    { units_per_floor: '0' }, { storage_count: '0' }, { storage_count: '1.5' }, { parking_count: '1' },
    { area: '10000000000' }, { area: '۰٫۰۰۱' }, { total_price: '1'.repeat(19) },
    { units_per_floor: '65536' }, { building_age: '1.5' }, { owner_name: 'ن'.repeat(151) },
    { owner_phone: '0'.repeat(21) }, { visit_contact_phone: '1'.repeat(21) }, { valuable_reasons: 'ثبت نشده' },
    { description: 'a\u0000b' }])('flags field constraint violations %o', change => {
    expect(prepare({ ...sale, ...change }, options, regions).errors).toHaveProperty(Object.keys(change)[0]);
  });
  it.each([{ area: '0' }, { bedrooms: '-1' }, { bedrooms: '' }, { total_price: '1e10' }, { total_price: '12,34' },
    { total_price: '1.999' }, { region: city }, { city: '' }])(
    'rejects incomplete or invalid data %o', change => {
      expect(prepare({ ...sale, ...change }, options, regions).errors).toHaveProperty(Object.keys(change)[0]);
    });
  it('rejects blank and oversized tags', () => {
    for (const reason of [' ', 'س'.repeat(151)])
      expect(prepare({ ...sale, reasons: [reason] }, options, regions).errors.valuable_reasons).toBeTruthy();
  });
  it.each(['-2', '-1', '0'])('keeps floor %s independent of the age category', unit_floor => {
    const result = prepare({ ...sale, unit_floor, area: '20', building_age: '-1', total_floors: '1' }, options, regions);
    expect(result.errors).toEqual({});
    expect(result.data).toMatchObject({ unit_floor: Number(unit_floor), building_age: -1, storage_count: null });
  });
  it.each(['0', '۵۱'])('rejects total floors %s', total_floors => {
    expect(prepare({ ...sale, total_floors }, options, regions).errors.total_floors).toContain('۱ تا ۵۰');
  });
  it.each(['', '١', '۵۰'])('allows total floors %s', total_floors => {
    const result = prepare({ ...sale, total_floors, unit_floor: '1' }, options, regions);
    expect(result.errors).toEqual({});
    expect(result.data.total_floors).toBe(total_floors === '' ? null : total_floors === '١' ? 1 : 50);
  });
  it('rejects invalid floors, quantities and duplicate reasons', () => {
    const { errors } = prepare({ ...sale, unit_floor: '4', total_floors: '3', storage_count: '4',
      reasons: ['نور', 'نور'] }, options, regions);
    expect(errors).toMatchObject({ unit_floor: expect.any(String), storage_count: expect.any(String),
      valuable_reasons: expect.any(String) });
  });
  it.each(['range_manager', 'agency_manager'])('uses only assignment options for %s and filters regions by city', async role => {
    const actor = { ...testUser, role };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/v1/property-files/eligible-consultants/?page=1') return response(wirePage([{ id: consultant, name: 'test' }]));
      if (url.includes('/regions/')) return response(wirePage([{ id: region, city, name: 'منطقه', is_active: true },
        { id: city, city: region, name: 'دیگر', is_active: true }]));
      if (url.includes('/cities/')) return response(wirePage([{ id: city, name: 'شهر', is_active: true }]));
      throw new Error('Unexpected request');
    }));
    const signal = new AbortController().signal;
    const loaded = await loadOptions(actor, signal);
    expect(loaded.consultants).toEqual([{ id: consultant, name: 'test' }]);
    expect(await loadRegions(city, signal)).toEqual(regions);
    expect(prepare(sale, loaded, regions).errors.assigned_to).toBeTruthy();
    expect(prepare({ ...sale, assigned_to: city }, loaded, regions).errors.assigned_to).toBeTruthy();
    expect(prepare({ ...sale, assigned_to: consultant }, loaded, regions).data.assigned_to).toBe(consultant);
  });
  it('does not fall back to file summaries when lookup is forbidden', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('/cities/') ? response(wirePage([])) : response({}, 403)));
    await expect(loadOptions({ ...testUser, role: 'agency_manager' }, new AbortController().signal))
      .rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it.each(['range_manager', 'agency_manager'])('loads and accepts the 51st authorized choice for %s', async role => {
    const roster = Array.from({ length: 51 }, (_, index) => ({
      id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'), name: 'مشاور ' + index,
    }));
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/cities/')) return response(wirePage([{ id: city, name: 'شهر', is_active: true }]));
      if (url.endsWith('eligible-consultants/?page=1'))
        return response(wirePage(roster.slice(0, 50), { count: 51, next: 'https://untrusted.invalid/' }));
      if (url.endsWith('eligible-consultants/?page=2')) return response(wirePage(roster.slice(50), { count: 51 }));
      throw new Error('Unexpected request');
    }));
    const loaded = await loadOptions({ ...testUser, role }, new AbortController().signal);
    expect(loaded.consultants).toEqual(roster);
    expect(prepare({ ...sale, assigned_to: roster[50].id }, loaded, regions).data.assigned_to).toBe(roster[50].id);
  });
  it('rejects duplicate identities instead of silently shortening a changed roster', async () => {
    const member = { id: consultant, name: 'مشاور' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      response(wirePage(url.includes('/cities/') ? [] : [member, member]))));
    await expect(loadOptions({ ...testUser, role: 'agency_manager' }, new AbortController().signal))
      .rejects.toMatchObject({ status: 502 });
  });
  it('skips the manager lookup and ignores an injected assignment for consultants', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(wirePage([{ id: city, name: 'شهر', is_active: true }]))));
    const loaded = await loadOptions(testUser, new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(loaded.consultants).toBeNull();
    expect(prepare({ ...sale, assigned_to: consultant }, loaded, regions).data).not.toHaveProperty('assigned_to');
  });
  it('uses session CSRF and never retries a POST or trusts an incomplete 201', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response({ csrf_token: 'test-token' })).mockResolvedValueOnce(response({}, 201));
    vi.stubGlobal('fetch', fetcher);
    const api = createAuthApi(fetcher);
    const { data } = prepare(sale, options, regions);
    expect(await createFile(data, await api.csrf(), new AbortController())).toEqual({ kind: 'uncertain' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toBe('/api/v1/auth/session/csrf/');
    expect(fetcher.mock.calls[1]).toEqual(['/api/v1/property-files/', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store',
      headers: expect.objectContaining({ 'X-CSRFToken': 'test-token' }), body: JSON.stringify(data),
    })]);
  });
});
