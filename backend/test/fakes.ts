import type { Account, AccountStore } from '../src/auth/accounts.ts';
import { createNotificationJobs, type NotificationDataSource } from '../src/notifications/jobs.ts';
import type { NotificationInput, NotificationStore } from '../src/notifications/store.ts';
import type { PushPayload, PushResult, PushSender } from '../src/notifications/sender.ts';
import type {
  NewPushSubscription,
  PushSubscriptionStore,
  StoredPushSubscription,
} from '../src/notifications/subscriptions.ts';
import { createServer, type ServerDeps } from '../src/server.ts';

/** In-memory fakes of the persistence ports and a server built with them (for `server.inject`). */

export const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

export function memoryAccounts(accounts: Account[] = []): AccountStore & { accounts: Account[] } {
  const find = (role: Account['role'], id: string) => accounts.find((a) => a.role === role && a.id === id) ?? null;
  return {
    accounts,
    async findAdminByUsername(username) {
      return accounts.find((a) => a.role === 'administrator' && a.name === username) ?? null;
    },
    /** Fake Clientes keep their phone in `name` (the real store looks up `customer.phone`). */
    async findCustomerByPhone(phone) {
      return accounts.find((a) => a.role === 'customer' && a.name === phone) ?? null;
    },
    async findById(role, id) {
      return find(role, id);
    },
    async updatePassword(role, id, passwordHash) {
      const account = find(role, id);
      if (!account) return false;
      account.passwordHash = passwordHash;
      if (role === 'customer') account.mustChangePassword = false;
      return true;
    },
  };
}

export const CRON_SECRET = 'test-cron-secret';

/** Server with harmless defaults for every dependency; pass only the fakes a test cares about. */
export function buildTestServer(
  deps: Partial<Omit<ServerDeps, 'config'>> = {},
  config: Partial<Pick<ServerDeps['config'], 'cronSecret'>> = {},
) {
  return createServer({
    config: {
      port: 0,
      host: 'localhost',
      corsOrigins: ['http://localhost:3000'],
      jwt: { secret: JWT_SECRET, expiresInSeconds: 3600 },
      cronSecret: CRON_SECRET,
      ...config,
    },
    customers: { create: async () => null, resetAccess: async () => false },
    accounts: memoryAccounts(),
    gymContact: { whatsapp: async () => null },
    gymProfile: { profile: async () => ({ contact: { whatsapp: null, address: null }, plans: [], weeklyHours: [], weeklyClasses: [], openingHours: [], classes: [] }) },
    pushSubscriptions: memoryPushSubscriptions(),
    notificationJobs: createNotificationJobs({
      notifier: { notifyCustomer: async () => ({ status: 'already_sent' }), notifyAllCustomers: async () => ({ sent: 0, alreadySent: 0, errors: 0 }) },
      data: memoryNotificationData(),
    }),
    ...deps,
  });
}

export interface FakePushSubscription extends StoredPushSubscription, Pick<NewPushSubscription, 'userAgent'> {
  customerId: string;
  lastSuccessAt: Date | null;
}

/** In-memory `push_subscription` (unique `endpoint`, like the table). */
export function memoryPushSubscriptions(
  rows: FakePushSubscription[] = [],
): PushSubscriptionStore & { rows: FakePushSubscription[] } {
  let seq = rows.length;
  return {
    rows,
    async save(customerId, subscription) {
      const existing = rows.find((r) => r.endpoint === subscription.endpoint);
      if (existing) Object.assign(existing, subscription, { customerId });
      else rows.push({ id: `sub-${++seq}`, customerId, lastSuccessAt: null, ...subscription });
    },
    async remove(customerId, endpoint) {
      const index = rows.findIndex((r) => r.customerId === customerId && r.endpoint === endpoint);
      if (index === -1) return false;
      rows.splice(index, 1);
      return true;
    },
    async listByCustomer(customerId) {
      return rows
        .filter((r) => r.customerId === customerId)
        .map(({ id, endpoint, p256dh, auth }) => ({ id, endpoint, p256dh, auth }));
    },
    async removeByIds(ids) {
      for (const id of ids) {
        const index = rows.findIndex((r) => r.id === id);
        if (index !== -1) rows.splice(index, 1);
      }
    },
    async markSuccess(ids) {
      for (const row of rows) if (ids.includes(row.id)) row.lastSuccessAt = new Date();
    },
  };
}

export interface FakeNotification extends NotificationInput {
  id: string;
  customerId: string;
  sentCount: number;
}

/** In-memory `notification` with the unique (customer, kind, referenceDate, referenceId) of `notification_once_key`. */
export function memoryNotifications(
  customerIds: string[] = [],
): NotificationStore & { rows: FakeNotification[]; customerIds: string[] } {
  const rows: FakeNotification[] = [];
  return {
    rows,
    customerIds,
    async insertOnce(customerId, notification) {
      const referenceId = notification.referenceId ?? null;
      const exists = rows.some(
        (r) =>
          r.customerId === customerId &&
          r.kind === notification.kind &&
          r.referenceDate === notification.referenceDate &&
          (r.referenceId ?? null) === referenceId,
      );
      if (exists) return null;
      const id = `notification-${rows.length + 1}`;
      rows.push({ ...notification, referenceId, id, customerId, sentCount: 0 });
      return { id };
    },
    async setSentCount(id, sentCount) {
      const row = rows.find((r) => r.id === id);
      if (row) row.sentCount = sentCount;
    },
    async listCustomerIds() {
      return [...customerIds];
    },
  };
}

/**
 * Fake push service: answers per endpoint from `responses` (default `ok`) and records every push.
 * Never talks to a real push service.
 */
export function fakePushSender(
  responses: Record<string, PushResult> = {},
): PushSender & { sent: { endpoint: string; payload: PushPayload }[] } {
  const sent: { endpoint: string; payload: PushPayload }[] = [];
  return {
    sent,
    async send(subscription, payload) {
      sent.push({ endpoint: subscription.endpoint, payload });
      return responses[subscription.endpoint] ?? { status: 'ok' };
    },
  };
}

/** In-memory read side of the notification jobs (Estados de pago, Horarios especiales, Clases canceladas). */
export function memoryNotificationData({
  dueOn = {} as Record<string, string>,
  specialDays = [] as NonNullable<Awaited<ReturnType<NotificationDataSource['specialDayOn']>>>[],
  cancellations = [] as Awaited<ReturnType<NotificationDataSource['manualCancellationsOn']>>,
} = {}): NotificationDataSource & { dueOn: Record<string, string> } {
  const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  return {
    /** Vencimiento of each Cliente id (the fake computes `days_left` like `payment_status_on`). */
    dueOn,
    async customersDue(today, daysLeft) {
      return Object.entries(dueOn)
        .filter(([, due]) => daysLeft.includes(daysBetween(today, due)))
        .map(([customerId, due]) => ({ customerId, dueOn: due }));
    },
    async specialDayOn(date) {
      return specialDays.find((d) => d.date === date) ?? null;
    },
    async manualCancellationsOn(date) {
      return cancellations.filter((c) => c.date === date);
    },
  };
}
