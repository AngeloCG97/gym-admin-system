import type { NotificationInput } from './store.ts';

/**
 * Pure texts and dates of the scheduled Notificaciones (T13, CONTEXT.md → Notificación). No I/O: unit-tested.
 * Dates are ISO `YYYY-MM-DD` in Costa Rica; times are Postgres `HH:MM:SS` shown as `6:00 a. m.` (like the frontend's
 * `src/lib/hours.ts` and `formatLongDate` in `src/lib/dates.ts`).
 */

export const TIME_ZONE = 'America/Costa_Rica';
/** Evening slot: from 18:00 (Costa Rica) a Horario especial / Clase cancelada of tomorrow is notified right away. */
export const EVENING_MINUTES = 18 * 60;

const CUSTOMER_HOME_URL = '/cliente/';
const CUSTOMER_SCHEDULE_URL = '/cliente/horarios/';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre',
];

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Date and minutes since midnight in Costa Rica at the instant `now`. */
export function costaRicaClock(now: Date): { today: string; minutes: number } {
  const parts = Object.fromEntries(clockFormat.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    today: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function utcDate(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!));
}

/** `addDays('2026-04-30', 1)` → `2026-05-01`. */
export function addDays(iso: string, days: number): string {
  const date = utcDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** `jueves 9 de abril` (with ` de 2027` when the year is not `today`'s). */
export function formatLongDate(iso: string, today: string): string {
  const date = utcDate(iso);
  const text = `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? text : `${text} de ${iso.slice(0, 4)}`;
}

/** `05:00:00` → `5:00 a. m.`, `12:00` → `12:00 p. m.`, `24:00` → `12:00 a. m.` */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const h = hours! % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(minutes).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

/** `['a', 'b', 'c']` → `a, b y c`. */
function joinList(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;
}

/** `de 6:00 a. m. a 12:00 p. m. y de 4:00 p. m. a 8:00 p. m.` */
export function formatRanges(ranges: { opensAt: string; closesAt: string }[]): string {
  return joinList(ranges.map((r) => `de ${formatTime(r.opensAt)} a ${formatTime(r.closesAt)}`));
}

/** `Hoy` / `Mañana` / `El jueves 9 de abril` for the start of a title about `date`. */
function dayPrefix(date: string, today: string): string {
  if (date === today) return 'Hoy';
  if (date === addDays(today, 1)) return 'Mañana';
  return `El ${formatLongDate(date, today)}`;
}

/**
 * When a Horario especial / Clase cancelada registered now must be notified right away (event trigger):
 * its date is today, or tomorrow once it is 18:00 in Costa Rica (the evening job already ran or is running;
 * a repeat is `already_sent`). Otherwise the evening job of the day before covers it.
 */
export function shouldNotifyNow(date: string, clock: { today: string; minutes: number }): boolean {
  if (date === clock.today) return true;
  return date === addDays(clock.today, 1) && clock.minutes >= EVENING_MINUTES;
}

/** Por vencer (`daysLeft` = 2 at 8:00) or Vence hoy (`daysLeft` = 0). `referenceDate` = Vencimiento. */
export function paymentDueNotification(dueOn: string, today: string): NotificationInput {
  const daysLeft = Math.round((utcDate(dueOn).getTime() - utcDate(today).getTime()) / 86_400_000);
  const date = formatLongDate(dueOn, today);
  if (daysLeft === 0) {
    return {
      kind: 'due_today',
      referenceDate: dueOn,
      title: 'Tu pago vence hoy',
      body: `Hoy, ${date}, vence tu pago. Renuévalo para seguir entrenando.`,
      url: CUSTOMER_HOME_URL,
    };
  }
  return {
    kind: 'due_soon',
    referenceDate: dueOn,
    title: daysLeft === 1 ? 'Tu pago vence mañana' : `Tu pago vence en ${daysLeft} días`,
    body: `Tu pago vence el ${date}.`,
    url: CUSTOMER_HOME_URL,
  };
}

export interface SpecialDayInfo {
  id: string;
  date: string;
  name: string;
  isClosed: boolean;
  /** Ordered by `opensAt`; empty when closed. */
  ranges: { opensAt: string; closesAt: string }[];
  /** Clases canceladas automáticamente por este Horario especial (included here, not notified one by one). */
  cancelledClasses: { name: string; startsAt: string }[];
}

/**
 * Horario especial for every Cliente: `Mañana: Gimnasio cerrado – Feriado` /
 * `Mañana abrimos de 6:00 a. m. a 12:00 p. m. – Feriado`. Its automatic Clases canceladas go in the body.
 */
export function specialDayNotification(day: SpecialDayInfo, today: string): NotificationInput {
  const prefix = dayPrefix(day.date, today);
  const title = day.isClosed
    ? `${prefix}: Gimnasio cerrado – ${day.name}`
    : `${prefix} abrimos ${formatRanges(day.ranges)} – ${day.name}`;
  const classes = day.cancelledClasses.map((c) => `${c.name} (${formatTime(c.startsAt)})`);
  const cancelled =
    classes.length === 0 ? '' : ` ${classes.length === 1 ? 'Clase cancelada' : 'Clases canceladas'}: ${joinList(classes)}.`;
  return {
    kind: 'special_day',
    referenceDate: day.date,
    referenceId: day.id,
    title,
    body: `Horario especial del ${formatLongDate(day.date, today)}.${cancelled}`,
    url: CUSTOMER_SCHEDULE_URL,
  };
}

export interface CancelledClassInfo {
  /** Horario de clase: the `referenceId` (cancel, undo and cancel again the same date → `already_sent`). */
  classScheduleId: string;
  date: string;
  name: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

/** Clase cancelada (manual) for every Cliente: `Mañana no hay Spinning (Instructora enferma)`. */
export function classCancelledNotification(occurrence: CancelledClassInfo, today: string): NotificationInput {
  const reason = occurrence.reason?.trim();
  return {
    kind: 'class_cancelled',
    referenceDate: occurrence.date,
    referenceId: occurrence.classScheduleId,
    title: `${dayPrefix(occurrence.date, today)} no hay ${occurrence.name}${reason ? ` (${reason})` : ''}`,
    body:
      `La Clase de ${occurrence.name} del ${formatLongDate(occurrence.date, today)} ` +
      `(${formatTime(occurrence.startsAt)} – ${formatTime(occurrence.endsAt)}) se canceló.`,
    url: CUSTOMER_SCHEDULE_URL,
  };
}
