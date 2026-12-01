/**
 * The only money formatter of the app (amounts are colones, `numeric(12,2)` from Hasura as numbers).
 * Costa Rica's format: `₡` + thousands separated by a non-breaking space + decimal comma, and no decimals
 * when they are ,00: `formatColones(20000)` → `₡20 000`, `formatColones(1500.5)` → `₡1 500,50`.
 * Written by hand (not `Intl`) so the output doesn't depend on the browser's ICU data.
 */

/** Non-breaking space: keeps `₡20 000` on one line. */
export const THOUSANDS_SEPARATOR = ' ';

export function formatColones(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(cents / 100);
  const fraction = cents % 100;
  const sign = amount < 0 && cents > 0 ? '-' : '';
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR);
  const decimals = fraction === 0 ? '' : `,${String(fraction).padStart(2, '0')}`;
  return `${sign}₡${grouped}${decimals}`;
}

/**
 * Parses an amount typed in colones (form inputs): accepts `₡`, spaces/periods as thousands separators and a
 * decimal comma ("20 000", "20.000", "1500,50"); a single period followed by 1–2 digits is a decimal point
 * ("1500.5"). Returns null unless it is a non-negative amount with at most 2 decimals.
 */
export function parseColones(input: string): number | null {
  let text = input.replace(/[₡\s ]/g, '');
  if (/^\d+\.\d{1,2}$/.test(text)) text = text.replace('.', ',');
  text = text.replace(/\./g, '');
  if (!/^\d+(,\d{1,2})?$/.test(text)) return null;
  return Number(text.replace(',', '.'));
}
