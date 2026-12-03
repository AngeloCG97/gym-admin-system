/**
 * The Cliente's app (`/cliente/…`): result types of `src/graphql/customer-app.ts` and pure helpers for its texts
 * and groupings (unit tested in cliente.test.ts).
 */
import type { ClassOccurrence } from '@/graphql/class-occurrences';
import type { DayHours, OpeningHoursSlot } from '@/graphql/opening-hours';
import { addDays, capitalize, formatDate, formatLongDate } from '@/lib/dates';
import { formatTimeRange } from '@/lib/hours';
import { paymentStatusColor, paymentStatusText, type PaymentStatusInfo } from '@/lib/payments';

export interface CustomerHomeData {
  /** Exactly one row: the logged-in Cliente (empty only if the Cliente was deleted). */
  customer: {
    id: string;
    name: string;
    usual_plan: { id: string; name: string; days: number; price: number } | null;
    payment_status: PaymentStatusInfo | null;
  }[];
  opening_hours_on: OpeningHoursSlot[];
  class_occurrences: ClassOccurrence[];
  /** The active Rutina (at most one). */
  routine: { id: string; name: string }[];
}

export interface CustomerExercise {
  id: string;
  position: number;
  name: string;
  sets: string | null;
  reps: string | null;
  load: string | null;
  rest: string | null;
  notes: string | null;
}

export interface CustomerRoutine {
  id: string;
  name: string;
  notes: string | null;
  /** `null` = the active Rutina. */
  archived_at: string | null;
  created_at: string;
  days: { id: string; position: number; name: string; exercises: CustomerExercise[] }[];
}

export interface CustomerRoutinesData {
  routine: CustomerRoutine[];
}

export interface CustomerScheduleData {
  opening_hours_between: OpeningHoursSlot[];
  class_occurrences: ClassOccurrence[];
}

export interface CustomerPayment {
  id: string;
  paid_on: string;
  days: number;
  amount: number;
  starts_on: string;
  due_on: string;
  plan: { name: string };
}

export interface CustomerPaymentsData {
  payment: CustomerPayment[];
}

export interface PaymentStatusCard {
  /** "Faltan 5 días", "Vence mañana", "Vence hoy", "Vencido hace 3 días", "Aún no tienes pagos registrados". */
  headline: string;
  /** "Vence el jueves 9 de abril", "Venció el …", the date itself for hoy/mañana; null without Pagos. */
  detail: string | null;
  color: ReturnType<typeof paymentStatusColor>;
}

/** The Estado de pago card of the Inicio. `today` (ISO) only decides whether the year is shown. */
export function paymentStatusCard(info: PaymentStatusInfo | null | undefined, today: string): PaymentStatusCard {
  if (!info || info.status === 'no_payments' || info.due_on === null || info.days_left === null) {
    return { headline: 'Aún no tienes pagos registrados', detail: null, color: 'default' };
  }
  const date = formatLongDate(info.due_on, today);
  const headline = paymentStatusText(info);
  const color = paymentStatusColor(info.status);
  if (info.days_left < 0) return { headline, detail: `Venció el ${date}`, color };
  if (info.days_left <= 1) return { headline, detail: capitalize(date), color };
  return { headline, detail: `Vence el ${date}`, color };
}

/** "Faltan 5 días · Vence el jueves 9 de abril" (the card in one line). */
export function paymentStatusCardText(card: PaymentStatusCard): string {
  return card.detail ? `${card.headline} · ${card.detail}` : card.headline;
}

/** The active Rutina and the previous ones (at most 2, newest first), from the rows ordered by `rank`. */
export function splitRoutines(routines: CustomerRoutine[]): { active: CustomerRoutine | null; previous: CustomerRoutine[] } {
  return {
    active: routines.find((r) => r.archived_at === null) ?? null,
    previous: routines.filter((r) => r.archived_at !== null).slice(0, 2),
  };
}

/** Date windows of Horarios: the week (today + 6), the Horarios especiales (next 30 days). */
export function scheduleWindow(today: string) {
  return { from: today, weekTo: addDays(today, 6), specialDaysTo: addDays(today, 30) };
}

/** "Cerrado" or the ranges of a date: `5:00 a. m. – 12:00 p. m. · 2:00 p. m. – 9:00 p. m.`. */
export function dayHoursText(day: Pick<DayHours, 'isClosed' | 'ranges'>): string {
  if (day.isClosed || day.ranges.length === 0) return 'Cerrado';
  return day.ranges.map((r) => formatTimeRange(r.opensAt, r.closesAt)).join(' · ');
}

/** "Hoy", "Mañana" or "Jueves 9 de abril". */
export function dayHeading(iso: string, today: string): string {
  if (iso === today) return 'Hoy';
  if (iso === addDays(today, 1)) return 'Mañana';
  return capitalize(formatLongDate(iso, today));
}

/** The dates of `days` that are in the week (`from`..`weekTo`) and those that have a Horario especial. */
export function splitScheduleDays(days: DayHours[], weekTo: string): { week: DayHours[]; specialDays: DayHours[] } {
  return {
    week: days.filter((d) => d.day <= weekTo),
    specialDays: days.filter((d) => d.specialDayName !== null),
  };
}

/** Last day a Pago covers (the day before its Vencimiento): "Cubre hasta el 08/04/2026". */
export function paymentCoverageText(payment: Pick<CustomerPayment, 'due_on'>): string {
  return `Cubre hasta el ${formatDate(addDays(payment.due_on, -1))}`;
}
