import type { HasuraRequest } from '../hasura.ts';

/** Values of the Hasura enum `notification_kind` (CONTEXT.md → Notificación). */
export const NOTIFICATION_KINDS = ['due_soon', 'due_today', 'special_day', 'class_cancelled'] as const;
/** due_soon = Por vencer, due_today = Vence hoy, special_day = Horario especial, class_cancelled = Clase cancelada. */
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** A Notificación to send. (`kind`, `referenceDate`, `referenceId`) identify it: it goes out once per Cliente. */
export interface NotificationInput {
  kind: NotificationKind;
  /** ISO date the Notificación is about: the Vencimiento, the date of the Horario especial or of the Clase. */
  referenceDate: string;
  /** Row it is about (e.g. `special_day.id`, `class_cancellation.id`); omit when the date alone identifies it. */
  referenceId?: string | null;
  title: string;
  body: string;
  /** Route inside the app without basePath, e.g. `/cliente/` (the service worker prefixes the basePath). */
  url: string;
}

/** Persistence port for `notification` (history + send-once guard); swapped for a fake in unit tests. */
export interface NotificationStore {
  /**
   * Inserts the Notificación for the Cliente. Returns `null` (and inserts nothing) when the same
   * (Cliente, kind, referenceDate, referenceId) already exists: the unique `notification_once_key`.
   */
  insertOnce(customerId: string, notification: NotificationInput): Promise<{ id: string } | null>;
  setSentCount(id: string, sentCount: number): Promise<void>;
  /** Every Cliente's id (recipients of Horario especial / Clase cancelada). */
  listCustomerIds(): Promise<string[]>;
}

export function hasuraNotificationStore(request: HasuraRequest): NotificationStore {
  return {
    async insertOnce(customerId, notification) {
      // on_conflict with no update columns returns null when the Notificación already exists.
      const data = await request<{ insert_notification_one: { id: string } | null }>(
        `mutation InsertNotification($object: notification_insert_input!) {
          insert_notification_one(
            object: $object
            on_conflict: { constraint: notification_once_key, update_columns: [] }
          ) { id }
        }`,
        {
          object: {
            customer_id: customerId,
            kind: notification.kind,
            reference_date: notification.referenceDate,
            reference_id: notification.referenceId ?? null,
            title: notification.title,
            body: notification.body,
            url: notification.url,
          },
        },
      );
      return data.insert_notification_one;
    },

    async setSentCount(id, sentCount) {
      await request(
        `mutation SetNotificationSentCount($id: uuid!, $sentCount: Int!) {
          update_notification_by_pk(pk_columns: { id: $id }, _set: { sent_count: $sentCount }) { id }
        }`,
        { id, sentCount },
      );
    },

    async listCustomerIds() {
      const data = await request<{ customer: { id: string }[] }>(`query CustomerIds { customer { id } }`);
      return data.customer.map((c) => c.id);
    },
  };
}
