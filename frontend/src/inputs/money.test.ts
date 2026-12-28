import { expect, it } from 'vitest';
import { formatToman, moneySuggestions } from './money';

it.each([
  [null, 'نامشخص'], ['', ''], ['0', '۰ تومان'], ['0.00', '۰ تومان'], ['.05', '۰٫۰۵ تومان'],
  ['900000000.00', '۹۰۰ میلیون تومان'],
  ['20000000.00', '۲۰ میلیون تومان'],
  ['5000000000.00', '۵ میلیارد تومان'],
  ['25500000', '۲۵ میلیون و ۵۰۰ هزار تومان'],
  ['150000000000.00', '۱۵۰ میلیارد تومان'],
  ['850000.00', '۸۵۰ هزار تومان'],
  ['5000000000.01', '۵ میلیارد و ۰٫۰۱ تومان'],
  ['5000000001.50', '۵ میلیارد و ۱٫۵ تومان'],
  ['25000000000', '۲۵ میلیارد تومان'],
  ['15600000000', '۱۵ میلیارد و ۶۰۰ میلیون تومان'],
  ['25750000', '۲۵ میلیون و ۷۵۰ هزار تومان'],
  ['123456789012.10', '۱۲۳ میلیارد و ۴۵۶ میلیون و ۷۸۹ هزار و ۱۲٫۱ تومان'],
  ['999999999999999999.99', '۹۹۹٬۹۹۹٬۹۹۹ میلیارد و ۹۹۹ میلیون و ۹۹۹ هزار و ۹۹۹٫۹۹ تومان'],
])('formats %s exactly', (raw, expected) => {
  expect(formatToman(raw)).toBe(expected);
});

it.each(['25', '25000', '۲۵٬۰۰۰٬۰۰۰', '٢٥٠٠٠٠٠٠'])('keeps sale candidates for %s', raw => {
  const values = moneySuggestions(raw, 'sale');
  expect(values[0]).toBe('25000000000');
  expect(new Set(values).size).toBe(values.length);
});

it('preserves significant digits and bounds without rounding', () => {
  expect(moneySuggestions('25.75', 'rent')[0]).toBe('25750000');
  expect(moneySuggestions('25000000', 'deposit')).not.toContain('25000000');
  expect(moneySuggestions('123456789012345678', 'sale')).toContain('12345678901234567.8');
  expect(moneySuggestions('999999999999999999.99', 'sale')).toEqual([]);
  expect(moneySuggestions('0', 'sale')).toEqual([]);
});

it('keeps only nearby alternatives for 150 billion toman', () => {
  const amounts = moneySuggestions('۱۵۰٬۰۰۰٬۰۰۰٬۰۰۰', 'sale');
  expect(formatToman('150000000000')).toBe('۱۵۰ میلیارد تومان');
  expect(amounts).not.toContain('150000000');
  expect(amounts).not.toContain('1500000000');
  expect(new Set(amounts)).toEqual(new Set(['15000000000', '1500000000000']));
});

it.each(['deposit', 'rent'] as const)('filters established %s amounts without losing early choices', context => {
  expect(moneySuggestions('25', context)).toContain('25000000');
  expect(moneySuggestions('25000000', context)).toEqual(expect.arrayContaining(['250000000', '2500000']));
  expect(moneySuggestions('25000000', context)).not.toContain('2500000000');
  expect(moneySuggestions('123456789012345678.01', context)).toEqual([]);
});
