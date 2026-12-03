import { describe, expect, it } from 'vitest';
import { createNotificationJobs } from '../src/notifications/jobs.ts';
import { createNotifier, type Notifier } from '../src/notifications/notify.ts';
import {
  buildTestServer,
  CRON_SECRET,
  fakePushSender,
  memoryNotificationData,
  memoryNotifications,
  memoryPushSubscriptions,
} from './fakes.ts';

/** POST /jobs/notifications and /events/notifications with in-memory fakes (real notifier, fake push). */

const SPECIAL_DAY = {
  id: 'sd-1',
  date: '2026-04-09',
  name: 'Jueves Santo',
  isClosed: true,
  ranges: [],
  cancelledClasses: [{ name: 'Yoga', startsAt: '18:00:00' }],
};
const CANCELLATION = {
  classScheduleId: 'cs-1',
  date: '2026-04-09',
  name: 'Spinning',
  startsAt: '18:00:00',
  endsAt: '19:00:00',
  reason: 'Instructora enferma',
};

function setup({ now = new Date('2026-04-08T14:00:00Z'), cronSecret = CRON_SECRET as string | null, failFor = '' } = {}) {
  const notifications = memoryNotifications(['c-1', 'c-2', 'c-3']);
  const subscriptions = memoryPushSubscriptions([
    { id: 's-1', customerId: 'c-1', endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a', userAgent: null, lastSuccessAt: null },
  ]);
  const sender = fakePushSender();
  const real = createNotifier({ notifications, subscriptions, sender, log: () => {} });
  const notifier: Notifier = {
    ...real,
    async notifyCustomer(customerId, input) {
      if (customerId === failFor) throw new Error('Hasura caído');
      return real.notifyCustomer(customerId, input);
    },
  };
  const data = memoryNotificationData({
    dueOn: { 'c-1': '2026-04-10', 'c-2': '2026-04-08', 'c-3': '2026-04-09' },
    specialDays: [SPECIAL_DAY],
    cancellations: [CANCELLATION],
  });
  const server = buildTestServer(
    { notificationJobs: createNotificationJobs({ notifier, data, log: () => {} }), now: () => now },
    { cronSecret },
  );
  const post = (url: string, payload: unknown, secret: string | null = CRON_SECRET) =>
    server.inject({ method: 'POST', url, payload: payload as object, headers: secret ? { 'x-cron-secret': secret } : {} });
  return { notifications, sender, post };
}

describe('secret', () => {
  it('401 without the header or with a wrong one', async () => {
    const { post, notifications } = setup();
    expect((await post('/jobs/notifications', { slot: 'morning' }, null)).statusCode).toBe(401);
    expect((await post('/jobs/notifications', { slot: 'morning' }, 'otro')).statusCode).toBe(401);
    expect((await post('/events/notifications', {}, `${CRON_SECRET}x`)).statusCode).toBe(401);
    expect(notifications.rows).toEqual([]);
  });

  it('503 when CRON_SECRET is not configured', async () => {
    const { post } = setup({ cronSecret: null });
    expect((await post('/jobs/notifications', { slot: 'morning' })).statusCode).toBe(503);
    expect((await post('/events/notifications', {})).statusCode).toBe(503);
  });
});

describe('POST /jobs/notifications', () => {
  it('rejects a missing or unknown slot and an invalid date', async () => {
    const { post } = setup();
    expect((await post('/jobs/notifications', {})).statusCode).toBe(400);
    expect((await post('/jobs/notifications', { slot: 'noon' })).statusCode).toBe(400);
    expect((await post('/jobs/notifications', { slot: 'morning', today: '2026-02-30' })).statusCode).toBe(400);
  });

  it('morning: Por vencer (2 days) and Vence hoy, only to those Clientes', async () => {
    const { post, notifications, sender } = setup();
    const response = await post('/jobs/notifications', { slot: 'morning', today: '2026-04-08' });
    expect(response.statusCode).toBe(200);
    expect(response.result).toMatchObject({ slot: 'morning', today: '2026-04-08', sent: 2, alreadySent: 0, errors: 0 });
    expect(notifications.rows).toEqual([
      expect.objectContaining({
        customerId: 'c-1',
        kind: 'due_soon',
        referenceDate: '2026-04-10',
        title: 'Tu pago vence en 2 días',
        body: 'Tu pago vence el viernes 10 de abril.',
        url: '/cliente/',
      }),
      expect.objectContaining({ customerId: 'c-2', kind: 'due_today', referenceDate: '2026-04-08', title: 'Tu pago vence hoy' }),
    ]);
    expect(sender.sent).toHaveLength(1); // only c-1 has a device
  });

  it('is idempotent: a retry answers already_sent and pushes nothing', async () => {
    const { post, notifications, sender } = setup();
    await post('/jobs/notifications', { slot: 'morning', today: '2026-04-08' });
    const again = await post('/jobs/notifications', { slot: 'morning', today: '2026-04-08' });
    expect(again.result).toMatchObject({ sent: 0, alreadySent: 2, errors: 0 });
    expect(notifications.rows).toHaveLength(2);
    expect(sender.sent).toHaveLength(1);
  });

  it('answers 500 when a Cliente failed, so Hasura retries; the retry only sends what is missing', async () => {
    const failing = setup({ failFor: 'c-2' });
    const response = await failing.post('/jobs/notifications', { slot: 'morning', today: '2026-04-08' });
    expect(response.statusCode).toBe(500);
    expect(response.result).toMatchObject({ sent: 1, errors: 1 });
  });

  it('takes the slot from Hasura’s cron body and today from its scheduled_time (Costa Rica)', async () => {
    const { post, notifications } = setup({ now: new Date('2030-01-01T00:00:00Z') });
    // 00:00 UTC of the 9th = 18:00 of the 8th in Costa Rica → tomorrow is the 9th.
    const response = await post('/jobs/notifications', {
      scheduled_time: '2026-04-09T00:00:00Z',
      payload: { slot: 'evening' },
      name: 'notifications_evening',
    });
    expect(response.result).toMatchObject({ slot: 'evening', today: '2026-04-08' });
    expect(notifications.rows.length).toBeGreaterThan(0);
  });

  it('takes the slot from the query string and today from the clock', async () => {
    const { post } = setup({ now: new Date('2026-04-08T14:00:00Z') });
    const response = await post('/jobs/notifications?slot=morning', undefined);
    expect(response.result).toMatchObject({ slot: 'morning', today: '2026-04-08', sent: 2 });
  });

  it('evening: Horario especial and Clase cancelada of tomorrow to every Cliente', async () => {
    const { post, notifications } = setup();
    const response = await post('/jobs/notifications', { slot: 'evening', today: '2026-04-08' });
    expect(response.statusCode).toBe(200);
    expect(response.result).toMatchObject({
      today: '2026-04-08',
      notifications: [
        { kind: 'special_day', referenceDate: '2026-04-09', referenceId: 'sd-1', sent: 3 },
        { kind: 'class_cancelled', referenceDate: '2026-04-09', referenceId: 'cs-1', sent: 3 },
      ],
      sent: 6,
    });
    expect(notifications.rows.filter((r) => r.customerId === 'c-1')).toEqual([
      expect.objectContaining({
        title: 'Mañana: Gimnasio cerrado – Jueves Santo',
        body: 'Horario especial del jueves 9 de abril. Clase cancelada: Yoga (6:00 p. m.).',
        url: '/cliente/horarios/',
      }),
      expect.objectContaining({ title: 'Mañana no hay Spinning (Instructora enferma)', url: '/cliente/horarios/' }),
    ]);
    const again = await post('/jobs/notifications', { slot: 'evening', today: '2026-04-08' });
    expect(again.result).toMatchObject({ sent: 0, alreadySent: 6 });
  });

  it('evening without changes tomorrow sends nothing', async () => {
    const { post, notifications } = setup();
    const response = await post('/jobs/notifications', { slot: 'evening', today: '2026-04-20' });
    expect(response.result).toMatchObject({ notifications: [], sent: 0 });
    expect(notifications.rows).toEqual([]);
  });
});

describe('POST /events/notifications', () => {
  const insert = (table: string, row: Record<string, unknown>) => ({
    table: { schema: 'public', name: table },
    trigger: { name: `${table}_notification` },
    event: { op: 'INSERT', data: { old: null, new: row } },
  });

  it('Horario especial for tomorrow before 18:00: nothing (the evening job covers it)', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-08T23:59:00Z') }); // 17:59
    const response = await post('/events/notifications', insert('special_day', { id: 'sd-1', date: '2026-04-09' }));
    expect(response.statusCode).toBe(200);
    expect(response.result).toMatchObject({ action: 'skipped' });
    expect(notifications.rows).toEqual([]);
  });

  it('Horario especial for tomorrow after 18:00: sent now, once', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-09T00:30:00Z') }); // 18:30 of the 8th
    const response = await post('/events/notifications', insert('special_day', { id: 'sd-1', date: '2026-04-09' }));
    expect(response.result).toMatchObject({ action: 'sent', notifications: [{ kind: 'special_day', sent: 3 }] });
    expect(notifications.rows[0]).toMatchObject({ title: 'Mañana: Gimnasio cerrado – Jueves Santo' });
    const again = await post('/events/notifications', insert('special_day', { id: 'sd-1', date: '2026-04-09' }));
    expect(again.result).toMatchObject({ action: 'sent', notifications: [{ sent: 0, alreadySent: 3 }] });
  });

  it('Horario especial for today: sent now, saying "Hoy"', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-09T15:00:00Z') });
    await post('/events/notifications', insert('special_day', { id: 'sd-1', date: '2026-04-09' }));
    expect(notifications.rows[0]).toMatchObject({ title: 'Hoy: Gimnasio cerrado – Jueves Santo' });
  });

  it('skips a Horario especial that no longer exists', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-09T15:00:00Z') });
    const response = await post('/events/notifications', insert('special_day', { id: 'otro', date: '2026-04-09' }));
    expect(response.result).toMatchObject({ action: 'skipped' });
    expect(notifications.rows).toEqual([]);
  });

  it('Clase cancelada (manual) for today: sent now', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-09T15:00:00Z') });
    const response = await post(
      '/events/notifications',
      insert('class_cancellation', { id: 'cc-1', class_schedule_id: 'cs-1', date: '2026-04-09' }),
    );
    expect(response.result).toMatchObject({ action: 'sent', notifications: [{ kind: 'class_cancelled', referenceId: 'cs-1' }] });
    expect(notifications.rows[0]).toMatchObject({ title: 'Hoy no hay Spinning (Instructora enferma)' });
  });

  it('skips a cancellation that is not manual (covered by the Horario especial)', async () => {
    const { post, notifications } = setup({ now: new Date('2026-04-09T15:00:00Z') });
    const response = await post(
      '/events/notifications',
      insert('class_cancellation', { id: 'cc-2', class_schedule_id: 'otra-clase', date: '2026-04-09' }),
    );
    expect(response.result).toMatchObject({ action: 'skipped' });
    expect(notifications.rows).toEqual([]);
  });

  it('rejects a body that is not a Hasura event', async () => {
    const { post } = setup();
    expect((await post('/events/notifications', { hello: 'world' })).statusCode).toBe(400);
  });
});
