import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { insertCustomer, insertPlan, registerPayment } from '../helpers/fixtures.ts';

/**
 * Ingreso del mes (CONTEXT.md): views `monthly_income` and `monthly_income_by_plan`, straight against Postgres.
 * Uses 2011 so committed rows of other tests (2026, today) never fall in the months checked.
 */

type Db = pg.PoolClient;

async function income(db: Db, month: string) {
  const { rows } = await db.query<{ month: string; payment_count: number; total: number }>(
    'SELECT month::text, payment_count, total FROM monthly_income WHERE month = $1::date',
    [month],
  );
  return rows;
}

async function incomeByPlan(db: Db, month: string) {
  const { rows } = await db.query<{ plan_id: string; plan_name: string; payment_count: number; total: number }>(
    `SELECT plan_id, plan_name, payment_count, total FROM monthly_income_by_plan WHERE month = $1::date
     ORDER BY plan_name`,
    [month],
  );
  return rows;
}

describe('monthly_income / monthly_income_by_plan', () => {
  it('groups Pagos by the month of their Fecha de pago (month = first day)', () =>
    withRollback(async (db) => {
      const planId = await insertPlan(db, { days: 30, price: 20000 });
      const ana = await insertCustomer(db, { name: 'Ana' });
      const luis = await insertCustomer(db, { name: 'Luis' });
      await registerPayment(db, { customerId: ana, planId, paidOn: '2011-03-01' });
      await registerPayment(db, { customerId: luis, planId, paidOn: '2011-03-31' });
      await registerPayment(db, { customerId: ana, planId, paidOn: '2011-04-15' });

      expect(await income(db, '2011-03-01')).toEqual([{ month: '2011-03-01', payment_count: 2, total: 40000 }]);
      expect(await income(db, '2011-04-01')).toEqual([{ month: '2011-04-01', payment_count: 1, total: 20000 }]);
    }));

  it('sums the amount actually charged, not the current price of the Modalidad', () =>
    withRollback(async (db) => {
      const planId = await insertPlan(db, { price: 20000 });
      const customerId = await insertCustomer(db);
      await registerPayment(db, { customerId, planId, paidOn: '2011-05-03', amount: 15000.5 });
      await registerPayment(db, { customerId, planId, paidOn: '2011-05-20' });
      await db.query('UPDATE plan SET price = 99999 WHERE id = $1', [planId]);

      expect(await income(db, '2011-05-01')).toEqual([{ month: '2011-05-01', payment_count: 2, total: 35000.5 }]);
    }));

  it('a Pago that covers days of the next month counts in full in the month of its Fecha de pago', () =>
    withRollback(async (db) => {
      const planId = await insertPlan(db, { days: 30, price: 20000 });
      const customerId = await insertCustomer(db);
      const payment = await registerPayment(db, { customerId, planId, paidOn: '2011-06-25' });
      expect(payment.due_on).toBe('2011-07-25');

      expect(await income(db, '2011-06-01')).toEqual([{ month: '2011-06-01', payment_count: 1, total: 20000 }]);
      expect(await income(db, '2011-07-01')).toEqual([]);
    }));

  it('a month without Pagos has no row', () =>
    withRollback(async (db) => {
      expect(await income(db, '2011-08-01')).toEqual([]);
      expect(await incomeByPlan(db, '2011-08-01')).toEqual([]);
    }));

  it('breaks the month down by Modalidad with its current name', () =>
    withRollback(async (db) => {
      const mensual = await insertPlan(db, { name: 'Mensual T07', days: 30, price: 20000 });
      const semanal = await insertPlan(db, { name: 'Semanal T07', days: 7, price: 6000 });
      const ana = await insertCustomer(db);
      const luis = await insertCustomer(db);
      await registerPayment(db, { customerId: ana, planId: mensual, paidOn: '2011-09-02' });
      await registerPayment(db, { customerId: luis, planId: mensual, paidOn: '2011-09-10', amount: 18000 });
      await registerPayment(db, { customerId: luis, planId: semanal, paidOn: '2011-09-28' });
      await registerPayment(db, { customerId: ana, planId: semanal, paidOn: '2011-10-01' });
      await db.query(`UPDATE plan SET name = 'Mensual T07 nueva' WHERE id = $1`, [mensual]);

      expect(await incomeByPlan(db, '2011-09-01')).toEqual([
        { plan_id: mensual, plan_name: 'Mensual T07 nueva', payment_count: 2, total: 38000 },
        { plan_id: semanal, plan_name: 'Semanal T07', payment_count: 1, total: 6000 },
      ]);
      expect(await incomeByPlan(db, '2011-10-01')).toEqual([
        { plan_id: semanal, plan_name: 'Semanal T07', payment_count: 1, total: 6000 },
      ]);
      expect(await income(db, '2011-09-01')).toEqual([{ month: '2011-09-01', payment_count: 3, total: 44000 }]);
    }));

  it('a removed Pago no longer counts', () =>
    withRollback(async (db) => {
      const planId = await insertPlan(db, { price: 20000 });
      const customerId = await insertCustomer(db);
      const first = await registerPayment(db, { customerId, planId, paidOn: '2011-11-05' });
      await registerPayment(db, { customerId, planId, paidOn: '2011-11-06', amount: 10000 });
      await db.query('SELECT remove_payment($1)', [first.id]);

      expect(await income(db, '2011-11-01')).toEqual([{ month: '2011-11-01', payment_count: 1, total: 10000 }]);
    }));
});
