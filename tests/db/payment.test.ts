import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { env } from '../helpers/env.ts';
import { insertCustomer, insertPlan, registerPayment } from '../helpers/fixtures.ts';

/**
 * Pago (`payment`) and the Regla del Vencimiento (CONTEXT.md, docs/plan.md), straight against Postgres.
 * Scenario of CONTEXT.md: Ana pays a Mensual (30 days) and her Vencimiento is 10 March 2026.
 */

type Db = pg.PoolClient;

/** Ana with a Mensual (30 days, ₡20 000) and a first Pago on 8 Feb → Vencimiento 10 Mar. */
async function ana(db: Db) {
  const customerId = await insertCustomer(db, { name: 'Ana' });
  const planId = await insertPlan(db, { name: 'Mensual', days: 30, price: 20000 });
  const first = await registerPayment(db, { customerId, planId, paidOn: '2026-02-08' });
  expect(first).toMatchObject({ starts_on: '2026-02-08', due_on: '2026-03-10' });
  const pay = (paidOn: string, amount?: number) => registerPayment(db, { customerId, planId, paidOn, amount });
  return { customerId, planId, first, pay };
}

async function chain(db: Db, customerId: string) {
  const { rows } = await db.query<{ paid_on: string; starts_on: string; due_on: string }>(
    `SELECT paid_on::text, starts_on::text, due_on::text FROM payment WHERE customer_id = $1
     ORDER BY paid_on, created_at, id`,
    [customerId],
  );
  return rows;
}

async function removePayment(db: Db, id: string) {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM remove_payment($1)', [id]);
  return rows;
}

async function statusOn(db: Db, customerId: string, today: string) {
  const { rows: [row] } = await db.query<{ due_on: string | null; days_left: number | null; status: string }>(
    'SELECT due_on::text, days_left, status FROM payment_status_on($1, $2::date)',
    [customerId, today],
  );
  return row!;
}

describe('register_payment: Regla del Vencimiento (CONTEXT.md)', () => {
  it('first Pago starts on its Fecha de pago', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db, { days: 30 });
      const payment = await registerPayment(db, { customerId, planId, paidOn: '2026-03-10' });
      expect(payment).toMatchObject({ paid_on: '2026-03-10', starts_on: '2026-03-10', due_on: '2026-04-09', days: 30 });
    }));

  it('pays late (15 Mar): counts from the Fecha de pago → 14 Apr', () =>
    withRollback(async (db) => {
      const { pay } = await ana(db);
      expect(await pay('2026-03-15')).toMatchObject({ starts_on: '2026-03-15', due_on: '2026-04-14' });
    }));

  it('pays on the Vencimiento (10 Mar) → 9 Apr', () =>
    withRollback(async (db) => {
      const { pay } = await ana(db);
      expect(await pay('2026-03-10')).toMatchObject({ starts_on: '2026-03-10', due_on: '2026-04-09' });
    }));

  it('pays early (5 Mar): counts from the previous Vencimiento → 9 Apr', () =>
    withRollback(async (db) => {
      const { pay } = await ana(db);
      expect(await pay('2026-03-05')).toMatchObject({ starts_on: '2026-03-10', due_on: '2026-04-09' });
    }));

  it('two Pagos in advance → 9 May', () =>
    withRollback(async (db) => {
      const { pay } = await ana(db);
      expect(await pay('2026-03-05')).toMatchObject({ due_on: '2026-04-09' });
      expect(await pay('2026-03-05')).toMatchObject({ starts_on: '2026-04-09', due_on: '2026-05-09' });
    }));

  it('copies days and amount: editing the Modalidad does not change Pagos already made', () =>
    withRollback(async (db) => {
      const { customerId, planId, pay } = await ana(db);
      const discounted = await pay('2026-03-10', 15000.5);
      expect(discounted).toMatchObject({ amount: 15000.5, days: 30, plan_id: planId, customer_id: customerId });
      await db.query('UPDATE plan SET days = 15, price = 99999 WHERE id = $1', [planId]);
      const { rows } = await db.query('SELECT days, amount FROM payment WHERE customer_id = $1 ORDER BY paid_on', [customerId]);
      expect(rows).toEqual([
        { days: 30, amount: 20000 },
        { days: 30, amount: 15000.5 },
      ]);
    }));

  it('defaults the amount to the Modalidad price and the Fecha de pago to today in Costa Rica', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db, { days: 7, price: 6000 });
      const payment = await registerPayment(db, { customerId, planId });
      const { rows: [today] } = await db.query<{ today: string }>(
        `SELECT (now() AT TIME ZONE 'America/Costa_Rica')::date::text AS today`,
      );
      expect(payment).toMatchObject({ paid_on: today!.today, starts_on: today!.today, amount: 6000, days: 7 });
    }));

  it('a free Pago (amount 0) is allowed', () =>
    withRollback(async (db) => {
      const { pay } = await ana(db);
      expect(await pay('2026-03-10', 0)).toMatchObject({ amount: 0 });
    }));

  it('a Pago with a Fecha de pago before others recalculates the whole chain in Fecha de pago order', () =>
    withRollback(async (db) => {
      const { customerId, pay } = await ana(db);
      await pay('2026-03-15'); // 15 Mar → 14 Apr
      const backdated = await pay('2026-03-01'); // goes between 8 Feb and 15 Mar
      expect(backdated).toMatchObject({ starts_on: '2026-03-10', due_on: '2026-04-09' });
      expect(await chain(db, customerId)).toEqual([
        { paid_on: '2026-02-08', starts_on: '2026-02-08', due_on: '2026-03-10' },
        { paid_on: '2026-03-01', starts_on: '2026-03-10', due_on: '2026-04-09' },
        { paid_on: '2026-03-15', starts_on: '2026-04-09', due_on: '2026-05-09' },
      ]);
    }));

  it('Pagos with the same Fecha de pago keep their registration order', () =>
    withRollback(async (db) => {
      const { customerId, pay } = await ana(db);
      const a = await pay('2026-03-05');
      const b = await pay('2026-03-05');
      expect([a.due_on, b.due_on]).toEqual(['2026-04-09', '2026-05-09']);
      expect((await chain(db, customerId)).map((p) => p.due_on)).toEqual(['2026-03-10', '2026-04-09', '2026-05-09']);
    }));

  it('chains of different Clientes are independent', () =>
    withRollback(async (db) => {
      const { planId } = await ana(db);
      const other = await insertCustomer(db, { name: 'Beto' });
      expect(await registerPayment(db, { customerId: other, planId, paidOn: '2026-03-01' })).toMatchObject({
        starts_on: '2026-03-01',
        due_on: '2026-03-31',
      });
    }));
});

describe('register_payment: errors (22023 with a Spanish message)', () => {
  it('rejects a Fecha de pago after today', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db);
      await expect(registerPayment(db, { customerId, planId, paidOn: '2999-01-01' })).rejects.toMatchObject({
        code: '22023',
        message: 'La Fecha de pago no puede ser posterior a hoy',
      });
    }));

  it('rejects a negative amount', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db);
      await expect(registerPayment(db, { customerId, planId, paidOn: '2026-03-01', amount: -1 })).rejects.toMatchObject({
        code: '22023',
        message: 'El monto no es válido',
      });
    }));

  it('rejects more than 2 decimals', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db);
      await expect(registerPayment(db, { customerId, planId, paidOn: '2026-03-01', amount: 1.005 })).rejects.toMatchObject({
        code: '22023',
      });
    }));

  it('rejects an unknown Cliente', () =>
    withRollback(async (db) => {
      const planId = await insertPlan(db);
      await expect(registerPayment(db, { customerId: crypto.randomUUID(), planId })).rejects.toMatchObject({
        code: '22023',
        message: 'El Cliente no existe',
      });
    }));

  it('rejects an unknown Modalidad', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      await expect(registerPayment(db, { customerId, planId: crypto.randomUUID() })).rejects.toMatchObject({
        code: '22023',
        message: 'La Modalidad no existe',
      });
    }));
});

describe('remove_payment', () => {
  it('deleting an intermediate Pago recalculates the later ones', () =>
    withRollback(async (db) => {
      const { customerId, pay } = await ana(db);
      const middle = await pay('2026-03-05'); // → 9 Apr
      await pay('2026-03-06'); // → 9 May
      expect(await removePayment(db, middle.id)).toEqual([{ id: middle.id }]);
      expect(await chain(db, customerId)).toEqual([
        { paid_on: '2026-02-08', starts_on: '2026-02-08', due_on: '2026-03-10' },
        { paid_on: '2026-03-06', starts_on: '2026-03-10', due_on: '2026-04-09' },
      ]);
    }));

  it('deleting the first Pago makes the next one start on its own Fecha de pago', () =>
    withRollback(async (db) => {
      const { customerId, first, pay } = await ana(db);
      await pay('2026-03-05');
      await removePayment(db, first.id);
      expect(await chain(db, customerId)).toEqual([
        { paid_on: '2026-03-05', starts_on: '2026-03-05', due_on: '2026-04-04' },
      ]);
    }));

  it('deleting the only Pago leaves the Cliente Sin pagos', () =>
    withRollback(async (db) => {
      const { customerId, first } = await ana(db);
      await removePayment(db, first.id);
      expect(await statusOn(db, customerId, '2026-03-01')).toEqual({ due_on: null, days_left: null, status: 'no_payments' });
    }));

  it('rejects an unknown Pago', () =>
    withRollback(async (db) => {
      await expect(removePayment(db, crypto.randomUUID())).rejects.toMatchObject({ code: '22023', message: 'El Pago no existe' });
    }));
});

describe('payment table', () => {
  it('a Cliente with Pagos cannot be deleted', () =>
    withRollback(async (db) => {
      const { customerId } = await ana(db);
      await expect(db.query('DELETE FROM customer WHERE id = $1', [customerId])).rejects.toThrow(/payment_customer_id_fkey/);
    }));

  it('a Modalidad with Pagos cannot be deleted', () =>
    withRollback(async (db) => {
      const { planId } = await ana(db);
      await expect(db.query('DELETE FROM plan WHERE id = $1', [planId])).rejects.toThrow(/payment_plan_id_fkey/);
    }));

  it('deleting the Modalidad habitual leaves the Cliente without one', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      const planId = await insertPlan(db);
      await db.query('UPDATE customer SET usual_plan_id = $1 WHERE id = $2', [planId, customerId]);
      await db.query('DELETE FROM plan WHERE id = $1', [planId]);
      const { rows } = await db.query('SELECT usual_plan_id FROM customer WHERE id = $1', [customerId]);
      expect(rows).toEqual([{ usual_plan_id: null }]);
    }));

  it('due_on must be starts_on + days', () =>
    withRollback(async (db) => {
      const { first } = await ana(db);
      await expect(db.query(`UPDATE payment SET due_on = due_on + 1 WHERE id = $1`, [first.id])).rejects.toThrow(
        /payment_due_on_check/,
      );
    }));
});

describe('Estado de pago (payment_status_on / customer_payment_status)', () => {
  // Ana's Vencimiento is 10 Mar 2026.
  it.each([
    ['2026-03-01', 9, 'up_to_date'],
    ['2026-03-07', 3, 'up_to_date'],
    ['2026-03-08', 2, 'due_soon'],
    ['2026-03-09', 1, 'due_soon'], // "Vence mañana"
    ['2026-03-10', 0, 'due_soon'], // "Vence hoy"
    ['2026-03-11', -1, 'overdue'], // "Vencido hace 1 día"
    ['2026-04-10', -31, 'overdue'],
  ])('on %s: days_left %i, %s', (today, daysLeft, status) =>
    withRollback(async (db) => {
      const { customerId } = await ana(db);
      expect(await statusOn(db, customerId, today)).toEqual({ due_on: '2026-03-10', days_left: daysLeft, status });
    }));

  it('uses the last Vencimiento of the chain', () =>
    withRollback(async (db) => {
      const { customerId, pay } = await ana(db);
      await pay('2026-03-05');
      expect(await statusOn(db, customerId, '2026-03-11')).toEqual({ due_on: '2026-04-09', days_left: 29, status: 'up_to_date' });
    }));

  it('a Cliente without Pagos is no_payments', () =>
    withRollback(async (db) => {
      const customerId = await insertCustomer(db);
      expect(await statusOn(db, customerId, '2026-03-01')).toEqual({ due_on: null, days_left: null, status: 'no_payments' });
    }));

  it('the view uses today in Costa Rica and lists every Cliente', () =>
    withRollback(async (db) => {
      const paid = await insertCustomer(db);
      const never = await insertCustomer(db);
      const planId = await insertPlan(db, { days: 30 });
      await registerPayment(db, { customerId: paid, planId });
      const { rows } = await db.query(
        `SELECT customer_id, days_left, status FROM customer_payment_status WHERE customer_id = ANY($1) ORDER BY status DESC`,
        [[paid, never]],
      );
      expect(rows).toEqual([
        { customer_id: paid, days_left: 30, status: 'up_to_date' },
        { customer_id: never, days_left: null, status: 'no_payments' },
      ]);
    }));
});

describe('register_payment concurrency (lock per Cliente)', () => {
  const ids = { customer: '', plan: '' };
  afterAll(async () => {
    const db = new pg.Client({ connectionString: env.databaseUrl });
    await db.connect();
    await db.query('DELETE FROM payment WHERE customer_id = $1', [ids.customer]);
    await db.query('DELETE FROM customer WHERE id = $1', [ids.customer]);
    await db.query('DELETE FROM plan WHERE id = $1', [ids.plan]);
    await db.end();
  });

  it('two simultaneous Pagos of the same Cliente are chained, not computed from the same Vencimiento', async () => {
    const a = new pg.Client({ connectionString: env.databaseUrl });
    const b = new pg.Client({ connectionString: env.databaseUrl });
    await Promise.all([a.connect(), b.connect()]);
    try {
      ids.customer = (
        await a.query<{ id: string }>(`INSERT INTO customer (name, phone, password_hash) VALUES ('Concurrente', '79995001', 'x') RETURNING id`)
      ).rows[0]!.id;
      ids.plan = (
        await a.query<{ id: string }>(`INSERT INTO plan (name, days, price) VALUES ('Concurrente ${Date.now()}', 30, 1000) RETURNING id`)
      ).rows[0]!.id;
      await registerPayment(a, { customerId: ids.customer, planId: ids.plan, paidOn: '2026-02-08' });

      await a.query('BEGIN');
      await b.query('BEGIN');
      const first = await registerPayment(a, { customerId: ids.customer, planId: ids.plan, paidOn: '2026-03-05' });
      // b waits for a's lock on the chain …
      const second = registerPayment(b, { customerId: ids.customer, planId: ids.plan, paidOn: '2026-03-05' });
      await new Promise((resolve) => setTimeout(resolve, 200));
      await a.query('COMMIT');
      // … and then sees a's Pago.
      const secondRow = await second;
      await b.query('COMMIT');

      expect(first.due_on).toBe('2026-04-09');
      expect(secondRow.due_on).toBe('2026-05-09');
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  });
});
