import { describe, expect, it } from 'vitest';
import { withRollback } from '../helpers/db.ts';
import { insertCustomer } from '../helpers/fixtures.ts';

/** Schema-level rules of `customer` (Cliente), straight against Postgres in a rolled-back transaction. */
describe('customer table', () => {
  it('defaults must_change_password to true', () =>
    withRollback(async (db) => {
      const id = await insertCustomer(db, { name: 'Ana' });
      const { rows } = await db.query('SELECT must_change_password FROM customer WHERE id = $1', [id]);
      expect(rows[0]).toEqual({ must_change_password: true });
    }));

  it('rejects a repeated phone', () =>
    withRollback(async (db) => {
      await insertCustomer(db, { phone: '88887777' });
      await expect(insertCustomer(db, { phone: '88887777' })).rejects.toThrow(/customer_phone_key/);
    }));

  it.each(['8888-7777', '8888777', '888877771', '+50688887777'])('rejects the non-normalized phone %s', (phone) =>
    withRollback(async (db) => {
      await expect(insertCustomer(db, { phone })).rejects.toThrow(/customer_phone_format/);
    }));

  it('rejects a blank name', () =>
    withRollback(async (db) => {
      await expect(insertCustomer(db, { name: '  ' })).rejects.toThrow(/check constraint/);
    }));

  it('rejects a non-normalized emergency contact phone', () =>
    withRollback(async (db) => {
      const id = await insertCustomer(db);
      await expect(
        db.query(`UPDATE customer SET emergency_contact_phone = '7000-1234' WHERE id = $1`, [id]),
      ).rejects.toThrow(/check constraint/);
    }));
});
