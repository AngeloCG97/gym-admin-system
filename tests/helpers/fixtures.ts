import type pg from 'pg';

/**
 * Fixture builders for SQL tests (use inside `withRollback`). Each returns the new row's id.
 * Every task that adds a table adds its builder here (`insertCustomer`, `insertPlan`, `insertPayment`, …)
 * so view/function tests stay short.
 */

/** Inserts an Administrador (`admin_user`) with a dummy hash. */
export async function insertAdminUser(db: pg.PoolClient, { username = 'otro-admin' } = {}) {
  const { rows: [user] } = await db.query<{ id: string }>(
    `INSERT INTO admin_user (username, password_hash) VALUES ($1, 'x') RETURNING id`,
    [username],
  );
  return user!.id;
}

let customerPhoneSeq = 0;

/**
 * Inserts a Cliente (`customer`) with a dummy password hash and `must_change_password = true`.
 * The default phone is different on every call (`70xxxxxx`), so a test can create several Clientes.
 */
export async function insertCustomer(
  db: pg.PoolClient,
  {
    name = 'Cliente de prueba',
    phone = `70${String(++customerPhoneSeq).padStart(6, '0')}`,
    nationalId = null as string | null,
    notes = null as string | null,
  } = {},
) {
  const { rows: [customer] } = await db.query<{ id: string }>(
    `INSERT INTO customer (name, phone, password_hash, national_id, notes) VALUES ($1, $2, 'x', $3, $4) RETURNING id`,
    [name, phone, nationalId, notes],
  );
  return customer!.id;
}
