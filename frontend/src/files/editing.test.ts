import { describe, expect, it } from 'vitest';
import { parseFileDetail } from './api';
import { editDraft, prepareEdit } from './editing';
import { wireDetail } from './testHelpers';
import type { Draft } from './creation';

const city = '00000000-0000-4000-8000-000000000101';
const region = '00000000-0000-4000-8000-000000000102';
const consultant = '00000000-0000-4000-8000-000000000103';
const options = { cities: [{ id: city, name: 'شهر' }], consultants: [{ id: consultant, name: 'مشاور' }] };
const regions = [{ id: region, name: 'منطقه' }];
function initial(changes: Record<string, unknown> = {}) {
  const file = wireDetail(changes);
  return editDraft(parseFileDetail(file, file.id));
}
function patch(changes: Partial<Draft>, before = initial()) {
  return prepareEdit({ ...before, ...changes }, options, regions, before);
}

describe('canonical edit preparation', () => {
  it('hydrates categories, contacts, unknowns, exact amounts and open choices without creation defaults', () => {
    const draft = initial({ unit_floor: -2, building_age: -1, bedrooms: 8, units_per_floor: 25,
      parking_count: 7, balcony: true, balcony_count: 'over_3', valuable_reasons: ['ب', 'الف'] });
    expect(draft).toMatchObject({ unit_floor: '-2', building_age: '-1', bedrooms: '8', units_per_floor: '25',
      parking_count: '7', balcony_count: 'over_3', elevator: '', storage: 'false', owner_phone: '۰۰۰۰۰',
      address: 'نشانی آزمایشی', total_price: '999999999999999999.99', area: '90.25',
      expanded: { bedrooms: true, units_per_floor: true }, reasons: ['ب', 'الف'] });
    expect(patch({}, draft)).toEqual({ data: {}, errors: {}, pendingReason: false });
    expect(initial()).toMatchObject({ unit_floor: '0', building_age: '0', bedrooms: '0', units_per_floor: '' });
  });

  it('omits unavailable original references, legacy ranges and exact quantities on unrelated writes', () => {
    const before = initial({ area: '10.00', total_floors: 51, unit_floor: 55, units_per_floor: 0, parking_count: 8 });
    const result = patch({ area: '۱۰', total_floors: '۰۵۱', description: 'جدید' }, before);
    expect(result.errors).toEqual({});
    expect(result.data).toEqual({ description: 'جدید' });
    expect(patch({ area: '19.99', total_floors: '52' }, before).errors).toMatchObject({
      area: expect.any(String), total_floors: expect.any(String),
    });
    expect(patch({ parking_count: 'over_3' }, before).data).toEqual({ parking_count: 'over_3' });
    expect(patch({ parking: 'false' }, before).errors.parking_count).toBeTruthy();
    expect(patch({ parking: 'false', parking_count: '' }, before).data).toEqual({ parking: false, parking_count: null });
  });

  it('ignores equivalent decimal formatting and preserves explicit null, false and zero', () => {
    const before = initial({ total_price: '0.00', area: '20.50', building_age: -1 });
    const same = patch({ total_price: '۰', area: '۰۲۰٫۵' }, before);
    expect(same.data).toEqual({});
    expect(same.errors).toEqual({});
    expect(patch({ building_age: '0', unit_floor: '', elevator: 'false', storage: '', owner_name: '' }, before).data)
      .toEqual({ building_age: 0, unit_floor: null, elevator: false, storage: null, owner_name: '' });
    expect(patch({ building_age: '', expanded: { building_age: true } }, initial({ building_age: null })).errors.building_age).toBeTruthy();
  });

  it('requires a region under the changed city and limits reassignment to the current roster', () => {
    expect(patch({ city }).errors.region).toBeTruthy();
    expect(patch({ city, region: '' }).errors.region).toBeTruthy();
    expect(patch({ assigned_to: city }).errors.assigned_to).toBeTruthy();
    expect(patch({ city, region, assigned_to: consultant }).data).toEqual({ city, region, assigned_to: consultant });
    const draft = initial();
    expect(prepareEdit({ ...draft, assigned_to: consultant }, { ...options, consultants: null }, [], draft).data)
      .not.toHaveProperty('assigned_to');
  });

  it('requires every destination amount and clears only incompatible finances', () => {
    expect(patch({ transaction_type: 'rent' }).errors).toMatchObject({
      deposit_amount: expect.any(String), monthly_rent: expect.any(String),
    });
    expect(patch({ transaction_type: 'rent', deposit_amount: '۰', monthly_rent: '۱۲۳٫۰۵' }).data)
      .toEqual({ transaction_type: 'rent', total_price: null, deposit_amount: '0', monthly_rent: '123.05' });
    const rent = initial({ transaction_type: 'rent', total_price: null, price_per_square_meter: null,
      deposit_amount: '0.00', monthly_rent: '123.05' });
    expect(patch({ transaction_type: 'sale' }, rent).errors.total_price).toBeTruthy();
    expect(patch({ transaction_type: 'sale', total_price: '999999999999999999.99' }, rent).data)
      .toEqual({ transaction_type: 'sale', total_price: '999999999999999999.99', deposit_amount: null, monthly_rent: null });
    expect(patch({ monthly_rent: '0' }, rent).data).toEqual({ monthly_rent: '0' });
  });

  it('checks both sides of the floor pair and preserves valid ground and basement values', () => {
    const before = initial({ unit_floor: 4, total_floors: 5 });
    expect(patch({ total_floors: '۳' }, before).errors.unit_floor).toBeTruthy();
    expect(patch({ unit_floor: '6' }, before).errors.unit_floor).toBeTruthy();
    for (const unit_floor of ['-2', '-1', '0', '']) {
      expect(patch({ unit_floor, total_floors: '1' }, before).errors).toEqual({});
    }
  });

  it('preserves ordered reasons, rejects pending edits and prevents archive transitions', () => {
    const before = initial({ valuable_reasons: ['الف', 'ب'] });
    expect(patch({ reasons: ['ب', 'الف'] }, before).data).toEqual({ valuable_reasons: ['ب', 'الف'] });
    expect(patch({ editingReason: 0 }, before).errors.valuable_reasons).toBeTruthy();
    expect(patch({ valuable_reasons: 'ناتمام' }, before).errors.valuable_reasons).toBeTruthy();
    expect(patch({ status: 'archived' }).errors.status).toBeTruthy();
    expect(patch({ status: 'active' }, initial({ status: 'archived' })).errors.status).toBeTruthy();
  });
});
