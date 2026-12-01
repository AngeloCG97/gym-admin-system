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

/** Inserts a Modalidad (`plan`). The default name is unique, so it can be called several times per test. */
export async function insertPlan(
  db: pg.PoolClient,
  { name = `Modalidad ${crypto.randomUUID().slice(0, 8)}`, days = 30, price = 20000 }: { name?: string; days?: number; price?: number } = {},
) {
  const { rows: [plan] } = await db.query<{ id: string }>(
    `INSERT INTO plan (name, days, price) VALUES ($1, $2, $3) RETURNING id`,
    [name, days, price],
  );
  return plan!.id;
}
