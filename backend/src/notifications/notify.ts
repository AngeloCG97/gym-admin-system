import type { VapidConfig } from '../config.ts';
import type { HasuraRequest } from '../hasura.ts';
import { type PushSender, webPushSender } from './sender.ts';
import { hasuraNotificationStore, type NotificationInput, type NotificationStore } from './store.ts';
import { hasuraPushSubscriptionStore, type PushSubscriptionStore } from './subscriptions.ts';

/**
 * - `sent`: the Notificación is new; it is in the Cliente's history and was pushed to `delivered` devices
 *   (0 when the Cliente has no subscriptions or push is disabled). `removed` = subscriptions deleted (404/410).
 * - `already_sent`: it already existed (same Cliente, kind, referenceDate, referenceId): nothing is sent again.
 */
export type NotifyResult =
  | { status: 'sent'; notificationId: string; delivered: number; failed: number; removed: number }
  | { status: 'already_sent' };

export interface NotifyAllResult {
  sent: number;
  alreadySent: number;
  /** Clientes for whom storing or pushing threw (logged). Only those not stored yet are retried by a new call. */
  errors: number;
}

export interface Notifier {
  /** Stores the Notificación once and pushes it to every device of the Cliente. */
  notifyCustomer(customerId: string, notification: NotificationInput): Promise<NotifyResult>;
  /** Same for every Cliente (Horario especial, Clase cancelada). Never throws for one Cliente's failure. */
  notifyAllCustomers(notification: NotificationInput): Promise<NotifyAllResult>;
}

export interface NotifierDeps {
  notifications: NotificationStore;
  subscriptions: PushSubscriptionStore;
  /** `null` when VAPID keys are not configured: Notificaciones go only to the history (logged no-op push). */
  sender: PushSender | null;
  log?: (message: string) => void;
}

/** How many Clientes `notifyAllCustomers` handles at the same time. */
const CONCURRENCY = 10;

export function createNotifier({ notifications, subscriptions, sender, log = console.log }: NotifierDeps): Notifier {
  async function notifyCustomer(customerId: string, notification: NotificationInput): Promise<NotifyResult> {
    const created = await notifications.insertOnce(customerId, notification);
    if (!created) return { status: 'already_sent' };

    if (!sender) {
      log(`push deshabilitado (sin llaves VAPID): Notificación ${notification.kind} solo en el historial`);
      return { status: 'sent', notificationId: created.id, delivered: 0, failed: 0, removed: 0 };
    }

    const devices = await subscriptions.listByCustomer(customerId);
    const payload = {
      title: notification.title,
      body: notification.body,
      url: notification.url,
      tag: `${notification.kind}:${notification.referenceDate}:${notification.referenceId ?? ''}`,
    };
    const results = await Promise.all(devices.map((device) => sender.send(device, payload)));

    const ok = devices.filter((_, i) => results[i]!.status === 'ok').map((d) => d.id);
    const gone = devices.filter((_, i) => results[i]!.status === 'gone').map((d) => d.id);
    results.forEach((result) => {
      if (result.status === 'failed') log(`push falló para el Cliente ${customerId}: ${result.error}`);
    });

    await subscriptions.removeByIds(gone);
    await subscriptions.markSuccess(ok);
    if (ok.length > 0) await notifications.setSentCount(created.id, ok.length);

    return {
      status: 'sent',
      notificationId: created.id,
      delivered: ok.length,
      failed: devices.length - ok.length - gone.length,
      removed: gone.length,
    };
  }

  async function notifyAllCustomers(notification: NotificationInput): Promise<NotifyAllResult> {
    const ids = await notifications.listCustomerIds();
    const total: NotifyAllResult = { sent: 0, alreadySent: 0, errors: 0 };
    for (let i = 0; i < ids.length; i += CONCURRENCY) {
      const batch = ids.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(batch.map((id) => notifyCustomer(id, notification)));
      results.forEach((result, j) => {
        if (result.status === 'rejected') {
          total.errors++;
          log(`Notificación ${notification.kind} falló para el Cliente ${batch[j]}: ${String(result.reason)}`);
        } else if (result.value.status === 'sent') total.sent++;
        else total.alreadySent++;
      });
    }
    return total;
  }

  return { notifyCustomer, notifyAllCustomers };
}

/** The production Notifier: Hasura stores + `web-push` (or no push when `vapid` is `null`). */
export function createHasuraNotifier(request: HasuraRequest, vapid: VapidConfig | null, log?: (message: string) => void) {
  return createNotifier({
    notifications: hasuraNotificationStore(request),
    subscriptions: hasuraPushSubscriptionStore(request),
    sender: vapid ? webPushSender(vapid) : null,
    log,
  });
}
