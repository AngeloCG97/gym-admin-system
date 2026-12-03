import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../helpers/env.ts';
import {
  insertClassSchedule,
  insertCustomer,
  insertGymClass,
  insertPlan,
  insertSpecialDay,
  registerPayment,
} from '../helpers/fixtures.ts';

/**
 * T13 end to end: Hapi's /jobs/notifications with a fixed `today` against real data, and Hasura's event trigger on
 * `special_day` → Hapi /events/notifications. Fixtures are committed (Hapi reads them through Hasura) and removed in
 * afterAll. Dates of the jobs are in 2025 (a Pago cannot be in the future) and every assertion is about this file's Clientes.
 */

const pool = new pg.Pool({ connectionString: env.databaseUrl, max: 2 });
let db: pg.PoolClient;

const TODAY = '2025-04-07'; // lunes
const TOMORROW = '2025-04-08'; // martes (ISO weekday 2)

const customers: string[] = [];
const specialDays: string[] = [];
const classes: string[] = [];
let planId: string;
let manualScheduleId: string;

interface NotificationRow {
  customer_id: string;
  kind: string;
  reference_date: string;
  reference_id: string | null;
  title: string;
  body: string;
  url: string;
}

function job(body: unknown, secret: string | null = env.cronSecret) {
  return fetch(`${env.apiUrl}/jobs/notifications`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret ? { 'x-cron-secret': secret } : {}) },
    body: JSON.stringify(body),
  });
}

async function notificationsOf(customerId: string, where = 'true', params: unknown[] = []) {
  const { rows } = await db.query<NotificationRow>(
    `SELECT customer_id, kind, reference_date::text, reference_id, title, body, url
     FROM notification WHERE customer_id = $1 AND ${where} ORDER BY kind, reference_date`,
    [customerId, ...params],
  );
  return rows;
}

/** Today in Costa Rica (the event trigger's rule uses it). */
function costaRicaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date());
}

beforeAll(async () => {
  db = await pool.connect();
  planId = await insertPlan(db, { days: 30 });
  for (const phone of ['71301301', '71301302', '71301303']) customers.push(await insertCustomer(db, { phone }));
  // Vencimiento = Fecha de pago + 30 días.
  await registerPayment(db, { customerId: customers[0]!, planId, paidOn: '2025-03-10' }); // vence 2025-04-09 → Por vencer
  await registerPayment(db, { customerId: customers[1]!, planId, paidOn: '2025-03-08' }); // vence 2025-04-07 → Vence hoy
  await registerPayment(db, { customerId: customers[2]!, planId, paidOn: '2025-03-12' }); // vence 2025-04-11 → nada

  // Tomorrow: a Horario especial 6:00–12:00; Funcional 8:00 fits but is cancelled by hand; Spinning 18:00 is
  // cancelled automatically (goes in the Horario especial's Notificación).
  await db.query('BEGIN');
  specialDays.push(await insertSpecialDay(db, { date: TOMORROW, name: 'Feriado T13', ranges: [['06:00', '12:00']] }));
  await db.query('COMMIT');
  const funcional = await insertGymClass(db, { name: 'Funcional T13' });
  const spinning = await insertGymClass(db, { name: 'Spinning T13' });
  classes.push(funcional, spinning);
  manualScheduleId = await insertClassSchedule(db, { classId: funcional, weekday: 2, startsAt: '08:00', endsAt: '09:00' });
  await insertClassSchedule(db, { classId: spinning, weekday: 2, startsAt: '18:00', endsAt: '19:00' });
  await db.query(`INSERT INTO class_cancellation (class_schedule_id, date, reason) VALUES ($1, $2, 'Instructor enfermo')`, [
    manualScheduleId,
    TOMORROW,
  ]);
});

afterAll(async () => {
  await db.query('DELETE FROM notification WHERE reference_id = ANY($1::uuid[])', [specialDays]);
  await db.query('DELETE FROM special_day WHERE id = ANY($1::uuid[])', [specialDays]);
  await db.query('DELETE FROM gym_class WHERE id = ANY($1::uuid[])', [classes]);
  await db.query('DELETE FROM payment WHERE customer_id = ANY($1::uuid[])', [customers]);
  await db.query('DELETE FROM customer WHERE id = ANY($1::uuid[])', [customers]);
  await db.query('DELETE FROM plan WHERE id = $1', [planId]);
  db.release();
  await pool.end();
});

describe('POST /jobs/notifications', () => {
  it('requires the cron secret', async () => {
    expect((await job({ slot: 'morning', today: TODAY }, null)).status).toBe(401);
    expect((await job({ slot: 'morning', today: TODAY }, 'otro-secreto')).status).toBe(401);
  });

  it('morning: Por vencer and Vence hoy, stored once', async () => {
    const response = await job({ slot: 'morning', today: TODAY });
    expect(response.status).toBe(200);
    const result = (await response.json()) as { sent: number; errors: number };
    expect(result).toMatchObject({ errors: 0 });
    expect(result.sent).toBeGreaterThanOrEqual(2);

    expect(await notificationsOf(customers[0]!)).toEqual([
      {
        customer_id: customers[0],
        kind: 'due_soon',
        reference_date: '2025-04-09',
        reference_id: null,
        title: 'Tu pago vence en 2 días',
        body: 'Tu pago vence el miércoles 9 de abril.',
        url: '/cliente/',
      },
    ]);
    expect(await notificationsOf(customers[1]!)).toEqual([
      expect.objectContaining({ kind: 'due_today', reference_date: '2025-04-07', title: 'Tu pago vence hoy' }),
    ]);
    expect(await notificationsOf(customers[2]!)).toEqual([]);

    const retry = (await (await job({ slot: 'morning', today: TODAY })).json()) as { sent: number; alreadySent: number };
    expect(retry.sent).toBe(0);
    expect(retry.alreadySent).toBeGreaterThanOrEqual(2);
    expect(await notificationsOf(customers[0]!)).toHaveLength(1);
  });

  it('evening: Horario especial (with its automatic cancellations) and manual Clase cancelada of tomorrow', async () => {
    const response = await job({ slot: 'evening', today: TODAY });
    expect(response.status).toBe(200);
    const rows = await notificationsOf(customers[2]!, `reference_date = $2`, [TOMORROW]);
    expect(rows).toEqual([
      expect.objectContaining({
        kind: 'class_cancelled',
        reference_id: manualScheduleId,
        title: 'Mañana no hay Funcional T13 (Instructor enfermo)',
        body: 'La Clase de Funcional T13 del martes 8 de abril (8:00 a. m. – 9:00 a. m.) se canceló.',
        url: '/cliente/horarios/',
      }),
      expect.objectContaining({
        kind: 'special_day',
        reference_id: specialDays[0],
        title: 'Mañana abrimos de 6:00 a. m. a 12:00 p. m. – Feriado T13',
        body: 'Horario especial del martes 8 de abril. Clase cancelada: Spinning T13 (6:00 p. m.).',
        url: '/cliente/horarios/',
      }),
    ]);
    const retry = (await (await job({ slot: 'evening', today: TODAY })).json()) as { sent: number };
    expect(retry.sent).toBe(0);
  });
});

describe('event trigger on special_day', () => {
  async function waitForDelivery(specialDayId: string) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const { rows } = await db.query<{ delivered: boolean; error: boolean }>(
        `SELECT delivered, error FROM hdb_catalog.event_log
         WHERE trigger_name = 'special_day_notification' AND payload -> 'data' -> 'new' ->> 'id' = $1`,
        [specialDayId],
      );
      if (rows[0]?.delivered || rows[0]?.error) return rows[0];
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Hasura did not deliver the event');
  }

  it('a Horario especial for today is notified right away', async () => {
    const today = costaRicaToday();
    await db.query('BEGIN');
    const id = await insertSpecialDay(db, { date: today, name: 'Cierre T13' });
    await db.query('COMMIT');
    specialDays.push(id);

    expect(await waitForDelivery(id)).toEqual({ delivered: true, error: false });
    expect(await notificationsOf(customers[0]!, `reference_id = $2`, [id])).toEqual([
      expect.objectContaining({ kind: 'special_day', reference_date: today, title: 'Hoy: Gimnasio cerrado – Cierre T13' }),
    ]);
  });

  it('a Horario especial far ahead is left to the evening job', async () => {
    await db.query('BEGIN');
    const id = await insertSpecialDay(db, { date: '2099-05-20', name: 'Lejano T13' });
    await db.query('COMMIT');
    specialDays.push(id);

    expect(await waitForDelivery(id)).toEqual({ delivered: true, error: false });
    expect(await notificationsOf(customers[0]!, `reference_id = $2`, [id])).toEqual([]);
  });
});
