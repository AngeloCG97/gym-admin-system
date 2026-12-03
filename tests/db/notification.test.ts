import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { insertCustomer, insertNotification, insertPushSubscription } from '../helpers/fixtures.ts';

const REF = '11111111-1111-4111-8111-111111111111';

/** `notification` (one per Cliente, kind, reference date and reference) and `push_subscription`. */
describe('notification table', () => {
  it('rejects the same Notificación twice when reference_id is null (NULLS NOT DISTINCT)', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      await insertNotification(db, customer, { kind: 'due_today', referenceDate: '2030-01-01' });
      await expect(
        insertNotification(db, customer, { kind: 'due_today', referenceDate: '2030-01-01', title: 'Otro' }),
      ).rejects.toThrow(/notification_once_key/);
    }));

  it('rejects the same Notificación twice with a reference_id', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      await insertNotification(db, customer, { kind: 'special_day', referenceId: REF });
      await expect(insertNotification(db, customer, { kind: 'special_day', referenceId: REF })).rejects.toThrow(
        /notification_once_key/,
      );
    }));

  it('allows another Cliente, kind, date or reference', () =>
    withRollback(async (db) => {
      const a = await insertCustomer(db);
      const b = await insertCustomer(db);
      await insertNotification(db, a);
      await insertNotification(db, b);
      await insertNotification(db, a, { kind: 'due_soon' });
      await insertNotification(db, a, { referenceDate: '2030-01-02' });
      await insertNotification(db, a, { referenceId: REF });
      const { rows } = await db.query('SELECT count(*)::int AS n FROM notification WHERE customer_id = $1', [a]);
      expect(rows[0]).toEqual({ n: 4 });
    }));

  it('ON CONFLICT DO NOTHING skips a repeated Notificación (what Hapi relies on)', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      const insert = () =>
        db.query(
          `INSERT INTO notification (customer_id, kind, reference_date, title, body, url)
           VALUES ($1, 'due_soon', '2030-01-01', 'Por vencer', '', '/cliente/')
           ON CONFLICT ON CONSTRAINT notification_once_key DO NOTHING`,
          [customer],
        );
      expect((await insert()).rowCount).toBe(1);
      expect((await insert()).rowCount).toBe(0);
    }));

  it('rejects an unknown kind', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      await expect(insertNotification(db, customer, { kind: 'reminder' })).rejects.toThrow(/notification_kind_fkey/);
    }));

  it('seeds the four kinds with their Spanish labels', () =>
    withRollback(async (db) => {
      const { rows } = await db.query('SELECT value, comment FROM notification_kind ORDER BY value');
      expect(rows).toEqual([
        { value: 'class_cancelled', comment: 'Clase cancelada' },
        { value: 'due_soon', comment: 'Por vencer' },
        { value: 'due_today', comment: 'Vence hoy' },
        { value: 'special_day', comment: 'Horario especial' },
      ]);
    }));

  it('rejects a url outside the app', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      await expect(
        db.query(
          `INSERT INTO notification (customer_id, kind, reference_date, title, body, url)
           VALUES ($1, 'due_soon', '2030-01-01', 'x', '', 'https://evil.example/')`,
          [customer],
        ),
      ).rejects.toThrow(/check constraint/);
    }));

  it('is deleted with its Cliente, like the push subscriptions', () =>
    withRollback(async (db) => {
      const customer = await insertCustomer(db);
      await insertNotification(db, customer);
      await insertPushSubscription(db, customer);
      await db.query('DELETE FROM customer WHERE id = $1', [customer]);
      const { rows } = await db.query(
        `SELECT (SELECT count(*) FROM notification WHERE customer_id = $1)::int AS n,
                (SELECT count(*) FROM push_subscription WHERE customer_id = $1)::int AS s`,
        [customer],
      );
      expect(rows[0]).toEqual({ n: 0, s: 0 });
    }));
});

describe('push_subscription table', () => {
  it('rejects a repeated endpoint', () =>
    withRollback(async (db) => {
      const a = await insertCustomer(db);
      const b = await insertCustomer(db);
      await insertPushSubscription(db, a, { endpoint: 'https://push.example/same' });
      await expect(insertPushSubscription(db, b, { endpoint: 'https://push.example/same' })).rejects.toThrow(
        /push_subscription_endpoint_key/,
      );
    }));
});
