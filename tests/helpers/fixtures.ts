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

/** Inserts a Web Push subscription (`push_subscription`) of a Cliente; the default endpoint is unique per call. */
export async function insertPushSubscription(
  db: pg.PoolClient,
  customerId: string,
  { endpoint = `https://push.example/${crypto.randomUUID()}` }: { endpoint?: string } = {},
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO push_subscription (customer_id, endpoint, p256dh, auth) VALUES ($1, $2, 'k', 'a') RETURNING id`,
    [customerId, endpoint],
  );
  return row!.id;
}

/** Inserts a Notificación (`notification`) of a Cliente. */
export async function insertNotification(
  db: pg.PoolClient,
  customerId: string,
  {
    kind = 'due_today',
    referenceDate = '2030-01-01',
    referenceId = null as string | null,
    title = 'Vence hoy',
  }: { kind?: string; referenceDate?: string; referenceId?: string | null; title?: string } = {},
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO notification (customer_id, kind, reference_date, reference_id, title, body, url)
     VALUES ($1, $2, $3, $4, $5, '', '/cliente/') RETURNING id`,
    [customerId, kind, referenceDate, referenceId, title],
  );
  return row!.id;
}
