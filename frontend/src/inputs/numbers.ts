export function asciiDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16));
}

export function persianDigits(value: string) {
  return value.replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[digit.charCodeAt(0) - 48]);
}

// Preserve the decimal point and trailing zeroes while editing.
export function displayNumber(raw: string, grouped: boolean) {
  const [whole, fraction] = raw.split('.');
  const digits = grouped ? whole.replace(/\d/g, (digit, index: number) =>
    index > 0 && (whole.length - index) % 3 === 0 ? '٬' + digit : digit) : whole;
  return persianDigits(digits + (fraction === undefined ? '' : '٫' + fraction));
}

export function normalizeNumber(value: string) {
  return asciiDigits(value).replace(/٫/g, '.').replace(/٬/g, ',');
}

export function ungroup(value: string) {
  if (value.includes(',') && !/^\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(value)) return null;
  return value.replace(/,/g, '');
}
