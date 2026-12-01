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

/** Inserts a range of the Horario de atención (`weekday`: ISO 1 = lunes … 7 = domingo; times as `HH:MM`). */
export async function insertOpeningHours(
  db: pg.PoolClient,
  { weekday = 1, opensAt = '05:00', closesAt = '12:00' }: { weekday?: number; opensAt?: string; closesAt?: string } = {},
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO opening_hours (weekday, opens_at, closes_at) VALUES ($1, $2, $3) RETURNING id`,
    [weekday, opensAt, closesAt],
  );
  return row!.id;
}

/**
 * Inserts a Horario especial: closed when `ranges` is empty, otherwise open with those ranges (`[opensAt, closesAt]`).
 * The "closed ⇔ no ranges" check is deferred to commit; run `SET CONSTRAINTS ALL IMMEDIATE` to fire it in a test.
 */
export async function insertSpecialDay(
  db: pg.PoolClient,
  { date = '2030-01-01', name = 'Feriado', ranges = [] }: { date?: string; name?: string; ranges?: [string, string][] } = {},
) {
  const { rows: [day] } = await db.query<{ id: string }>(
    `INSERT INTO special_day (date, name, is_closed) VALUES ($1, $2, $3) RETURNING id`,
    [date, name, ranges.length === 0],
  );
  for (const [opensAt, closesAt] of ranges) {
    await db.query(`INSERT INTO special_day_range (special_day_id, opens_at, closes_at) VALUES ($1, $2, $3)`, [
      day!.id,
      opensAt,
      closesAt,
    ]);
  }
  return day!.id;
}
