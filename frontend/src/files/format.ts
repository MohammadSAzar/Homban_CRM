import { displayNumber } from '../inputs/numbers';
export { persianDigits } from '../inputs/numbers';
// Decimal strings never pass through floating-point conversion, including very large amounts.
export function formatDecimal(value: string | null): string {
  if (value === null) return 'نامشخص';
  const [whole, fraction] = value.split('.');
  const tail = fraction?.replace(/0+$/, '');
  return displayNumber(whole.replace(/^0+(?=\d)/, '') + (tail ? `.${tail}` : ''), true);
}
export function formatMoney(value: string | null): string { return value === null ? 'نامشخص' : `${formatDecimal(value)} تومان`; }
