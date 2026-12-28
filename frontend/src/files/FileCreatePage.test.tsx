// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { AuthBoundary } from '../auth/AuthBoundary';
import { ToastRegion } from '../feedback/Toast';
import { AuthStore } from '../auth/store';
import { deferred, fakeApi, testUser } from '../auth/testHelpers';
import { FilesPage } from './FilesPage';
import { response, wireDetail, wireFile, wirePage } from './testHelpers';

const city = '00000000-0000-4000-8000-000000000010';
const region = '00000000-0000-4000-8000-000000000020';
const second = '00000000-0000-4000-8000-000000000030';
const created = wireDetail({ city, region, area: '90.25', total_price: '0.00', price_per_square_meter: '0.00' });
let host: HTMLDivElement;
let root: Root;
let router: ReturnType<typeof createMemoryRouter>;
let api: ReturnType<typeof fakeApi>;
let store: AuthStore;
type PostFile = (payload: Record<string, unknown>) => Promise<Response>;
let post: ReturnType<typeof vi.fn<PostFile>>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('BroadcastChannel', undefined);
  api = fakeApi();
  store = new AuthStore(api);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  post = vi.fn<PostFile>().mockResolvedValue(response(created, 201));
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') return post(JSON.parse(String(init.body)));
    if (url === '/api/v1/property-files/eligible-consultants/?page=1')
      return response(wirePage([{ id: second, name: 'مشاور جدید' }]));
    if (url.includes('/cities/')) return response(wirePage([city, second].map(id => ({ id, name: id, is_active: true }))));
    if (url.includes('/regions/')) return response(wirePage(url.includes(city) ? [{ id: region, city, name: 'منطقه', is_active: true }] : []));
    if (url.includes(wireFile().id)) return response(created);
    return response(wirePage([wireFile()], { count: 51, next: '/next' }));
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  router.dispose();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(path = '/files/new') {
  router = createMemoryRouter([{
    element: <AuthProvider store={store}><AuthBoundary><ToastRegion/><Outlet/></AuthBoundary></AuthProvider>,
    children: [{ path: '/files/:fileId?', element: <FilesPage/> }, { path: '/login', element: null }],
  }], { initialEntries: [path] });
  await act(async () => root.render(<RouterProvider router={router}/>));
}
const input = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
async function click(selector: string) {
  await act(async () => host.querySelector<HTMLElement>(selector)!.click());
}
async function set(name: string, value: string) {
  const element = input(name);
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
async function fill() {
  await click('[value="sale"][type="radio"]');
  await set('city', city);
  await set('region', region);
  await set('area', '۹۰٫۲۵');
  await set('bedrooms', '0');
  await set('total_price', '۰');
}
const submit = () => click('button[type="submit"]');

async function typeDigit(element: HTMLInputElement, digit: string) {
  await act(async () => {
    const start = element.selectionStart ?? 0;
    const end = element.selectionEnd ?? start;
    const text = element.value.slice(0, start) + digit + element.value.slice(end);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, text);
    element.setSelectionRange(start + digit.length, start + digit.length);
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: digit }));
  });
}

async function paste(element: HTMLInputElement, text: string) {
  await act(async () => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    element.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
}

it('focuses once on failed submit and keeps the same input and caret as errors resolve', async () => {
  await render();
  await submit();
  expect(document.activeElement).toBe(input('transaction_type'));
  const area = input('area');
  await act(async () => area.focus());
  for (const [index, digit] of ['1', '٢', '۳', '.', '4', '۵'].entries()) {
    await typeDigit(area, digit);
    expect(input('area')).toBe(area);
    expect(document.activeElement).toBe(area);
    expect(area.selectionStart).toBe(index + 1);
    expect(host.querySelector('#error-bedrooms')).not.toBeNull();
  }
  expect(area.value).toBe('۱۲۳٫۴۵');
  expect(host.querySelector('#error-area')).toBeNull();
  expect(area.inputMode).toBe('decimal');
  area.setSelectionRange(1, 2);
  await typeDigit(area, '8');
  expect(area.value).toBe('۱۸۳٫۴۵');
  expect(area.selectionStart).toBe(2);
  expect(document.activeElement).toBe(area);
});

it('rejects invalid edits and paste without replacing selected text', async () => {
  await render();
  const rooms = input('total_floors');
  expect(rooms.inputMode).toBe('numeric');
  await act(async () => rooms.focus());
  await typeDigit(rooms, '0');
  await typeDigit(rooms, '.');
  await typeDigit(rooms, 'a');
  expect(rooms.value).toBe('۰');
  rooms.select();
  await paste(rooms, '12x3');
  expect(rooms.value).toBe('۰');
  expect(rooms.selectionStart).toBe(0);
  expect(rooms.selectionEnd).toBe(1);
  await paste(rooms, '١۲3');
  expect(rooms.value).toBe('۱۲۳');
  await set('owner_phone', '+98 (۲۱) ٣۴-5');
  expect(input('owner_phone').value).toBe('+۹۸ (۲۱) ۳۴-۵');
});

it('waits for submission before warning on empty required fields', async () => {
  await render();
  for (const name of ['area', 'bedrooms', 'city']) {
    const element = input(name);
    await act(async () => element.focus());
    await act(async () => element.blur());
    expect(element.getAttribute('aria-invalid')).toBe('false');
    expect(host.querySelector('#error-' + name)).toBeNull();
  }
  await submit();
  expect(document.activeElement).toBe(input('transaction_type'));
  expect(input('area').getAttribute('aria-invalid')).toBe('true');
  await set('area', '۹۰');
  expect(input('area').getAttribute('aria-invalid')).toBe('false');
  expect(input('city').getAttribute('aria-invalid')).toBe('true');
  expect(host.querySelector('.toast')).toBeNull();
});

it('validates on blur and preserves unrelated server errors while correcting a field', async () => {
  await render();
  const area = input('area');
  await act(async () => area.focus());
  await typeDigit(area, '0');
  expect(area.getAttribute('aria-invalid')).toBe('false');
  await act(async () => area.blur());
  expect(area.getAttribute('aria-invalid')).toBe('true');
  await fill();
  post.mockResolvedValueOnce(response({ area: ['مساحت را بررسی کنید.'], bedrooms: ['تعداد خواب را بررسی کنید.'],
    non_field_errors: ['اطلاعات را بررسی کنید.'] }, 400));
  await submit();
  expect(document.activeElement).toBe(area);
  area.select();
  await typeDigit(area, '8');
  await typeDigit(area, '5');
  expect(area.value).toBe('۸۵');
  expect(document.activeElement).toBe(area);
  expect(area.getAttribute('aria-invalid')).toBe('false');
  expect(host.textContent).toContain('تعداد خواب را بررسی کنید.');
  expect(host.textContent).toContain('اطلاعات را بررسی کنید.');
});

it('preserves intermediate decimal text, grouped caret and exact pasted money', async () => {
  await render();
  await fill();
  const price = input('total_price');
  await act(async () => price.focus());
  price.select();
  await paste(price, '12,345');
  expect(price.value).toBe('۱۲٬۳۴۵');
  price.setSelectionRange(1, 1);
  await typeDigit(price, '6');
  expect(price.value).toBe('۱۶۲٬۳۴۵');
  expect(price.selectionStart).toBe(2);
  price.select();
  await paste(price, '1,23');
  expect(price.value).toBe('۱۶۲٬۳۴۵');
  await paste(price, '999999999999999999.99');
  expect(price.value).toBe('۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٬۹۹۹٫۹۹');
  await set('total_price', '0.');
  expect(price.value).toBe('۰٫');
  await typeDigit(price, '0');
  await typeDigit(price, '1');
  expect(price.value).toBe('۰٫۰۱');
  expect(host.querySelector('.money-current')?.textContent).toBe('۰٫۰۱ تومان');
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('0.01');
});

it('suggests exact sale billions without multiplying until the user chooses', async () => {
  await render();
  await fill();
  expect(host.querySelector('.money-options')).toBeNull();
  await act(async () => input('total_price').focus());
  await set('total_price', '4.50');
  const first = host.querySelector<HTMLButtonElement>('.money-options button')!;
  expect(first.textContent).toBe('۴ میلیارد و ۵۰۰ میلیون تومان');
  expect(input('total_price').value).toBe('۴٫۵۰');
  await act(async () => first.click());
  expect(input('total_price').value).toBe('۴ میلیارد و ۵۰۰ میلیون تومان');
  expect(document.activeElement).not.toBe(input('total_price'));
  expect(post).not.toHaveBeenCalled();
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('4500000000');
});

it('keeps a typed zero fraction intact and hides it on refocus without changing the POST', async () => {
  await render();
  await fill();
  const price = input('total_price');
  await act(async () => price.focus());
  price.select();
  await paste(price, '15600000000.00');
  expect(price.value).toBe('۱۵٬۶۰۰٬۰۰۰٬۰۰۰٫۰۰');
  await act(async () => price.blur());
  await act(async () => price.focus());
  expect(price.value).toBe('۱۵٬۶۰۰٬۰۰۰٬۰۰۰');
  expect(host.querySelector('.money-current')?.textContent).toBe('۱۵ میلیارد و ۶۰۰ میلیون تومان');
  await click('.money-confirm');
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('15600000000.00');
});

it('confirms the current amount without submitting or replacing its exact decimal value', async () => {
  await render();
  await fill();
  const price = input('total_price');
  await act(async () => price.focus());
  const box = price.closest('.money-input')!;
  expect(box.querySelector('.money-confirm')?.textContent).toContain('۰ تومان');
  await set('total_price', '25.');
  expect(box.querySelector('.money-confirm')).toBeNull();
  await set('total_price', '25000000.50');
  const primary = box.querySelector('button')!;
  expect(primary.textContent).toContain('تأیید مبلغ فعلی');
  expect(primary.textContent).toContain('۲۵ میلیون و ۰٫۵ تومان');
  await act(async () => primary.click());
  expect(post).not.toHaveBeenCalled();
  expect(price.value).toBe('۲۵ میلیون و ۰٫۵ تومان');
  expect(box.querySelector('button')).toBeNull();
  await act(async () => price.focus());
  expect(price.value).toBe('۲۵٬۰۰۰٬۰۰۰٫۵۰');
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('25000000.50');
});

it('offers separate exact deposit and monthly rent choices', async () => {
  await render();
  await fill();
  await click('[value="rent"][type="radio"]');
  await act(async () => input('deposit_amount').focus());
  await set('deposit_amount', '3');
  const suggestions = (name: string) => Array.from(input(name).closest('.money-input')!.querySelectorAll<HTMLButtonElement>('.money-options button'));
  expect(suggestions('deposit_amount').map(button => button.textContent)).toEqual([
    '۳ میلیون تومان', '۳۰۰ میلیون تومان', '۳ میلیارد تومان',
  ]);
  await act(async () => suggestions('deposit_amount')[1].click());
  await act(async () => input('monthly_rent').focus());
  await set('monthly_rent', '2');
  expect(suggestions('monthly_rent').map(button => button.textContent).slice(0, 2)).toEqual(['۲ میلیون تومان', '۲۰ میلیون تومان']);
  await act(async () => suggestions('monthly_rent')[1].click());
  await submit();
  expect(post.mock.calls[0][0]).toMatchObject({ deposit_amount: '300000000', monthly_rent: '20000000' });
});

it.each(['agency_manager', 'range_manager'])('lets %s select a consultant without loading any file summaries', async role => {
  vi.mocked(api.me).mockResolvedValue({ ...testUser, role, workspace_mode: 'team' });
  post.mockResolvedValueOnce(response({ ...created, assigned_to: { ...created.assigned_to, id: second } }, 201));
  await render();
  await fill();
  expect(input('assigned_to').textContent).toContain('مشاور جدید');
  await submit();
  expect(post).not.toHaveBeenCalled();
  await set('assigned_to', second);
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/cities/?page=1&is_active=true',
    '/api/v1/property-files/eligible-consultants/?page=1',
    '/api/v1/regions/?page=1&city=' + city + '&is_active=true',
  ]);
  await submit();
  expect(post).toHaveBeenCalledWith(expect.objectContaining({ assigned_to: second }));
  expect(router.state.location.pathname).toBe('/files/' + created.id);
});

it('gates unsupported roles and never requests choices for them', async () => {
  vi.mocked(api.me).mockResolvedValue({ ...testUser, role: 'secretary' });
  await render();
  expect(host.querySelector('form')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
it('validates required input and clears a previous region when the city changes', async () => {
  await render();
  await submit();
  expect(input('area').getAttribute('aria-invalid')).toBe('true');
  await fill();
  await click('[value="rent"][type="radio"]');
  expect(input('total_price')).toBeNull();
  await submit();
  expect(input('deposit_amount').getAttribute('aria-invalid')).toBe('true');
  expect(input('monthly_rent').required).toBe(true);
  await set('city', second);
  expect(input('region').value).toBe('');
  expect(post).not.toHaveBeenCalled();
});
it('preserves the form on validation errors and sends one request during a double submit', async () => {
  const pending = deferred<Response>();
  post.mockReturnValueOnce(pending.promise);
  await render();
  await fill();
  await act(async () => {
    for (let i = 0; i < 2; i++) host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][0]).toMatchObject({ area: '90.25', bedrooms: 0, total_price: '0', city, region });
  expect(post.mock.calls[0][0]).not.toHaveProperty('assigned_to');
  await act(async () => pending.resolve(response({ area: ['مساحت را بررسی کنید.'] }, 400)));
  expect(host.querySelector('.toast')).toBeNull();
  expect(host.textContent).toContain('مساحت را بررسی کنید.');
  expect(input('area').value).toBe('۹۰٫۲۵');
  await submit();
  expect(router.state.location.pathname).toBe('/files/' + wireFile().id);
  expect(host.querySelector('.file-detail')).not.toBeNull();
  expect(host.querySelectorAll('.toast-success')).toHaveLength(1);
  expect(host.querySelector('.toast-success')?.textContent).toContain('فایل با موفقیت ثبت شد');
  await click('.detail-back');
  expect(host.querySelectorAll('.toast-success')).toHaveLength(1);
  await click('[aria-label="بستن پیام"]');
  expect(host.querySelector('.toast')).toBeNull();
});
it('does not announce success for an incomplete creation response', async () => {
  post.mockResolvedValueOnce(response({ id: created.id }, 201));
  await render();
  await fill();
  await submit();
  expect(host.querySelector('.toast')).toBeNull();
  expect(host.textContent).toContain('دوباره ارسال نکنید');
  expect(post).toHaveBeenCalledTimes(1);
});
it('locks ambiguous outcomes and does not replay a failed request', async () => {
  post.mockRejectedValueOnce(new Error('offline'));
  await render();
  await fill();
  await submit();
  expect(host.textContent).toContain('دوباره ارسال نکنید');
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('.toast')).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});
it('submits only rental amounts and keeps the selected region through a recoverable error', async () => {
  post.mockResolvedValueOnce(response({ monthly_rent: ['اجاره را بررسی کنید.'] }, 400));
  await render();
  await fill();
  await click('[value="rent"][type="radio"]');
  await set('deposit_amount', '۰');
  await set('monthly_rent', '۲۵٬۰۰۰٬۰۰۰٫۵۰');
  await submit();
  expect(post.mock.calls[0][0]).toMatchObject({ transaction_type: 'rent', deposit_amount: '0', monthly_rent: '25000000.50' });
  expect(post.mock.calls[0][0]).not.toHaveProperty('total_price');
  expect(input('region').value).toBe(region);
  expect(input('monthly_rent').getAttribute('aria-invalid')).toBe('true');
});
it('does not send an old draft after the Workspace changes during CSRF acquisition', async () => {
  const pending = deferred<string>();
  vi.mocked(api.csrf).mockReturnValueOnce(pending.promise);
  await render();
  await fill();
  await submit();
  vi.mocked(api.me).mockResolvedValueOnce({ ...testUser, workspace_id: 'changed' });
  await act(async () => store.check('foreground'));
  await act(async () => pending.resolve('old-token'));
  expect(post).not.toHaveBeenCalled();
  expect(input('area').value).toBe('');
});
it('removes protected fields when creation is forbidden', async () => {
  post.mockResolvedValueOnce(response({}, 403));
  await render();
  await fill();
  await submit();
  expect(host.querySelector('form')).toBeNull();
  expect(host.querySelector('[role=alert]')).not.toBeNull();
});
it.each(['workspace', 'identity', 'logout', 'cross-tab'])('keeps same-scope input only until %s changes', async mode => {
  await render();
  await fill();
  await set('owner_name', 'آزمایشی');
  const pending = deferred<typeof testUser>();
  vi.mocked(api.me).mockReturnValueOnce(pending.promise);
  await act(async () => { void store.check('foreground'); });
  expect(input('owner_name')).toBeNull();
  await act(async () => pending.resolve({ ...testUser }));
  expect(input('owner_name').value).toBe('آزمایشی');
  expect(input('region').value).toBe(region);
  await act(async () => {
    if (mode === 'logout') await store.logout();
    else if (mode === 'cross-tab') store.receive('signed-out');
    else {
      vi.mocked(api.me).mockResolvedValueOnce({ ...testUser, ...(mode === 'workspace' ? { workspace_id: 'changed' } : { id: 'changed' }) });
      await store.check('foreground');
    }
  });
  if (mode === 'logout' || mode === 'cross-tab') {
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.errors).toBeNull();
    expect(host.querySelector('#login-title')).not.toBeNull();
    expect(input('password')).not.toBeNull();
    expect(host.querySelector('.create-file')).toBeNull();
    await act(async () => store.login({ username: 'test', password: 'test' }));
    expect(router.state.location.pathname).toBe('/files/new');
  }
  expect(input('owner_name').value).toBe('');
  expect(input('area').value).toBe('');
});
it('protects dirty navigation and returns to filtered page two', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  await render('/files');
  await setById('files-transaction', 'sale');
  await click('.files-pagination button:last-child');
  await click('.create-link');
  await set('area', '90');
  await click('.create-actions a');
  expect(router.state.location.pathname).toBe('/files/new');
  await click('.create-actions a');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain('صفحه ۲');
  expect(host.querySelector<HTMLSelectElement>('#files-transaction')?.value).toBe('sale');
});

async function setById(id: string, value: string) {
  await act(async () => {
    const select = host.querySelector<HTMLSelectElement>('#' + id)!;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it('offers every fixed value and requires exact values above each threshold', async () => {
  await render();
  await fill();
  const cases = [['bedrooms', 0, 5], ['building_age', -1, 30], ['unit_floor', -2, 30], ['units_per_floor', 1, 20]] as const;
  for (const [name, min, max] of cases) {
    const choices = Array.from(input(name).querySelectorAll('option'));
    expect(choices.map(option => option.value)).toEqual(['',
      ...Array.from({ length: max - min + 1 }, (_, index) => String(min + index)), 'more']);
    expect(input(name).textContent).not.toMatch(/[0-9]/);
    await set(name, 'more');
    await submit();
    expect(post).not.toHaveBeenCalled();
    const exact = host.querySelector<HTMLInputElement>('#exact-' + name)!;
    await act(async () => exact.focus());
    await paste(exact, String(max));
    expect(exact.getAttribute('aria-invalid')).toBe('true');
    exact.select();
    await paste(exact, String(max + 4));
    expect(exact.getAttribute('aria-invalid')).toBe('false');
  }
  await set('total_floors', '40');
  await submit();
  expect(post.mock.calls[0][0]).toMatchObject({ bedrooms: 9, building_age: 34, unit_floor: 34,
    units_per_floor: 24, total_floors: 40 });
});

it('keeps unknown counts blank and clears hidden quantities', async () => {
  await render();
  await fill();
  await set('parking', 'true');
  expect(input('parking_count').value).toBe('');
  await click('[aria-label="افزایش تعداد پارکینگ"]');
  expect(input('parking_count').value).toBe('1');
  await click('[aria-label="کاهش تعداد پارکینگ"]');
  expect(input('parking_count').value).toBe('');
  const plus = '[aria-label="افزایش تعداد پارکینگ"]';
  for (const value of ['1', '2', '3', 'over_3']) {
    await click(plus);
    expect(input('parking_count').value).toBe(value);
  }
  expect(host.querySelector<HTMLButtonElement>(plus)?.disabled).toBe(true);
  await click('[aria-label="کاهش تعداد پارکینگ"]');
  expect(input('parking_count').value).toBe('3');
  await set('parking', 'false');
  expect(input('parking_count')).toBeNull();
  await set('balcony', 'true');
  await set('balcony_count', 'over_3');
  await submit();
  expect(post.mock.calls[0][0]).toMatchObject({ parking: false, parking_count: null, balcony: true, balcony_count: 'over_3' });
});

it('opens described warnings on focus or activation and dismisses on Escape without moving focus', async () => {
  await render();
  await submit();
  const area = input('area');
  const message = host.querySelector<HTMLElement>('#error-area')!;
  expect(area.getAttribute('aria-describedby')).toBe(message.id);
  expect(message.hidden).toBe(true);
  await act(async () => area.focus());
  expect(message.hidden).toBe(false);
  await act(async () => { area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(message.hidden).toBe(true);
  expect(document.activeElement).toBe(area);
  await click('[aria-controls="error-area"]');
  expect(message.hidden).toBe(false);
});

it('restores exact grouped editing after blur and submits the underlying decimal', async () => {
  await render();
  await fill();
  const amount = input('total_price');
  expect(amount.value).toBe('۰ تومان');
  await act(async () => amount.focus());
  amount.select();
  await paste(amount, '2750000000.05');
  await act(async () => amount.blur());
  expect(amount.value).toBe('۲ میلیارد و ۷۵۰ میلیون و ۰٫۰۵ تومان');
  await act(async () => amount.focus());
  expect(amount.value).toBe('۲٬۷۵۰٬۰۰۰٬۰۰۰٫۰۵');
  amount.setSelectionRange(2, 3);
  await typeDigit(amount, '8');
  expect(amount.selectionStart).toBe(3);
  await act(async () => amount.blur());
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('2850000000.05');
});

it('uses one age field and validates the floor pair from either side', async () => {
  await render();
  await fill();
  expect(input('never_occupied')).toBeNull();
  expect(input('building_age').textContent).toContain('کلید نخورده');
  await set('building_age', '-1');
  expect(host.querySelector('#exact-building_age')).toBeNull();
  await set('unit_floor', '4');
  await set('total_floors', '3');
  expect(input('unit_floor').getAttribute('aria-invalid')).toBe('true');
  await submit();
  expect(post).not.toHaveBeenCalled();
  await set('total_floors', '4');
  expect(input('unit_floor').getAttribute('aria-invalid')).toBe('false');
  await set('unit_floor', '5');
  expect(input('unit_floor').getAttribute('aria-invalid')).toBe('true');
  await set('unit_floor', '-1');
  await submit();
  expect(post.mock.calls[0][0]).toMatchObject({ building_age: -1, unit_floor: -1 });
  expect(post.mock.calls[0][0]).not.toHaveProperty('never_occupied');
});

it('keeps suggestions and the current value through grouped edits without changing the amount', async () => {
  await render();
  await fill();
  const price = input('total_price');
  await act(async () => price.focus());
  price.select();
  for (const digits of ['25', '000', '000']) {
    for (const digit of digits) await typeDigit(price, digit);
    expect(document.activeElement).toBe(price);
    expect(price.selectionStart).toBe(price.value.length);
    expect(host.querySelector('.money-options')?.textContent).toContain('۲۵ میلیارد تومان');
  }
  expect(host.querySelector('.money-current')?.textContent).toBe('۲۵ میلیون تومان');
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('25000000');
});

it('keeps ordered reasons through keyboard add, edit, duplicate rejection and removal', async () => {
  await render();
  await fill();
  const reason = input('valuable_reasons');
  const add = () => click('.tag-entry button');
  await add();
  expect(reason.getAttribute('aria-invalid')).toBe('true');
  await set('valuable_reasons', 'نور');
  await act(async () => { reason.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  expect(post).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(reason);
  for (const value of ['آرامش', 'مترو']) {
    await set('valuable_reasons', value);
    await add();
  }
  await click('[aria-label="ویرایش نور"]');
  await set('valuable_reasons', 'مترو');
  await add();
  expect(host.textContent).toContain('تکراری');
  await submit();
  expect(post).not.toHaveBeenCalled();
  await set('valuable_reasons', 'نما');
  await add();
  await click('[aria-label="حذف آرامش"]');
  await submit();
  expect(post.mock.calls[0][0].valuable_reasons).toEqual(['نما', 'مترو']);
});

it('reserves the unfinished reason warning for submission and preserves text across foreground checks', async () => {
  await render();
  await fill();
  const reason = input('valuable_reasons');
  await act(async () => reason.focus());
  await typeDigit(reason, 'ن');
  await act(async () => reason.blur());
  expect(reason.getAttribute('aria-invalid')).toBe('false');
  await submit();
  expect(post).not.toHaveBeenCalled();
  expect(host.textContent).toContain('دلیل را اضافه کنید.');
  expect(document.activeElement).toBe(reason);
  reason.setSelectionRange(1, 1);
  for (const letter of ['و', 'ر']) {
    await typeDigit(reason, letter);
    expect(input('valuable_reasons')).toBe(reason);
    expect(document.activeElement).toBe(reason);
    expect(reason.selectionStart).toBe(reason.value.length);
    expect(reason.getAttribute('aria-invalid')).toBe('false');
    expect(host.querySelector('#error-valuable_reasons')).toBeNull();
  }
  expect(host.querySelector('[aria-label="لغو ویرایش دلیل"]')).toBeNull();
  await act(async () => { await store.check('foreground'); });
  expect(input('valuable_reasons').value).toBe('نور');
  await click('[aria-label="افزودن دلیل"]');
  await click('[aria-label="ویرایش نور"]');
  await set('valuable_reasons', 'آرامش');
  await submit();
  expect(post).not.toHaveBeenCalled();
  expect(input('valuable_reasons').value).toBe('آرامش');
  await click('[aria-label="لغو ویرایش دلیل"]');
  await submit();
  expect(post.mock.calls[0][0].valuable_reasons).toEqual(['نور']);
});

it('leaves 150 billion unchanged when the user ignores nearby suggestions', async () => {
  await render();
  await fill();
  const price = input('total_price');
  await act(async () => price.focus());
  price.select();
  await paste(price, '۱۵۰٬۰۰۰٬۰۰۰٬۰۰۰');
  expect(host.querySelector('.money-current')?.textContent).toBe('۱۵۰ میلیارد تومان');
  expect(host.querySelector('.money-options')?.textContent).not.toContain('۱۵۰ میلیون تومان');
  await submit();
  expect(post.mock.calls[0][0].total_price).toBe('150000000000');
});
