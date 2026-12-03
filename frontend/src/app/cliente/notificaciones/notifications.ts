/** Historial de Notificaciones del Cliente (Hasura, role `customer`: only their own rows). */

export const NOTIFICATIONS_QUERY = `
  query CustomerNotifications {
    notification(order_by: { created_at: desc }, limit: 100) {
      id
      kind
      title
      body
      url
      created_at
    }
  }
`;

export type NotificationKind = 'due_soon' | 'due_today' | 'special_day' | 'class_cancelled';

export interface NotificationRow {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  created_at: string;
}

export interface NotificationsData {
  notification: NotificationRow[];
}

/** Spanish label of each kind (CONTEXT.md → Notificación; same as `notification_kind.comment`). */
export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  due_soon: 'Por vencer',
  due_today: 'Vence hoy',
  special_day: 'Horario especial',
  class_cancelled: 'Clase cancelada',
};

const DATE_TIME = new Intl.DateTimeFormat('es-CR', {
  timeZone: 'America/Costa_Rica',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** When a Notificación was sent, in Costa Rica: `01/12/2026, 8:00 a. m.` (`timestamptz` → local text). */
export function formatSentAt(timestamp: string): string {
  return DATE_TIME.format(new Date(timestamp)).replace(/\s+/g, ' ');
}
