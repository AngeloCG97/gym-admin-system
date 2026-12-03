import { describe, expect, it } from 'vitest';
import { ADMIN_ROLE, CUSTOMER_ROLE, signAccessToken, type Role } from '../src/auth/tokens.ts';
import { loadConfig } from '../src/config.ts';
import { createNotifier } from '../src/notifications/notify.ts';
import type { NotificationInput } from '../src/notifications/store.ts';
import {
  buildTestServer,
  fakePushSender,
  JWT_SECRET,
  memoryNotifications,
  memoryPushSubscriptions,
} from './fakes.ts';

const CUSTOMER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUSTOMER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  expirationTime: null,
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

async function bearer(role: Role = CUSTOMER_ROLE, id = CUSTOMER_A) {
  const { token } = await signAccessToken({ id, name: 'Cliente', role }, { secret: JWT_SECRET, expiresInSeconds: 3600 });
  return `Bearer ${token}`;
}

describe('POST /push/subscribe', () => {
  it('stores the subscription for the token’s Cliente with the user agent', async () => {
    const pushSubscriptions = memoryPushSubscriptions();
    const server = buildTestServer({ pushSubscriptions });
    const res = await server.inject({
      method: 'POST',
      url: '/push/subscribe',
      headers: { authorization: await bearer(), 'user-agent': 'Mozilla/5.0 (iPhone)' },
      payload: { ...SUBSCRIPTION, customerId: CUSTOMER_B },
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.payload)).toEqual({ subscribed: true });
    expect(pushSubscriptions.rows).toEqual([
      expect.objectContaining({
        customerId: CUSTOMER_A,
        endpoint: SUBSCRIPTION.endpoint,
        p256dh: SUBSCRIPTION.keys.p256dh,
        auth: SUBSCRIPTION.keys.auth,
        userAgent: 'Mozilla/5.0 (iPhone)',
      }),
    ]);
  });

  it('re-subscribing the same device keeps one row and moves it to the new Cliente', async () => {
    const pushSubscriptions = memoryPushSubscriptions();
    const server = buildTestServer({ pushSubscriptions });
    for (const id of [CUSTOMER_A, CUSTOMER_B]) {
      const res = await server.inject({
        method: 'POST',
        url: '/push/subscribe',
        headers: { authorization: await bearer(CUSTOMER_ROLE, id) },
        payload: SUBSCRIPTION,
      });
      expect(res.statusCode).toBe(200);
    }
    expect(pushSubscriptions.rows).toHaveLength(1);
    expect(pushSubscriptions.rows[0]!.customerId).toBe(CUSTOMER_B);
  });

  it('requires a Cliente session (401 without token, 403 for the Administrador)', async () => {
    const server = buildTestServer();
    const none = await server.inject({ method: 'POST', url: '/push/subscribe', payload: {} });
    expect(none.statusCode).toBe(401);
    const admin = await server.inject({
      method: 'POST',
      url: '/push/subscribe',
      headers: { authorization: await bearer(ADMIN_ROLE, 'admin-1') },
      payload: SUBSCRIPTION,
    });
    expect(admin.statusCode).toBe(403);
  });

  it.each([
    ['no payload', undefined],
    ['http endpoint', { ...SUBSCRIPTION, endpoint: 'http://push.example.com/x' }],
    ['missing keys', { endpoint: SUBSCRIPTION.endpoint }],
    ['missing auth', { ...SUBSCRIPTION, keys: { p256dh: SUBSCRIPTION.keys.p256dh } }],
    ['non-base64url key', { ...SUBSCRIPTION, keys: { ...SUBSCRIPTION.keys, p256dh: 'not base64!' } }],
  ])('rejects %s with 400', async (_name, payload) => {
    const pushSubscriptions = memoryPushSubscriptions();
    const res = await buildTestServer({ pushSubscriptions }).inject({
      method: 'POST',
      url: '/push/subscribe',
      headers: { authorization: await bearer() },
      payload,
    });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.payload).message).toBe('La suscripción de notificaciones no es válida');
    expect(pushSubscriptions.rows).toHaveLength(0);
  });
});

describe('POST /push/unsubscribe', () => {
  it('deletes only the token’s Cliente’s subscription', async () => {
    const pushSubscriptions = memoryPushSubscriptions();
    await pushSubscriptions.save(CUSTOMER_B, {
      endpoint: SUBSCRIPTION.endpoint,
      p256dh: 'k',
      auth: 'a',
      userAgent: null,
    });
    const server = buildTestServer({ pushSubscriptions });
    const unsubscribe = async (id: string) =>
      server.inject({
        method: 'POST',
        url: '/push/unsubscribe',
        headers: { authorization: await bearer(CUSTOMER_ROLE, id) },
        payload: { endpoint: SUBSCRIPTION.endpoint },
      });

    const other = await unsubscribe(CUSTOMER_A);
    expect(JSON.parse(other.payload)).toEqual({ unsubscribed: false });
    expect(pushSubscriptions.rows).toHaveLength(1);

    const own = await unsubscribe(CUSTOMER_B);
    expect(own.statusCode).toBe(200);
    expect(JSON.parse(own.payload)).toEqual({ unsubscribed: true });
    expect(pushSubscriptions.rows).toHaveLength(0);
  });

  it('requires a Cliente session and a valid endpoint', async () => {
    const server = buildTestServer();
    expect((await server.inject({ method: 'POST', url: '/push/unsubscribe', payload: {} })).statusCode).toBe(401);
    const bad = await server.inject({
      method: 'POST',
      url: '/push/unsubscribe',
      headers: { authorization: await bearer() },
      payload: { endpoint: 'nope' },
    });
    expect(bad.statusCode).toBe(400);
  });
});

const DUE_TODAY: NotificationInput = {
  kind: 'due_today',
  referenceDate: '2026-12-01',
  title: 'Tu Pago vence hoy',
  body: 'Tu Modalidad vence hoy, 1 de diciembre.',
  url: '/cliente/',
};

function setup(responses: Parameters<typeof fakePushSender>[0] = {}) {
  const subscriptions = memoryPushSubscriptions();
  const notifications = memoryNotifications([CUSTOMER_A, CUSTOMER_B]);
  const sender = fakePushSender(responses);
  const logs: string[] = [];
  const notifier = createNotifier({ notifications, subscriptions, sender, log: (m) => logs.push(m) });
  const subscribe = (customerId: string, endpoint: string) =>
    subscriptions.save(customerId, { endpoint, p256dh: 'k', auth: 'a', userAgent: null });
  return { subscriptions, notifications, sender, notifier, logs, subscribe };
}

describe('notifyCustomer', () => {
  it('stores the Notificación and pushes it to every device of the Cliente', async () => {
    const { notifier, notifications, sender, subscriptions, subscribe } = setup();
    await subscribe(CUSTOMER_A, 'https://push.example/phone');
    await subscribe(CUSTOMER_A, 'https://push.example/laptop');
    await subscribe(CUSTOMER_B, 'https://push.example/other');

    const result = await notifier.notifyCustomer(CUSTOMER_A, DUE_TODAY);

    expect(result).toEqual({ status: 'sent', notificationId: 'notification-1', delivered: 2, failed: 0, removed: 0 });
    expect(sender.sent.map((s) => s.endpoint).sort()).toEqual(['https://push.example/laptop', 'https://push.example/phone']);
    expect(sender.sent[0]!.payload).toEqual({
      title: DUE_TODAY.title,
      body: DUE_TODAY.body,
      url: '/cliente/',
      tag: 'due_today:2026-12-01:',
    });
    expect(notifications.rows).toEqual([expect.objectContaining({ customerId: CUSTOMER_A, sentCount: 2 })]);
    expect(subscriptions.rows.filter((r) => r.lastSuccessAt).map((r) => r.customerId)).toEqual([CUSTOMER_A, CUSTOMER_A]);
  });

  it('does not send the same Notificación twice (already_sent)', async () => {
    const { notifier, sender, notifications, subscribe } = setup();
    await subscribe(CUSTOMER_A, 'https://push.example/phone');
    await notifier.notifyCustomer(CUSTOMER_A, DUE_TODAY);

    expect(await notifier.notifyCustomer(CUSTOMER_A, { ...DUE_TODAY, title: 'Otro título' })).toEqual({
      status: 'already_sent',
    });
    expect(sender.sent).toHaveLength(1);
    expect(notifications.rows).toHaveLength(1);

    // Another date, kind or reference is a different Notificación.
    expect((await notifier.notifyCustomer(CUSTOMER_A, { ...DUE_TODAY, referenceDate: '2027-01-01' })).status).toBe('sent');
    expect((await notifier.notifyCustomer(CUSTOMER_A, { ...DUE_TODAY, kind: 'due_soon' })).status).toBe('sent');
    expect(
      (await notifier.notifyCustomer(CUSTOMER_A, { ...DUE_TODAY, referenceId: '11111111-1111-4111-8111-111111111111' }))
        .status,
    ).toBe('sent');
  });

  it('deletes subscriptions the push service answers 404/410 and keeps failing ones', async () => {
    const { notifier, subscriptions, notifications, logs, subscribe } = setup({
      'https://push.example/gone': { status: 'gone' },
      'https://push.example/flaky': { status: 'failed', error: 'HTTP 500: boom' },
    });
    await subscribe(CUSTOMER_A, 'https://push.example/gone');
    await subscribe(CUSTOMER_A, 'https://push.example/flaky');
    await subscribe(CUSTOMER_A, 'https://push.example/ok');

    const result = await notifier.notifyCustomer(CUSTOMER_A, DUE_TODAY);

    expect(result).toMatchObject({ status: 'sent', delivered: 1, failed: 1, removed: 1 });
    expect(subscriptions.rows.map((r) => r.endpoint)).toEqual(['https://push.example/flaky', 'https://push.example/ok']);
    expect(notifications.rows[0]!.sentCount).toBe(1);
    expect(logs).toEqual([expect.stringContaining('HTTP 500: boom')]);
  });

  it('keeps the Notificación in the history when the Cliente has no devices', async () => {
    const { notifier, notifications, sender } = setup();
    expect(await notifier.notifyCustomer(CUSTOMER_A, DUE_TODAY)).toMatchObject({ status: 'sent', delivered: 0 });
    expect(sender.sent).toHaveLength(0);
    expect(notifications.rows).toEqual([expect.objectContaining({ sentCount: 0 })]);
  });

  it('without VAPID keys stores the Notificación and only logs (no push)', async () => {
    const subscriptions = memoryPushSubscriptions();
    const notifications = memoryNotifications();
    await subscriptions.save(CUSTOMER_A, { endpoint: 'https://push.example/phone', p256dh: 'k', auth: 'a', userAgent: null });
    const logs: string[] = [];
    const notifier = createNotifier({ notifications, subscriptions, sender: null, log: (m) => logs.push(m) });

    expect(await notifier.notifyCustomer(CUSTOMER_A, DUE_TODAY)).toMatchObject({ status: 'sent', delivered: 0 });
    expect(notifications.rows).toHaveLength(1);
    expect(subscriptions.rows).toHaveLength(1);
    expect(logs).toEqual([expect.stringMatching(/push deshabilitado/)]);
  });
});

describe('notifyAllCustomers', () => {
  const SPECIAL_DAY: NotificationInput = {
    kind: 'special_day',
    referenceDate: '2026-12-25',
    referenceId: '22222222-2222-4222-8222-222222222222',
    title: 'Horario especial mañana',
    body: 'Navidad: el Gimnasio está cerrado.',
    url: '/cliente/',
  };

  it('notifies every Cliente once, also when called again (retry)', async () => {
    const { notifier, sender, notifications, subscribe } = setup();
    await subscribe(CUSTOMER_A, 'https://push.example/a');
    await subscribe(CUSTOMER_B, 'https://push.example/b');

    expect(await notifier.notifyAllCustomers(SPECIAL_DAY)).toEqual({ sent: 2, alreadySent: 0, errors: 0 });
    expect(await notifier.notifyAllCustomers(SPECIAL_DAY)).toEqual({ sent: 0, alreadySent: 2, errors: 0 });
    expect(sender.sent).toHaveLength(2);
    expect(notifications.rows.map((r) => r.customerId).sort()).toEqual([CUSTOMER_A, CUSTOMER_B]);
  });

  it('counts a failing Cliente as an error and keeps going', async () => {
    const { notifications, subscriptions, sender } = setup();
    const insertOnce = notifications.insertOnce;
    notifications.insertOnce = async (customerId, n) => {
      if (customerId === CUSTOMER_A) throw new Error('Hasura caído');
      return insertOnce(customerId, n);
    };
    const logs: string[] = [];
    const notifier = createNotifier({ notifications, subscriptions, sender, log: (m) => logs.push(m) });

    expect(await notifier.notifyAllCustomers(SPECIAL_DAY)).toEqual({ sent: 1, alreadySent: 0, errors: 1 });
    expect(logs).toEqual([expect.stringContaining('Hasura caído')]);
  });
});

describe('VAPID config', () => {
  const base = {
    JWT_SECRET,
    CORS_ORIGIN: 'http://localhost:3000',
    HASURA_GRAPHQL_URL: 'http://hasura:8080/v1/graphql',
    HASURA_ADMIN_SECRET: 's',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'p',
  };

  it('is null (push disabled) when any key is missing or empty', () => {
    expect(loadConfig(base).vapid).toBeNull();
    expect(loadConfig({ ...base, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: 'mailto:a@b.c' }).vapid).toBeNull();
  });

  it('reads the three keys and validates the subject', () => {
    const env = { ...base, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:a@b.c' };
    expect(loadConfig(env).vapid).toEqual({ publicKey: 'pub', privateKey: 'priv', subject: 'mailto:a@b.c' });
    expect(() => loadConfig({ ...env, VAPID_SUBJECT: 'a@b.c' })).toThrow(/VAPID_SUBJECT/);
  });
});
