/** Formats an ISO date (`2026-01-10`) as `10/01/2026` without going through `Date` (no timezone shifts). */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

/** `10/01/2026 – 15/01/2026` */
export function formatDateRange(start: string, end: string): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}

/** Today's local date as ISO (`2026-01-10`), e.g. the default Fecha de pago. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** `2026-12-30` + 3 → `2027-01-02`, computed in UTC so the browser's zone never shifts it. */
export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

const LONG_WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// Costa Rica writes "setiembre".
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * `2026-04-09` → `jueves 9 de abril`, adding the year (`domingo 3 de enero de 2027`) when it is not the year of
 * `today` (ISO). Lowercase, to go after "Vence el …"; use `capitalize` at the start of a sentence.
 */
export function formatLongDate(iso: string, today: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const weekday = LONG_WEEKDAYS[new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()];
  const text = `${weekday} ${day} de ${MONTHS[month! - 1]}`;
  return today.slice(0, 4) === String(year) ? text : `${text} de ${year}`;
}

/** `jueves 9 de abril` → `Jueves 9 de abril`. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
