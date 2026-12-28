// Test-only wire fixtures. Never imported by production modules.
export function wireFile(overrides: Record<string, unknown> = {}) {
  return { id: '00000000-0000-4000-8000-000000000001', code: 'PF-TEST',
    assigned_to: { id: '00000000-0000-4000-8000-000000000003', username: 'test-advisor', first_name: 'مشاور', last_name: 'آزمایشی' },
    transaction_type: 'sale', status: 'active', city_name: 'شهر آزمایشی', region_name: 'منطقه آزمایشی',
    area: '90.25', bedrooms: 0, is_valuable: false, total_price: '999999999999999999.99',
    deposit_amount: null, monthly_rent: null, ...overrides };
}
export function wireDetail(overrides: Record<string, unknown> = {}) {
  return { ...wireFile(), price_per_square_meter: '11080332000000000.00', source: 'manual',
    city: '00000000-0000-4000-8000-000000000010', region: '00000000-0000-4000-8000-000000000020',
    building_age: 0, unit_floor: 0, total_floors: 4, units_per_floor: null,
    parking_count: null, storage_count: null, elevator_count: null, balcony_count: null,
    parking: true, storage: false, elevator: null, balcony: false,
    owner_name: 'مالک آزمایشی', owner_phone: '00000', visit_contact_phone: '00001',
    address: 'نشانی آزمایشی', description: '<em>متن آزمایشی</em>', is_valuable: true,
    valuable_reasons: ['نور مناسب'], created_at: '2026-01-02T03:04:05.123456+03:30',
    updated_at: '2026-01-02T04:05:06Z', images: [{ reference: 'PRIVATE-IMAGE' }], ...overrides };
}
export function wirePage(results: unknown[] = [wireFile()], overrides: Record<string, unknown> = {}) {
  return { count: results.length, next: null, previous: null, results, ...overrides };
}
export function response(body: unknown, status = 200) { return { ok: status >= 200 && status < 300, status, json: async () => body } as Response; }
