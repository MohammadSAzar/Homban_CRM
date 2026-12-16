const digits = '۰۱۲۳۴۵۶۷۸۹';
export function persianDigits(value: string): string { return value.replace(/[0-9]/g, digit => digits[digit.charCodeAt(0) - 48]); }
// Decimal strings never pass through floating-point conversion, including very large amounts.
export function formatDecimal(value: string | null): string {
  if (value === null) return 'نامشخص';
  const [whole, fraction] = value.split('.');
  const grouped = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  const tail = fraction?.replace(/0+$/, '');
  return persianDigits(grouped + (tail ? `٫${tail}` : ''));
}
export function formatMoney(value: string | null): string { return value === null ? 'نامشخص' : `${formatDecimal(value)} تومان`; }
