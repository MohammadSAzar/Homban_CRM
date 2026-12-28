// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { AuthBoundary } from '../auth/AuthBoundary';
import { ApiError } from '../auth/api';
import { AuthStore } from '../auth/store';
import { deferred, fakeApi, testUser } from '../auth/testHelpers';
import { FilesPage } from './FilesPage';
import { response, wireDetail, wireFile, wirePage } from './testHelpers';

let host: HTMLDivElement;
let root: Root;
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('BroadcastChannel', undefined);
  fetcher = vi.fn().mockResolvedValue(response(wirePage()));
  vi.stubGlobal('fetch', fetcher);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
let navigate: NavigateFunction;
function TestRoutes() {
  navigate = useNavigate();
  return <Routes><Route path="/files/:fileId?" element={<FilesPage/>}/></Routes>;
}
async function render(store = new AuthStore(fakeApi()), path = '/files') {
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><AuthProvider store={store}>
    <AuthBoundary><TestRoutes/></AuthBoundary></AuthProvider></MemoryRouter>));
  return store;
}
async function click(label: string) {
  const button = [...host.querySelectorAll('button')].find(item => item.textContent === label);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}
async function select(id: string, value: string) {
  await act(async () => {
    const element = host.querySelector<HTMLSelectElement>(`#${id}`)!;
    element.value = value; element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
describe('authenticated responsive Files screen', () => {
  it('keeps the filtered second page across hidden, visible and focus events for the same session', async () => {
    const api = fakeApi();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    fetcher.mockResolvedValue(response(wirePage([wireFile()], { count: 51, next: '/next' })));
    await render(new AuthStore(api));
    await select('files-transaction', 'sale');
    fetcher.mockResolvedValue(response(wirePage([wireFile({ code: 'PF-SECOND' })], { count: 51, previous: '/first' })));
    await click('بعدی');
    const pageTwo = '/api/v1/property-files/?page=2&transaction_type=sale';
    expect(fetcher.mock.lastCall?.[0]).toBe(pageTwo);
    visibility.mockReturnValue('hidden');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(api.me).toHaveBeenCalledTimes(1);

    const pending = deferred<typeof testUser>();
    vi.mocked(api.me).mockReturnValueOnce(pending.promise);
    visibility.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    expect(api.me).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(host.textContent).not.toContain('PF-SECOND');
    await act(async () => pending.resolve({ ...testUser, first_name: 'تازه' }));
    expect(api.activity).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher.mock.lastCall?.[0]).toBe(pageTwo);
    expect(host.querySelector<HTMLSelectElement>('#files-transaction')?.value).toBe('sale');
    expect(host.textContent).toContain('صفحه ۲');
    expect(host.textContent).toContain('PF-SECOND');
    await click('تازه‌سازی');
    expect(fetcher.mock.lastCall?.[0]).toBe(pageTwo);
    await click('پاک کردن فیلترها');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1');
  });

  it.each([{ id: 'another-user' }, { workspace_id: 'another-workspace' }, { role: 'secretary' },
    { workspace_mode: 'team' as const }])('drops the query and late rows on foreground scope change %o', async change => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const api = fakeApi();
    await render(new AuthStore(api));
    const old = deferred<Response>();
    fetcher.mockReturnValueOnce(old.promise).mockResolvedValue(response(wirePage([])));
    await select('files-status', 'active');
    const signal = fetcher.mock.lastCall?.[1].signal as AbortSignal;
    vi.mocked(api.me).mockResolvedValueOnce({ ...testUser, ...change });
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(signal.aborted).toBe(true);
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1');
    expect(host.querySelector<HTMLSelectElement>('#files-status')?.value).toBe('');
    await act(async () => old.resolve(response(wirePage([wireFile({ code: 'PF-STALE' })]))));
    expect(host.textContent).not.toContain('PF-STALE');
  });

  it.each(['expired', 'logout', 'cross-tab'])('clears protected state during foreground revalidation on %s', async reason => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const api = fakeApi();
    const store = await render(new AuthStore(api));
    const pending = deferred<typeof testUser>();
    vi.mocked(api.me).mockReturnValueOnce(pending.promise);
    await act(async () => { window.dispatchEvent(new Event('pageshow')); });
    expect(store.getSnapshot().status).toBe('revalidating');
    await act(async () => {
      if (reason === 'expired') pending.reject(new ApiError(401));
      else {
        if (reason === 'logout') await store.logout();
        else store.receive('signed-out');
        pending.resolve({ ...testUser });
      }
    });
    expect(store.getSnapshot()).toMatchObject({ status: 'anonymous', user: null });
    expect(host.querySelector('input[name="password"]')).not.toBeNull();
    expect(host.textContent).not.toContain('PF-TEST');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('loads one scoped list and supplies semantic table and card presentations without private fields or actions', async () => {
    const city = 'شهر آزمایشی با نام بسیار طولانی برای نمایش در فهرست';
    const region = 'Region-1234567890-XYZ';
    fetcher.mockResolvedValue(response(wirePage([wireFile({
      city_name: city, region_name: region, owner_phone: 'PRIVATE', address: 'PRIVATE', description: 'PRIVATE',
    })])));
    await render();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(host.querySelector('table caption')?.textContent).toBe('فایل‌های قابل دسترسی');
    expect(host.querySelector('.files-cards article h2')?.textContent).toContain('PF-TEST');
    expect(host.querySelector('th[scope="row"] bdi')?.getAttribute('dir')).toBe('ltr');
    expect(host.querySelector('.files-cards h2 bdi')?.getAttribute('dir')).toBe('ltr');
    expect(host.querySelector('.files-cards .file-location')?.textContent)
      .toBe(host.querySelector('th[scope="row"] .file-location')?.textContent);
    for (const layout of ['.files-cards', '.files-table']) {
      const location = host.querySelector(layout + ' .file-location')!;
      const names = location.querySelectorAll('bdi[aria-hidden="true"]');
      expect(Array.from(names, name => name.textContent)).toEqual(['شهر آزمایشی…', 'Region-123456…']);
      expect(Array.from(names, name => name.getAttribute('title'))).toEqual([city, region]);
      expect(Array.from(location.querySelectorAll('.visually-hidden'), name => name.textContent)).toEqual([city, region]);
    }
    expect(host.textContent).not.toContain('PRIVATE');
    expect(host.querySelectorAll('a')).toHaveLength(3);
    expect(host.querySelector('.create-link')?.getAttribute('href')).toBe('/files/new');
    for (const selector of ['th[scope="row"] a', '.files-cards h2 a']) {
      expect(host.querySelector(selector)?.getAttribute('href')).toBe(`/files/${wireFile().id}`);
    }
    expect(host.querySelector('input')).toBeNull();
    expect(host.textContent).toContain('۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹ تومان');
  });
  it('shows rent zero values, nulls and valuable/status badges', async () => {
    fetcher.mockResolvedValue(response(wirePage([wireFile({ transaction_type: 'rent', status: 'archived', total_price: null,
      deposit_amount: '0.00', monthly_rent: '0.00', region_name: null, is_valuable: true })])));
    await render();
    expect(host.querySelector('.files-cards')?.textContent).toContain('ودیعه: ۰ تومان');
    expect(host.querySelector('.files-cards')?.textContent).toContain('اجاره ماهانه: ۰ تومان');
    expect(host.querySelector('.files-cards')?.textContent).toContain('منطقه نامشخص');
    expect(host.querySelector('.files-badges')?.textContent).toContain('بایگانی‌شده');
    for (const layout of ['.files-cards', '.files-table']) {
      expect(host.querySelector(layout + ' .valuable')?.textContent).toBe('ارزشمند');
      expect(host.querySelector(layout + ' .file-price')?.textContent).toContain('اجاره ماهانه: ۰ تومان');
    }
  });
  it('uses server count and local page construction; every filter and reset returns to page one', async () => {
    fetcher.mockResolvedValue(response(wirePage([wireFile()], { count: 51, next: 'https://foreign.invalid/' })));
    await render();
    expect(host.textContent).toContain('۵۱ فایل مطابق فیلترها');
    await click('بعدی');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=2');
    await select('files-transaction', 'rent');
    await select('files-status', 'active');
    await select('files-valuable', 'false');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1&transaction_type=rent&status=active&is_valuable=false');
    await click('پاک کردن فیلترها');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1');
  });
  it('distinguishes real empty and filtered empty states', async () => {
    fetcher.mockResolvedValue(response(wirePage([])));
    await render();
    expect(host.textContent).toContain('هنوز فایلی برای نمایش');
    await select('files-status', 'active');
    expect(host.textContent).toContain('فایلی با این فیلترها پیدا نشد');
    expect(host.querySelector('table')).toBeNull();
  });
  it('keeps network failure separate from empty results and retries explicitly', async () => {
    fetcher.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response(wirePage([])));
    const store = await render();
    expect(store.getSnapshot().status).toBe('authenticated');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('دریافت فایل‌ها انجام نشد');
    expect(host.textContent).not.toContain('هنوز فایلی');
    await click('تلاش دوباره');
    expect(host.textContent).toContain('هنوز فایلی');
  });
  it('clears rows on refresh and handles forbidden without logout or auth revalidation', async () => {
    const api = fakeApi();
    const store = await render(new AuthStore(api));
    fetcher.mockResolvedValue(response({}, 403));
    await click('تازه‌سازی');
    expect(host.textContent).not.toContain('PF-TEST');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('اجازه مشاهده فایل‌ها را ندارید.');
    expect(store.getSnapshot().status).toBe('authenticated');
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(api.logout).not.toHaveBeenCalled();
  });
  it('recovers invalid pages to page one', async () => {
    fetcher.mockResolvedValueOnce(response(wirePage([], { count: 51, next: '/api/v1/property-files/?page=2' })))
      .mockResolvedValueOnce(response({}, 404)).mockResolvedValue(response(wirePage([])));
    await render(); await click('بعدی');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('صفحه دیگر');
    await click('بازگشت به صفحه اول');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1');
  });
  it.each([400, 500, 502])('shows an explicit error for %s instead of fabricated empty success', async status => {
    fetcher.mockResolvedValue(status === 502 ? response({ unexpected: true }) : response({}, status));
    await render();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('table')).toBeNull();
    expect(host.textContent).not.toContain('هنوز فایلی');
  });
  it('cancels a pending pagination request on filter change and supports previous-page navigation', async () => {
    const pending = deferred<Response>();
    fetcher.mockResolvedValueOnce(response(wirePage([], { count: 51, next: '/ignored' })))
      .mockReturnValueOnce(pending.promise).mockResolvedValue(response(wirePage([])));
    await render(); await click('بعدی');
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    await select('files-valuable', 'true');
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(response(wirePage([wireFile({ code: 'PF-OLD-PAGE' })]))));
    expect(host.textContent).not.toContain('PF-OLD-PAGE');
    fetcher.mockResolvedValueOnce(response(wirePage([], { count: 51, next: '/ignored' })))
      .mockResolvedValueOnce(response(wirePage([], { count: 51, previous: '/ignored' })))
      .mockResolvedValue(response(wirePage([])));
    await click('پاک کردن فیلترها'); await click('بعدی'); await click('قبلی');
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=1');
  });
  it('revalidates a repeated 401 once without a remount retry loop', async () => {
    const api = fakeApi(); fetcher.mockResolvedValue(response({}, 401));
    await render(new AuthStore(api));
    expect(api.me).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('دسترسی نشست');
  });
  it('expired session revalidation removes Files and shows login', async () => {
    const api = fakeApi(); vi.mocked(api.me).mockResolvedValueOnce(testUser).mockRejectedValue(new ApiError(401));
    fetcher.mockResolvedValue(response({}, 401));
    await render(new AuthStore(api));
    expect(host.querySelector('input[name="password"]')).not.toBeNull();
    expect(host.querySelector('#files-heading')).toBeNull();
  });
  it('aborts old filter requests and ignores late completion even if transport ignores abort', async () => {
    const old = deferred<Response>();
    fetcher.mockReturnValueOnce(old.promise).mockResolvedValue(response(wirePage([wireFile({ code: 'PF-CURRENT' })])));
    await render();
    expect(host.textContent).toContain('در حال دریافت فایل‌ها');
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    await select('files-status', 'active');
    expect(signal.aborted).toBe(true);
    await act(async () => old.resolve(response(wirePage([wireFile({ code: 'PF-STALE' })]))));
    expect(host.textContent).toContain('PF-CURRENT');
    expect(host.textContent).not.toContain('PF-STALE');
  });
  it.each(['logout', 'cross-tab', 'workspace', 'role'] as const)('discards pending data during %s transition', async transition => {
    const old = deferred<Response>();
    fetcher.mockReturnValueOnce(old.promise).mockResolvedValue(response(wirePage([])));
    const api = fakeApi(); const store = await render(new AuthStore(api));
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    await act(async () => {
      if (transition === 'logout') await store.logout();
      else if (transition === 'cross-tab') store.receive('signed-out');
      else {
        vi.mocked(api.me).mockResolvedValue(transition === 'workspace' ? { ...testUser, workspace_id: 'changed-workspace' } : { ...testUser, role: 'secretary' });
        if (transition === 'role') fetcher.mockResolvedValue(response({}, 403));
        store.receive('session-changed');
      }
    });
    expect(signal.aborted).toBe(true);
    await act(async () => old.resolve(response(wirePage([wireFile({ code: 'PF-OLD-IDENTITY' })]))));
    expect(host.textContent).not.toContain('PF-OLD-IDENTITY');
  });
  it('aborts when navigating away/unmounting the protected screen', async () => {
    const old = deferred<Response>(); fetcher.mockReturnValue(old.promise);
    await render();
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    await act(async () => root.render(<p>صفحه دیگر</p>));
    expect(signal.aborted).toBe(true);
    await act(async () => old.resolve(response(wirePage())));
    expect(host.textContent).toBe('صفحه دیگر');
  });
});

describe('authenticated file detail', () => {
  const path = `/files/${wireFile().id}`;
  const secondId = '00000000-0000-4000-8000-000000000002';

  it.each(['.files-cards a', '.files-table a'])('opens the same 0004 detail contract via %s', async selector => {
    const file = wireFile();
    fetcher.mockResolvedValueOnce(response(wirePage([file])))
      .mockResolvedValueOnce(response(wireDetail({
        id: file.id, building_age: -1, parking_count: 'over_3', storage: true, storage_count: 7,
        elevator: null, elevator_count: null, valuable_reasons: ['نور', 'آرامش'],
      })));
    await render();
    await act(async () => host.querySelector<HTMLAnchorElement>(selector)!.click());
    expect(fetcher.mock.lastCall?.[0]).toBe(`/api/v1/property-files/${file.id}/`);
    expect(host.querySelector('[role=alert]')).toBeNull();
    for (const text of ['کلید نخورده', 'بیش از ۳', 'آرامش', 'نور', 'انباریدارد (۷)'])
      expect(host.querySelector('.file-detail')?.textContent).toContain(text);
  });

  it('displays historical nulls and an empty reason list without applying new write limits', async () => {
    fetcher.mockResolvedValue(response(wireDetail({
      building_age: null, total_floors: 51, parking_count: null, valuable_reasons: [],
    })));
    await render(undefined, path);
    expect(host.textContent).toContain('سن بنانامشخص');
    expect(host.textContent).toContain('تعداد طبقات۵۱');
    expect(host.textContent).toContain('پارکینگدارد');
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  it.each([response({}, 502), response(wireDetail({ parking_count: -1 })),
    response(wireDetail({ valuable_reasons: [{ reason: 'نور' }] }))])(
    'withholds private data on gateway and invalid detail responses', async result => {
      fetcher.mockResolvedValue(result);
      await render(undefined, path);
      expect(host.querySelector('[role=alert]')?.textContent).toContain('پاسخ جزئیات فایل قابل نمایش نیست.');
      expect(host.textContent).not.toContain('مالک آزمایشی');
    });

  it.each(['desktop', 'mobile'])('returns from %s to a freshly authorized filtered page two', async layout => {
    fetcher.mockResolvedValue(response(wirePage([wireFile()], { count: 51, next: '/next' })));
    await render();
    await select('files-transaction', 'sale');
    await click('بعدی');
    expect(fetcher).toHaveBeenCalledTimes(3);
    fetcher.mockResolvedValueOnce(response(wireDetail()));
    const selector = layout === 'desktop' ? '.files-table a' : '.files-cards a';
    await act(async () => host.querySelector<HTMLAnchorElement>(selector)!.click());
    expect(host.textContent).toContain('مالک آزمایشی');
    expect(host.querySelector('table')).toBeNull();
    fetcher.mockResolvedValueOnce(response(wirePage([wireFile({ code: 'PF-FRESH' })], { count: 51, previous: '/first' })));
    await act(async () => {
      if (layout === 'desktop') await navigate(-1);
      else host.querySelector<HTMLAnchorElement>('.detail-back')!.click();
    });
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(fetcher.mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=2&transaction_type=sale');
    expect(host.querySelector<HTMLSelectElement>('#files-transaction')?.value).toBe('sale');
    expect(host.textContent).toContain('صفحه ۲');
    expect(host.textContent).toContain('PF-FRESH');
    expect(host.textContent).not.toContain('مالک آزمایشی');
  });

  it('continues a direct URL after login and renders authorized text, full location and exact sale values', async () => {
    const api = fakeApi();
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(401));
    const city = 'نام کامل شهر آزمایشی بسیار طولانی';
    fetcher.mockResolvedValue(response(wireDetail({ city_name: city, price_per_square_meter: '45000000.00' })));
    const store = await render(new AuthStore(api), path);
    expect(host.querySelector('form')).not.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => store.login({ username: 'test', password: 'test' }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.lastCall?.[0]).toBe(`/api/v1/property-files/${wireFile().id}/`);
    for (const text of [city, 'نشانی آزمایشی', 'مالک آزمایشی', '۰۰۰۰۰', '۰۰۰۰۱', 'نور مناسب',
      '<em>متن آزمایشی</em>', '۹۹۹٬۹۹۹٬۹۹۹ میلیارد و ۹۹۹ میلیون و ۹۹۹ هزار و ۹۹۹٫۹۹ تومان', '۴۵ میلیون تومان',
      'پارکینگدارد', 'انباریندارد', 'آسانسورنامشخص', 'طبقه واحد۰', 'سن بنانوساز']) {
      expect(host.textContent).toContain(text);
    }
    expect(host.querySelectorAll('time')).toHaveLength(2);
    expect(host.querySelector('em, img, a[href^="tel:"]')).toBeNull();
  });

  it('shows known quantities, basements and the never-occupied category', async () => {
    fetcher.mockResolvedValue(response(wireDetail({ parking_count: 'over_3', storage: true, storage_count: 7, unit_floor: -2, building_age: -1 })));
    await render(undefined, path);
    for (const text of ['پارکینگدارد (بیش از ۳)', 'انباریدارد (۷)', 'طبقه واحدمنفی ۲', 'سن بناکلید نخورده'])
      expect(host.textContent).toContain(text);
  });

  it('uses the same compact formatter for the deposit and monthly rent', async () => {
    fetcher.mockResolvedValue(response(wireDetail({ transaction_type: 'rent', deposit_amount: '900000000.00',
      monthly_rent: '25500000.00', price_per_square_meter: null, total_price: null })));
    await render(undefined, path);
    expect(Array.from(host.querySelectorAll('.detail-finance dd'), element => element.textContent))
      .toEqual(['۹۰۰ میلیون تومان', '۲۵ میلیون و ۵۰۰ هزار تومان']);
  });

  it('shows zero rent values and empty contact fields without sale amounts', async () => {
    fetcher.mockResolvedValue(response(wireDetail({ transaction_type: 'rent', deposit_amount: '0.00',
      monthly_rent: '0.00', price_per_square_meter: null, total_price: null, owner_phone: '' })));
    await render(undefined, path);
    expect(host.textContent).toContain('ودیعه۰ تومان');
    expect(host.textContent).toContain('اجاره ماهانه۰ تومان');
    expect(host.textContent).toContain('تلفن مالکثبت نشده');
    expect(host.textContent).not.toContain('قیمت کل');
  });

  it('never sends an invalid route to the API', async () => {
    await render(undefined, '/files/not-a-uuid');
    expect(fetcher).not.toHaveBeenCalled();
    expect(host.querySelector('[role=alert]')?.textContent).toContain('شناسه');
  });

  it.each([401, 403, 404])('withholds contacts for HTTP %s and bounds session checks', async status => {
    fetcher.mockResolvedValue(response(wireDetail(), status));
    await render(undefined, path);
    expect(fetcher).toHaveBeenCalledTimes(status === 401 ? 2 : 1);
    expect(host.querySelector('[role=alert]')?.textContent).toContain(
      status === 401 ? 'نشست' : status === 403 ? 'اجازه' : 'در دسترس نیست');
    expect(host.textContent).not.toContain('مالک آزمایشی');
  });

  it('retries network, server and malformed responses only on request', async () => {
    fetcher.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({}, 500))
      .mockResolvedValueOnce(response(wireDetail({ id: secondId }))).mockResolvedValue(response(wireDetail()));
    await render(undefined, path);
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(fetcher).toHaveBeenCalledTimes(attempt);
      expect(host.querySelector('[role=alert]')).not.toBeNull();
      expect(host.textContent).not.toContain('مالک آزمایشی');
      await click('تلاش دوباره');
    }
    expect(host.textContent).toContain('مالک آزمایشی');
  });

  it('aborts on record changes and ignores late responses', async () => {
    const old = deferred<Response>();
    fetcher.mockReturnValueOnce(old.promise).mockResolvedValue(response(wireDetail({ id: secondId, owner_name: 'تازه' })));
    await render(undefined, path);
    expect(host.querySelector('[role=status]')?.textContent).toContain('در حال دریافت');
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    await act(async () => { await navigate(`/files/${secondId}`); });
    expect(signal.aborted).toBe(true);
    await act(async () => old.resolve(response(wireDetail())));
    expect(host.textContent).toContain('تازه');
    expect(host.textContent).not.toContain('مالک آزمایشی');
  });

  it.each(['same', 'workspace', 'identity', 'logout', 'cross-tab'])('clears private details on %s revalidation', async mode => {
    const api = fakeApi();
    fetcher.mockResolvedValueOnce(response(wireDetail())).mockResolvedValue(
      mode === 'same' ? response(wireDetail({ owner_name: 'تازه' })) : response({}, 404));
    const store = await render(new AuthStore(api), path);
    expect(host.textContent).toContain('مالک آزمایشی');
    const pending = deferred<typeof testUser>();
    vi.mocked(api.me).mockReturnValueOnce(pending.promise);
    await act(async () => { void store.check('foreground'); });
    expect(host.textContent).not.toContain('مالک آزمایشی');
    await act(async () => {
      if (mode === 'logout') await store.logout();
      if (mode === 'cross-tab') store.receive('signed-out');
      pending.resolve({ ...testUser, id: mode === 'identity' ? 'other' : testUser.id,
        workspace_id: mode === 'workspace' ? 'other' : testUser.workspace_id });
    });
    expect(host.textContent).not.toContain('مالک آزمایشی');
    if (mode === 'logout' || mode === 'cross-tab') {
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(host.querySelector('form')).not.toBeNull();
    } else {
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(host.textContent).toContain(mode === 'same' ? 'تازه' : 'در دسترس نیست');
    }
  });
});
