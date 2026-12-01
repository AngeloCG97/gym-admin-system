/**
 * Hours and weekdays of the Horario de atención, Horarios especiales and Clases.
 * Times come from Postgres `time` columns as `HH:MM:SS` (or `HH:MM` from a time input) and are shown
 * in Costa Rica's 12-hour format: `5:00 a. m.`, `12:30 p. m.`. Weekdays are ISO: 1 = lunes … 7 = domingo.
 */

/** ISO weekday → name, index 0 = lunes. */
export const WEEKDAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] as const;

/** ISO weekdays in display order (lunes … domingo). */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** `1` → `Lunes`. */
export function weekdayName(weekday: number): string {
  const name = WEEKDAY_NAMES[weekday - 1];
  if (!name) throw new Error(`Día de la semana inválido: ${weekday}`);
  return name;
}

/** ISO weekday of an ISO date (`2026-12-07` → 1, lunes), computed in UTC so the browser's zone never shifts it. */
export function isoWeekday(isoDate: string): number {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
  const weekday = new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay(); // 0 = domingo
  return weekday === 0 ? 7 : weekday;
}

/** `05:00:00` → `05:00` (the value a `<input type="time">` takes). `24:00` stays as is. */
export function toTimeInput(time: string): string {
  return time.slice(0, 5);
}

/**
 * `05:00:00` → `5:00 a. m.`, `12:00` → `12:00 p. m.`, `00:00`/`24:00` → `12:00 a. m.` (medianoche).
 */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  if (hours === undefined || minutes === undefined || Number.isNaN(hours) || Number.isNaN(minutes)) {
    throw new Error(`Hora inválida: ${time}`);
  }
  const h = hours % 24;
  const suffix = h < 12 ? 'a. m.' : 'p. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/** `5:00 a. m. – 12:00 p. m.` */
export function formatTimeRange(opensAt: string, closesAt: string): string {
  return `${formatTime(opensAt)} – ${formatTime(closesAt)}`;
}
