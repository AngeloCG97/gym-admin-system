/**
 * Ingreso del mes (CONTEXT.md): pure logic of /ingresos/. A month is the ISO date of its first day
 * (`2026-11-01`), the same as the `month` column of the views `monthly_income` / `monthly_income_by_plan`.
 */

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Costa Rica is UTC-6 all year (no DST). */
const COSTA_RICA_OFFSET_MS = -6 * 60 * 60 * 1000;

/** Today in Costa Rica as ISO (`2026-12-01`), whatever the browser's zone. */
export function costaRicaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + COSTA_RICA_OFFSET_MS).toISOString().slice(0, 10);
}

/** First day of the month of an ISO date: `2026-11-17` → `2026-11-01`. */
export function monthOf(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** The current month in Costa Rica (`2026-12-01`). */
export function currentMonth(now: Date = new Date()): string {
  return monthOf(costaRicaToday(now));
}

/** `2026-12-01` + 1 → `2027-01-01`; −1 → `2026-11-01`. */
export function addMonths(month: string, n: number): string {
  const [year, m] = month.split('-').map(Number);
  const index = year! * 12 + (m! - 1) + n;
  const y = Math.floor(index / 12);
  return `${String(y).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** Pagos of a month: `paid_on >= from` and `paid_on < to` (`to` = first day of the next month). */
export function monthRange(month: string): { from: string; to: string } {
  return { from: month, to: addMonths(month, 1) };
}

/** `2026-11-01` → `Noviembre de 2026`. */
export function monthLabel(month: string): string {
  const [year, m] = month.split('-');
  const name = MONTH_NAMES[Number(m) - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} de ${year}`;
}

/** `?mes=` value of a month: `2026-11-01` → `2026-11`. */
export function monthParam(month: string): string {
  return month.slice(0, 7);
}

/**
 * Month to show from `?mes=2026-11`: the current one when missing or invalid, never one after the current
 * month (there is no income in the future).
 */
export function monthFromParam(param: string | null | undefined, current: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(param ?? '');
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return current;
  const month = `${match[1]}-${match[2]}-01`;
  return month > current ? current : month;
}

export interface MonthIncome {
  payment_count: number;
  total: number;
}

/** The row of `month` among `monthly_income` rows, or ₡0 / 0 Pagos when the month has no Pagos (no row). */
export function incomeOf(rows: readonly ({ month: string } & MonthIncome)[], month: string): MonthIncome {
  const row = rows.find((r) => r.month === month);
  return { payment_count: row?.payment_count ?? 0, total: row?.total ?? 0 };
}

export interface IncomeComparison {
  /** current − previous, in colones. */
  difference: number;
  /** Change in % relative to the previous month; null when the previous month was ₡0 (no %). */
  percent: number | null;
  trend: 'up' | 'down' | 'same';
}

/** Compares the Ingreso del mes with the previous month's. */
export function compareIncome(current: number, previous: number): IncomeComparison {
  const difference = Math.round((current - previous) * 100) / 100;
  return {
    difference,
    percent: previous === 0 ? null : (difference / previous) * 100,
    trend: difference > 0 ? 'up' : difference < 0 ? 'down' : 'same',
  };
}

/** Non-breaking space before %: `12.345` → `+12,3 %`, `-50` → `-50 %`, `0` → `0 %` (one decimal at most, decimal comma). */
export function formatPercent(percent: number): string {
  const rounded = Math.round(percent * 10) / 10;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  return `${sign}${String(Math.abs(rounded)).replace('.', ',')}\u00A0%`;
}

/** `1 Pago`, `3 Pagos`. */
export function paymentCountText(count: number): string {
  return `${count} ${count === 1 ? 'Pago' : 'Pagos'}`;
}
