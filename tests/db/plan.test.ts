import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { insertPlan } from '../helpers/fixtures.ts';

/** Modalidad (`plan`): schema rules checked straight against Postgres. */
describe('plan table', () => {
  it('stores name, days and price (numeric comes back as a number)', async () => {
    await withRollback(async (db) => {
      const id = await insertPlan(db, { name: 'Mensual', days: 30, price: 20000.5 });
      const { rows: [plan] } = await db.query('SELECT name, days, price FROM plan WHERE id = $1', [id]);
      expect(plan).toEqual({ name: 'Mensual', days: 30, price: 20000.5 });
    });
  });

  it('accepts a free Modalidad (price 0)', async () => {
    await withRollback(async (db) => {
      await expect(insertPlan(db, { price: 0 })).resolves.toBeTruthy();
    });
  });

  it('rejects duplicate names', async () => {
    await withRollback(async (db) => {
      await insertPlan(db, { name: 'Semanal' });
      await expect(insertPlan(db, { name: 'Semanal' })).rejects.toThrow(/plan_name_key/);
    });
  });

  it('rejects a blank name', async () => {
    await withRollback(async (db) => {
      await expect(insertPlan(db, { name: '   ' })).rejects.toThrow(/plan_name_check/);
    });
  });

  it.each([0, -1])('rejects %i days', async (days) => {
    await withRollback(async (db) => {
      await expect(insertPlan(db, { days })).rejects.toThrow(/plan_days_check/);
    });
  });

  it('rejects a negative price', async () => {
    await withRollback(async (db) => {
      await expect(insertPlan(db, { price: -1 })).rejects.toThrow(/plan_price_check/);
    });
  });
});
