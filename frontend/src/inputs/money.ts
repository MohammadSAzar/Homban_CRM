import { displayNumber, normalizeNumber, ungroup } from './numbers';

// Trim only the display fraction. The editable decimal string remains untouched.
export function formatToman(value: string | null) {
  if (value === null) return 'نامشخص';
  if (!value || !/^(?:\d+|\d*\.\d{1,2})$/.test(value)) return '';
  const [whole, rawFraction = ''] = value.split('.');
  const fraction = rawFraction.replace(/0+$/, '');
  const digits = whole.padStart(10, '0');
  const groups = [
    [digits.slice(0, -9), ' میلیارد'],
    [digits.slice(-9, -6), ' میلیون'],
    [digits.slice(-6, -3), ' هزار'],
    [digits.slice(-3) + (fraction ? '.' + fraction : ''), ''],
  ];
  const parts = groups.filter(([amount]) => /[1-9]/.test(amount))
    .map(([amount, suffix]) => displayNumber(amount.replace(/^0+(?=\d)/, ''), true) + suffix);
  return (parts.join(' و ') || '۰') + ' تومان';
}

const powers = {
  sale: [9, 8, 6],
  deposit: [6, 8, 9],
  rent: [6, 7, 5],
};

export type MoneyContext = keyof typeof powers;

// Only rank suggestions by proximity once the input reaches its context's
// primary magnitude. These are display thresholds, never submission limits.
const established = { sale: 1_000_000_000n, deposit: 1_000_000n, rent: 1_000_000n };

function hundredths(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

// Shift only the decimal point. If a candidate would require rounding, omit it.
export function moneySuggestions(raw: string, context: MoneyContext): string[] {
  const value = ungroup(normalizeNumber(raw));
  if (!value || !/^\d*\.?\d*$/.test(value)) return [];
  const [whole, fraction = ''] = value.split('.');
  const plain = whole.replace(/^0+/, '');
  if (plain.length > 18 || fraction.length > 2) return [];
  const digits = (plain + fraction).replace(/^0+|0+$/g, '');
  if (!digits) return [];
  const cents = fraction.replace(/0+$/, '');
  const current = (plain || '0') + (cents ? '.' + cents : '');
  const entered = hundredths(current);
  const filterDistant = entered >= established[context] * 100n;
  const width = Math.min(3, digits.length, Math.max(1, plain.length));
  const targets = powers[context].map(power => power + width);
  const candidates = new Set<string>();
  const nearby = [1, -1, 2, -2, 3].map(shift => plain.length + shift);
  for (const point of [...targets, ...nearby]) {
    if (point < 1 || point > 18 || digits.length - point > 2) continue;
    const amount = digits.length > point ? digits.slice(0, point) + '.' + digits.slice(point) : digits.padEnd(point, '0');
    if (amount === current) continue;
    if (filterDistant) {
      const candidate = hundredths(amount);
      if (candidate * 10n < entered || candidate > entered * 10n) continue;
    }
    candidates.add(amount);
    if (candidates.size === 3) break;
  }
  return [...candidates];
}
