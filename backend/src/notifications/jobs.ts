import type { HasuraRequest } from '../hasura.ts';
import {
  addDays,
  type CancelledClassInfo,
  classCancelledNotification,
  costaRicaClock,
  paymentDueNotification,
  shouldNotifyNow,
  type SpecialDayInfo,
  specialDayNotification,
} from './messages.ts';
import type { Notifier, NotifyAllResult } from './notify.ts';
import type { NotificationInput } from './store.ts';

/**
 * Scheduled and immediate Notificaciones (T13, ADR-0003):
 *   - `runSlot('morning', today)` (8:00): Por vencer (Vencimiento in 2 days) and Vence hoy, to each Cliente;
 *   - `runSlot('evening', today)` (18:00): Horario especial and manual Clases canceladas of tomorrow, to every Cliente;
 *   - `handleEvent(event, now)`: a Horario especial / Clase cancelada just registered (Hasura event trigger) is sent now
 *     when its date is today, or tomorrow after 18:00 (`shouldNotifyNow`); otherwise the evening job covers it.
 * Everything is idempotent through `notification` (a retry answers `already_sent`).
 */

/** Read port of what the jobs notify about; Hasura in production, a fake in unit tests. */
export interface NotificationDataSource {
  /** Clientes whose Estado de pago on `today` has `days_left` in `daysLeft`, with their Vencimiento. */
  customersDue(today: string, daysLeft: number[]): Promise<{ customerId: string; dueOn: string }[]>;
  /** The Horario especial of `date` with its ranges and the Clases it cancels; `null` when there is none. */
  specialDayOn(date: string): Promise<SpecialDayInfo | null>;
  /** Manual Clases canceladas of `date` (`class_occurrences` with `cancellation = 'manual'`). */
  manualCancellationsOn(date: string): Promise<CancelledClassInfo[]>;
}

export type Slot = 'morning' | 'evening';

export interface SentSummary extends NotifyAllResult {
  kind: NotificationInput['kind'];
  referenceDate: string;
  referenceId: string | null;
}

export interface JobResult {
  slot: Slot;
  today: string;
  /** One entry per distinct Notificación (Vencimiento, Horario especial, Clase cancelada). */
  notifications: SentSummary[];
  sent: number;
  alreadySent: number;
  errors: number;
}

export interface EventResult {
  action: 'sent' | 'skipped';
  reason?: string;
  notifications: SentSummary[];
}

/** Body of a Hasura event trigger call (only the fields used here). */
export interface HasuraEvent {
  table: { name: string };
  event: { op: string; data: { old: Record<string, unknown> | null; new: Record<string, unknown> | null } };
}

const CONCURRENCY = 10;

function summary(input: NotificationInput, result: NotifyAllResult): SentSummary {
  return { kind: input.kind, referenceDate: input.referenceDate, referenceId: input.referenceId ?? null, ...result };
}

function totals(notifications: SentSummary[]) {
  return {
    sent: notifications.reduce((n, s) => n + s.sent, 0),
    alreadySent: notifications.reduce((n, s) => n + s.alreadySent, 0),
    errors: notifications.reduce((n, s) => n + s.errors, 0),
  };
}

export function createNotificationJobs({
  notifier,
  data,
  log = console.log,
}: {
  notifier: Notifier;
  data: NotificationDataSource;
  log?: (message: string) => void;
}) {
  /** Por vencer / Vence hoy: one Notificación per Cliente, grouped by Vencimiento in the result. */
  async function morning(today: string): Promise<SentSummary[]> {
    const due = await data.customersDue(today, [2, 0]);
    const byInput = new Map<string, SentSummary>();
    for (let i = 0; i < due.length; i += CONCURRENCY) {
      const batch = due.slice(i, i + CONCURRENCY);
      const inputs = batch.map(({ dueOn }) => paymentDueNotification(dueOn, today));
      const results = await Promise.allSettled(batch.map(({ customerId }, j) => notifier.notifyCustomer(customerId, inputs[j]!)));
      results.forEach((result, j) => {
        const input = inputs[j]!;
        const key = `${input.kind}:${input.referenceDate}`;
        const entry = byInput.get(key) ?? summary(input, { sent: 0, alreadySent: 0, errors: 0 });
        byInput.set(key, entry);
        if (result.status === 'rejected') {
          entry.errors++;
          log(`Notificación ${input.kind} falló para el Cliente ${batch[j]!.customerId}: ${String(result.reason)}`);
        } else if (result.value.status === 'sent') entry.sent++;
        else entry.alreadySent++;
      });
    }
    return [...byInput.values()];
  }

  async function sendToAll(input: NotificationInput): Promise<SentSummary> {
    return summary(input, await notifier.notifyAllCustomers(input));
  }

  /** Horario especial of `date` (if any) and its manual Clases canceladas, as seen from `today`. */
  async function scheduleChanges(date: string, today: string): Promise<SentSummary[]> {
    const results: SentSummary[] = [];
    const special = await data.specialDayOn(date);
    if (special) results.push(await sendToAll(specialDayNotification(special, today)));
    for (const occurrence of await data.manualCancellationsOn(date)) {
      results.push(await sendToAll(classCancelledNotification(occurrence, today)));
    }
    return results;
  }

  async function runSlot(slot: Slot, today: string): Promise<JobResult> {
    const notifications = slot === 'morning' ? await morning(today) : await scheduleChanges(addDays(today, 1), today);
    return { slot, today, notifications, ...totals(notifications) };
  }

  async function handleEvent(event: HasuraEvent, now: Date): Promise<EventResult> {
    const row = event.event.data.new;
    const date = typeof row?.date === 'string' ? row.date : null;
    if (!row || !date) return { action: 'skipped', reason: 'sin fecha', notifications: [] };

    const clock = costaRicaClock(now);
    if (!shouldNotifyNow(date, clock)) {
      return { action: 'skipped', reason: 'la cubre el envío de las 18:00', notifications: [] };
    }

    if (event.table.name === 'special_day') {
      const special = await data.specialDayOn(date);
      if (!special || special.id !== row.id) return { action: 'skipped', reason: 'ya no existe', notifications: [] };
      return { action: 'sent', notifications: [await sendToAll(specialDayNotification(special, clock.today))] };
    }

    if (event.table.name === 'class_cancellation') {
      // Only if it is still a manual Clase cancelada: an automatic one (Horario especial that day) goes in the
      // Horario especial's Notificación.
      const occurrence = (await data.manualCancellationsOn(date)).find(
        (o) => o.classScheduleId === row.class_schedule_id,
      );
      if (!occurrence) return { action: 'skipped', reason: 'no es una Clase cancelada manual', notifications: [] };
      return { action: 'sent', notifications: [await sendToAll(classCancelledNotification(occurrence, clock.today))] };
    }

    return { action: 'skipped', reason: `tabla ${event.table.name} sin Notificaciones`, notifications: [] };
  }

  return { runSlot, handleEvent };
}

export type NotificationJobs = ReturnType<typeof createNotificationJobs>;

export function hasuraNotificationDataSource(request: HasuraRequest): NotificationDataSource {
  async function occurrences(date: string, cancellation: 'automatic' | 'manual') {
    const data = await request<{
      class_occurrences: {
        class_schedule_id: string;
        name: string;
        starts_at: string;
        ends_at: string;
        reason: string | null;
      }[];
    }>(
      `query Occurrences($date: date!, $cancellation: String!) {
        class_occurrences(args: { from_day: $date, to_day: $date }, where: { cancellation: { _eq: $cancellation } }) {
          class_schedule_id name starts_at ends_at reason
        }
      }`,
      { date, cancellation },
    );
    return data.class_occurrences;
  }

  return {
    async customersDue(today, daysLeft) {
      const data = await request<{ customer_payment_status_on: { customer_id: string; due_on: string }[] }>(
        `query CustomersDue($today: date!, $daysLeft: [Int!]!) {
          customer_payment_status_on(args: { p_today: $today }, where: { days_left: { _in: $daysLeft } }) {
            customer_id due_on
          }
        }`,
        { today, daysLeft },
      );
      return data.customer_payment_status_on.map((r) => ({ customerId: r.customer_id, dueOn: r.due_on }));
    },

    async specialDayOn(date) {
      const data = await request<{
        special_day: { id: string; date: string; name: string; is_closed: boolean; ranges: { opens_at: string; closes_at: string }[] }[];
      }>(
        `query SpecialDayOn($date: date!) {
          special_day(where: { date: { _eq: $date } }) {
            id date name is_closed
            ranges(order_by: { opens_at: asc }) { opens_at closes_at }
          }
        }`,
        { date },
      );
      const day = data.special_day[0];
      if (!day) return null;
      const cancelled = await occurrences(date, 'automatic');
      return {
        id: day.id,
        date: day.date,
        name: day.name,
        isClosed: day.is_closed,
        ranges: day.ranges.map((r) => ({ opensAt: r.opens_at, closesAt: r.closes_at })),
        cancelledClasses: cancelled.map((c) => ({ name: c.name, startsAt: c.starts_at })),
      };
    },

    async manualCancellationsOn(date) {
      return (await occurrences(date, 'manual')).map((o) => ({
        classScheduleId: o.class_schedule_id,
        date,
        name: o.name,
        startsAt: o.starts_at,
        endsAt: o.ends_at,
        reason: o.reason,
      }));
    },
  };
}
