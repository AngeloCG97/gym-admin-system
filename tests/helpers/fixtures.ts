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

/** Inserts a Clase (`gym_class`). */
export async function insertGymClass(
  db: pg.PoolClient,
  {
    name = 'Cardio dance',
    instructor = null,
    description = null,
  }: { name?: string; instructor?: string | null; description?: string | null } = {},
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO gym_class (name, instructor, description) VALUES ($1, $2, $3) RETURNING id`,
    [name, instructor, description],
  );
  return row!.id;
}

/** Inserts a Horario de clase (`class_schedule`; `weekday`: ISO 1 = lunes … 7 = domingo; times as `HH:MM`). */
export async function insertClassSchedule(
  db: pg.PoolClient,
  {
    classId,
    weekday = 1,
    startsAt = '18:00',
    endsAt = '19:00',
  }: { classId: string; weekday?: number; startsAt?: string; endsAt?: string },
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO class_schedule (class_id, weekday, starts_at, ends_at) VALUES ($1, $2, $3, $4) RETURNING id`,
    [classId, weekday, startsAt, endsAt],
  );
  return row!.id;
}

/** Cancels one date of a Horario de clase by hand (`class_cancellation`); the date must fall on its weekday. */
export async function insertClassCancellation(
  db: pg.PoolClient,
  { classScheduleId, date, reason = null }: { classScheduleId: string; date: string; reason?: string | null },
) {
  const { rows: [row] } = await db.query<{ id: string }>(
    `INSERT INTO class_cancellation (class_schedule_id, date, reason) VALUES ($1, $2, $3) RETURNING id`,
    [classScheduleId, date, reason],
  );
  return row!.id;
}
