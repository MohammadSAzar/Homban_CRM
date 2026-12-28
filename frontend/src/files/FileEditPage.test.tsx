// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { AuthBoundary } from '../auth/AuthBoundary';
import { ToastRegion } from '../feedback/Toast';
import { ApiError } from '../auth/api';
import { AuthStore } from '../auth/store';
import { deferred, fakeApi, testUser } from '../auth/testHelpers';
import { fileRoutes } from './FilesPage';
import { response, wireDetail, wirePage } from './testHelpers';

const file = wireDetail();
const path = '/files/' + file.id;
const edit = path + '/edit';
const endpoint = '/api/v1/property-files/' + file.id + '/';
const other = '00000000-0000-4000-8000-000000000200';
const city = '00000000-0000-4000-8000-000000000201';
const region = '00000000-0000-4000-8000-000000000202';
const detail = vi.fn<() => Promise<Response>>();
const patch = vi.fn<(payload: Record<string, unknown>) => Promise<Response>>();
let host: HTMLDivElement;
let root: Root;
let router: ReturnType<typeof createMemoryRouter>;
let api: ReturnType<typeof fakeApi>;
let store: AuthStore;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('BroadcastChannel', undefined);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  api = fakeApi();
  store = new AuthStore(api);
  detail.mockReset().mockResolvedValue(response(file));
  patch.mockReset().mockResolvedValue(response({}, 400));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'PATCH') return patch(JSON.parse(String(init.body)));
    if (url === endpoint) return detail();
    if (url === '/api/v1/property-files/' + other + '/') return response(wireDetail({ id: other, owner_name: 'دوم' }));
    if (url.startsWith('/api/v1/cities/')) return response(wirePage([file.city, city].map(id => ({ id, name: id, is_active: true }))));
    if (url.startsWith('/api/v1/regions/')) {
      const changed = url.includes('city=' + city);
      return response(wirePage([{ id: changed ? region : file.region, city: changed ? city : file.city, is_active: true, name: 'منطقه' }]));
    }
    if (url === '/api/v1/property-files/eligible-consultants/?page=1')
      return response(wirePage([{ id: other, name: 'مشاور جدید' }]));
    if (url.startsWith('/api/v1/property-files/?page=')) return response(wirePage([file], { count: 51, next: '/next' }));
    throw new Error('Unexpected request');
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  router.dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(start = edit) {
  router = createMemoryRouter([{ path: '*', element: <AuthProvider store={store}>
    <AuthBoundary><ToastRegion/><Routes>{fileRoutes}</Routes></AuthBoundary>
  </AuthProvider> }], { initialEntries: [start] });
  await act(async () => root.render(<RouterProvider router={router}/>));
}
const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
async function click(selector: string) {
  await act(async () => host.querySelector<HTMLElement>(selector)!.click());
}
async function change(name: string, value: string) {
  const element = field(name);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
const save = () => click('.create-actions button[type=submit]');

it('continues a direct edit URL through login and does not request CSRF for an unchanged edit', async () => {
  vi.mocked(api.me).mockRejectedValueOnce(new ApiError(401));
  detail.mockResolvedValue(response(wireDetail({ parking_count: 7, storage: true, storage_count: 'over_3',
    building_age: -1, total_floors: 51, area: '12.00' })));
  await render();
  expect(router.state.location.pathname).toBe('/login');
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => store.login({ username: 'test', password: 'test' }));
  expect(router.state.location.pathname).toBe(edit);
  expect(field('building_age').value).toBe('-1');
  expect(field('parking_count').value).toBe('7');
  expect(field('storage_count').value).toBe('over_3');
  expect(field('assigned_to')).toBeNull();
  expect(field('source')).toBeNull();
  expect(host.querySelector('.source')?.textContent).toContain('دستی');
  expect(field('owner_name').value).toBe(file.owner_name);
  expect(field('total_floors').value).toBe('۵۱');
  expect(host.querySelector<HTMLButtonElement>('.create-actions button')?.disabled).toBe(true);
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  expect(api.csrf).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
  expect(host.querySelector('.toast')).toBeNull();
  await change('description', 'جدید');
  await save();
  expect(patch).toHaveBeenCalledWith({ description: 'جدید' });
});

it.each(['invalid', 'secretary'])('blocks %s edits before fetching private data', async mode => {
  if (mode === 'secretary') vi.mocked(api.me).mockResolvedValue({ ...testUser, role: mode });
  await render(mode === 'invalid' ? '/files/bad/edit' : edit);
  expect(fetch).not.toHaveBeenCalled();
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
});

it('prevents a consultant from editing another assignment even if a stale detail was returned', async () => {
  detail.mockResolvedValue(response(wireDetail({ assigned_to: { ...file.assigned_to, id: other } })));
  await render(path);
  expect(host.querySelector('.detail-edit')).toBeNull();
  expect(host.textContent).not.toContain(file.owner_name);
  await act(async () => { await router.navigate(edit); });
  expect(router.state.location.pathname).toBe('/files');
  expect(host.textContent).not.toContain(file.owner_name);
  expect(field('assigned_to')).toBeNull();
});

it('saves one exact PATCH and refetches detail before returning to filtered page two', async () => {
  await render('/files');
  const filter = host.querySelector<HTMLSelectElement>('#files-transaction')!;
  await act(async () => {
    filter.value = 'sale';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('.files-pagination button:last-child');
  await click('.files-cards a');
  await click('.detail-edit');
  expect(router.state.location.pathname).toBe(edit);
  const amount = field('total_price');
  await act(async () => amount.focus());
  expect(amount.value).toBe('۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹');
  await change('total_price', '۹'.repeat(18) + '٫۹۸');
  await change('parking_count', 'over_3');
  await change('valuable_reasons', 'دوم');
  await save();
  expect(patch).not.toHaveBeenCalled();
  await click('[aria-label="افزودن دلیل"]');
  const payload = { total_price: '999999999999999999.98', parking_count: 'over_3', valuable_reasons: ['نور مناسب', 'دوم'] };
  const pending = deferred<Response>();
  patch.mockReturnValueOnce(pending.promise);
  await act(async () => {
    for (let i = 0; i < 2; i++) host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(patch).toHaveBeenCalledTimes(1);
  expect(patch).toHaveBeenCalledWith(payload);
  expect(fetch).toHaveBeenCalledWith(endpoint, expect.objectContaining({ method: 'PATCH', credentials: 'same-origin',
    mode: 'same-origin', redirect: 'error', headers: expect.objectContaining({ 'X-CSRFToken': 'test-csrf' }) }));
  detail.mockResolvedValueOnce(response(wireDetail({ ...payload, owner_name: 'تازه' })));
  await act(async () => pending.resolve(response(wireDetail(payload))));
  expect(router.state.location.pathname).toBe(path);
  expect(host.textContent).toContain('تازه');
  expect(host.querySelectorAll('.toast-success')).toHaveLength(1);
  expect(host.querySelector('.toast-success')?.textContent).toContain('تغییرات فایل ذخیره شد');
  expect(detail).toHaveBeenCalledTimes(3);
  await click('.detail-back');
  expect(host.textContent).toContain('صفحه ۲');
  expect(vi.mocked(fetch).mock.lastCall?.[0]).toBe('/api/v1/property-files/?page=2&transaction_type=sale');
});

it.each(['agency_manager', 'range_manager'])('uses scoped choices for %s and handles disappearing access after save', async role => {
  vi.mocked(api.me).mockResolvedValue({ ...testUser, role, workspace_mode: 'team' });
  await render();
  expect(field('assigned_to').value).toBe(testUser.id);
  expect(fetch).toHaveBeenCalledWith('/api/v1/property-files/eligible-consultants/?page=1', expect.anything());
  await change('city', city);
  expect(field('region').value).toBe('');
  await save();
  expect(patch).not.toHaveBeenCalled();
  await change('region', region);
  await change('assigned_to', other);
  patch.mockResolvedValueOnce(response(wireDetail({ city, region, assigned_to: { ...file.assigned_to, id: other } })));
  detail.mockResolvedValueOnce(response({}, 404));
  await save();
  expect(patch).toHaveBeenCalledWith({ city, region, assigned_to: other });
  expect(router.state.location.pathname).toBe('/files');
  expect(host.textContent).toContain('دیگر در دسترس نیست');
  expect(host.querySelectorAll('.toast-success')).toHaveLength(1);
  expect(host.querySelector('.toast-success')?.textContent).not.toContain(file.code);
  expect(host.textContent).not.toContain(file.owner_name);
});

it('distinguishes confirmed saves from a subsequent detail read failure', async () => {
  await render();
  await change('description', 'جدید');
  patch.mockResolvedValueOnce(response(wireDetail({ description: 'جدید' })));
  detail.mockResolvedValueOnce(response({}, 503));
  await save();
  expect(host.querySelector('.toast-success')?.textContent).toContain('تغییرات فایل ذخیره شد');
  expect(host.querySelector('[role=alert]')?.textContent).toContain('دریافت جزئیات');
  await click('.files-message button');
  expect(host.querySelectorAll('.toast-success')).toHaveLength(1);
  expect(patch).toHaveBeenCalledTimes(1);
});

it('keeps rent unchanged when focusing, confirming and blurring whole amounts', async () => {
  detail.mockResolvedValueOnce(response(wireDetail({ transaction_type: 'rent', total_price: null,
    price_per_square_meter: null, deposit_amount: '90000000.00', monthly_rent: '0.00' })));
  await render();
  const deposit = field('deposit_amount');
  await act(async () => deposit.focus());
  expect(deposit.value).toBe('۹۰٬۰۰۰٬۰۰۰');
  await click('.money-confirm');
  expect(deposit.value).toBe('۹۰ میلیون تومان');
  const rent = field('monthly_rent');
  await act(async () => rent.focus());
  expect(rent.value).toBe('۰');
  await act(async () => rent.blur());
  expect(rent.value).toBe('۰ تومان');
  expect(host.querySelector<HTMLButtonElement>('.create-actions button')?.disabled).toBe(true);
  await save();
  expect(api.csrf).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
  await change('description', 'جدید');
  await save();
  expect(patch).toHaveBeenCalledWith({ description: 'جدید' });
});

it('defers empty edit warnings but validates entered amounts and restores exact money on focus', async () => {
  detail.mockResolvedValueOnce(response(wireDetail({ total_price: '5000000000.00' })));
  await render();
  const price = field('total_price');
  expect(price.value).toBe('۵ میلیارد تومان');
  await act(async () => price.focus());
  expect(price.value).toBe('۵٬۰۰۰٬۰۰۰٬۰۰۰');
  await change('total_price', '');
  await act(async () => price.blur());
  expect(price.getAttribute('aria-invalid')).toBe('false');
  await change('area', '۱');
  await act(async () => field('area').focus());
  await act(async () => field('area').blur());
  expect(field('area').getAttribute('aria-invalid')).toBe('true');
  await change('area', '۹۰');
  await save();
  expect(document.activeElement).toBe(price);
  expect(price.getAttribute('aria-invalid')).toBe('true');
  await change('total_price', '۰');
  expect(price.getAttribute('aria-invalid')).toBe('false');
  expect(document.activeElement).toBe(price);
  expect(patch).not.toHaveBeenCalled();
  expect(host.querySelector('.toast')).toBeNull();
});

it('keeps entered rent after a field error and lets the user correct it in place', async () => {
  patch.mockResolvedValueOnce(response({ monthly_rent: ['invalid'] }, 400));
  await render();
  await click('input[value=rent]');
  await change('deposit_amount', '۰');
  await change('monthly_rent', '۲۵٫۵');
  await save();
  expect(patch).toHaveBeenCalledWith({ transaction_type: 'rent', deposit_amount: '0', monthly_rent: '25.5', total_price: null });
  const rent = field('monthly_rent');
  expect(document.activeElement).toBe(rent);
  expect(rent.value).toBe('۲۵٫۵');
  await change('monthly_rent', '۲۵٫۵۱');
  expect(field('monthly_rent')).toBe(rent);
  expect(document.activeElement).toBe(rent);
  expect(rent.getAttribute('aria-invalid')).toBe('false');
});

it.each(['network', 'server', 'malformed', 'identity', 'unchanged', 'code'])('locks an uncertain %s outcome without replay', async mode => {
  if (mode === 'network') patch.mockRejectedValueOnce(new Error('offline'));
  else if (mode === 'server') patch.mockResolvedValueOnce(response({}, 500));
  else if (mode === 'malformed') patch.mockResolvedValueOnce(response({ id: file.id }));
  else patch.mockResolvedValueOnce(response(wireDetail({
    id: mode === 'identity' ? other : file.id, code: mode === 'code' ? 'PF-OTHER' : file.code,
    description: mode === 'unchanged' ? file.description : 'جدید',
  })));
  await render();
  await change('description', 'جدید');
  await save();
  await act(async () => store.check('foreground'));
  expect(host.textContent).toContain('دوباره ارسال نکنید');
  expect(host.querySelector('.toast')).toBeNull();
  expect(host.querySelector('form')).toBeNull();
  expect(patch).toHaveBeenCalledTimes(1);
  expect(router.state.location.pathname).toBe(edit);
});

it.each([403, 404])('discards the edit and returns safely to Files on PATCH %i', async status => {
  await render();
  await change('owner_name', 'محرمانه');
  patch.mockResolvedValueOnce(response({}, status));
  await save();
  expect(router.state.location.pathname).toBe('/files');
  expect(host.querySelector('.create-file')).toBeNull();
  expect(host.textContent).toContain('دیگر در دسترس نیست');
  expect(host.querySelector('.toast')).toBeNull();
  expect(patch).toHaveBeenCalledTimes(1);
});

it('uses the bounded session check after 401 and never retries the PATCH', async () => {
  await render();
  await change('description', 'جدید');
  vi.mocked(api.me).mockRejectedValueOnce(new ApiError(401));
  patch.mockResolvedValueOnce(response({}, 401));
  await save();
  expect(router.state.location.pathname).toBe('/login');
  expect(field('description')).toBeNull();
  expect(api.me).toHaveBeenCalledTimes(2);
  expect(patch).toHaveBeenCalledTimes(1);
});

it('withholds the draft until fresh file authorization and discards it on revocation', async () => {
  await render();
  await change('owner_name', 'پیش‌نویس');
  await change('valuable_reasons', 'ناتمام');
  const pending = deferred<Response>();
  detail.mockReturnValueOnce(pending.promise);
  await act(async () => store.check('foreground'));
  expect(field('owner_name')).toBeNull();
  await act(async () => pending.resolve(response(file)));
  expect(field('owner_name').value).toBe('پیش‌نویس');
  expect(field('valuable_reasons').value).toBe('ناتمام');
  detail.mockResolvedValueOnce(response({}, 404));
  await act(async () => store.check('foreground'));
  expect(router.state.location.pathname).toBe('/files');
  expect(field('owner_name')).toBeNull();
  expect(patch).not.toHaveBeenCalled();
});

it.each(['logout', 'cross-tab', 'identity', 'workspace', 'role'])('ignores a late PATCH after %s changes', async mode => {
  const pending = deferred<Response>();
  patch.mockReturnValueOnce(pending.promise);
  await render();
  await change('owner_name', 'پیش‌نویس');
  await save();
  const signal = vi.mocked(fetch).mock.lastCall?.[1]?.signal;
  await act(async () => {
    if (mode === 'logout') await store.logout();
    else if (mode === 'cross-tab') store.receive('signed-out');
    else {
      vi.mocked(api.me).mockResolvedValueOnce({ ...testUser, ...(mode === 'workspace' ? { workspace_id: 'changed' } :
        mode === 'role' ? { role: 'agency_manager' } : { id: other }) });
      detail.mockResolvedValueOnce(response({}, 404));
      await store.check('foreground');
    }
  });
  expect(signal?.aborted).toBe(true);
  await act(async () => pending.resolve(response(wireDetail({ owner_name: 'پیش‌نویس' }))));
  expect(router.state.location.pathname).toBe(mode === 'logout' || mode === 'cross-tab' ? '/login' : '/files');
  expect(host.querySelector('.create-file')).toBeNull();
  expect(host.textContent).not.toContain('پیش‌نویس');
});

it('rejects stale detail after switching edit UUIDs', async () => {
  const pending = deferred<Response>();
  detail.mockReturnValueOnce(pending.promise);
  await render();
  expect(field('owner_name')).toBeNull();
  await act(async () => { await router.navigate('/files/' + other + '/edit'); });
  expect(field('owner_name').value).toBe('دوم');
  await act(async () => pending.resolve(response(file)));
  expect(field('owner_name').value).toBe('دوم');
});

it('does not send an edit if the Workspace changes while obtaining CSRF', async () => {
  const pending = deferred<string>();
  vi.mocked(api.csrf).mockReturnValueOnce(pending.promise);
  await render();
  await change('description', 'جدید');
  await save();
  vi.mocked(api.me).mockResolvedValueOnce({ ...testUser, workspace_id: 'changed' });
  detail.mockResolvedValueOnce(response({}, 404));
  await act(async () => store.check('foreground'));
  await act(async () => pending.resolve('old-token'));
  expect(router.state.location.pathname).toBe('/files');
  expect(patch).not.toHaveBeenCalled();
});

it('keeps the original draft across a failed authorization read and an explicit retry', async () => {
  await render();
  await change('description', 'ویرایش محلی');
  detail.mockResolvedValueOnce(response({}, 503));
  await act(async () => store.check('foreground'));
  expect(field('description')).toBeNull();
  await click('.files-message button');
  expect(field('description').value).toBe('ویرایش محلی');
  expect(patch).not.toHaveBeenCalled();
});

it('protects unsaved changes on Back and allows explicit cancellation without writing', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  await render(path);
  await click('.detail-edit');
  await change('description', 'جدید');
  await act(async () => { await router.navigate(-1); });
  expect(router.state.location.pathname).toBe(edit);
  expect(field('description').value).toBe('جدید');
  await click('.create-actions a');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(router.state.location.pathname).toBe(path);
  expect(patch).not.toHaveBeenCalled();
  expect(api.csrf).not.toHaveBeenCalled();
});
