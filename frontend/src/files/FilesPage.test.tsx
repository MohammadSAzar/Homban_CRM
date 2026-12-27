// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { AuthBoundary } from '../auth/AuthBoundary';
import { ApiError } from '../auth/api';
import { AuthStore } from '../auth/store';
import { deferred, fakeApi, testUser } from '../auth/testHelpers';
import { FilesPage } from './FilesPage';
import { response, wireFile, wirePage } from './testHelpers';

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
async function render(store = new AuthStore(fakeApi())) {
  await act(async () => root.render(<MemoryRouter initialEntries={['/files']}><AuthProvider store={store}>
    <AuthBoundary><FilesPage/></AuthBoundary></AuthProvider></MemoryRouter>));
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
    expect(host.querySelector('a')).toBeNull();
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
