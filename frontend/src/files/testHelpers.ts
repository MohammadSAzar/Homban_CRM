// Test-only wire fixtures. Never imported by production modules.
export function wireFile(overrides: Record<string, unknown> = {}) {
  return { id: '00000000-0000-4000-8000-000000000001', code: 'PF-TEST',
    assigned_to: { id: 'test-user', username: 'test-advisor', first_name: 'مشاور', last_name: 'آزمایشی' },
    transaction_type: 'sale', status: 'active', city_name: 'شهر آزمایشی', region_name: 'منطقه آزمایشی',
    area: '90.25', bedrooms: 0, is_valuable: false, total_price: '999999999999999999.99',
    deposit_amount: null, monthly_rent: null, ...overrides };
}
export function wirePage(results: unknown[] = [wireFile()], overrides: Record<string, unknown> = {}) {
  return { count: results.length, next: null, previous: null, results, ...overrides };
}
export function response(body: unknown, status = 200) { return { ok: status >= 200 && status < 300, status, json: async () => body } as Response; }
