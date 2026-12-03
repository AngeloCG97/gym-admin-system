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
/**
 * Inserts a Plantilla de rutina (no `customerId`) or a Rutina of a Cliente (`routine`). A Cliente's Rutina is
 * active unless `archivedAt` is given (at most one active per Cliente; use `assign_routine` to build history).
 */
export async function insertRoutine(
  db: pg.PoolClient,
  {
    customerId = null as string | null,
    name = 'Hipertrofia principiante',
    notes = null as string | null,
    archivedAt = null as string | null,
  } = {},
) {
  const { rows: [routine] } = await db.query<{ id: string }>(
    `INSERT INTO routine (customer_id, name, notes, archived_at) VALUES ($1, $2, $3, $4) RETURNING id`,
    [customerId, name, notes, archivedAt],
  );
  return routine!.id;
}

/** Inserts a Día de rutina (`routine_day`). */
export async function insertRoutineDay(db: pg.PoolClient, routineId: string, { name = 'Día 1', position = 1 } = {}) {
  const { rows: [day] } = await db.query<{ id: string }>(
    `INSERT INTO routine_day (routine_id, name, position) VALUES ($1, $2, $3) RETURNING id`,
    [routineId, name, position],
  );
  return day!.id;
}

/** Inserts an Ejercicio (`routine_exercise`) into a Día de rutina. */
export async function insertRoutineExercise(
  db: pg.PoolClient,
  dayId: string,
  {
    name = 'Press de banca',
    position = 1,
    sets = '4' as string | null,
    reps = '10-12' as string | null,
    load = null as string | null,
    rest = null as string | null,
    notes = null as string | null,
  } = {},
) {
  const { rows: [exercise] } = await db.query<{ id: string }>(
    `INSERT INTO routine_exercise (routine_day_id, name, position, sets, reps, load, rest, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [dayId, name, position, sets, reps, load, rest, notes],
  );
  return exercise!.id;
}

export interface PaymentRow {
  id: string;
  customer_id: string;
  plan_id: string;
  paid_on: string;
  days: number;
  amount: number;
  starts_on: string;
  due_on: string;
}

/**
 * Registers a Pago with `register_payment` (the only way to write `payment`: it computes starts_on/due_on).
 * Dates come back as ISO strings (`2026-03-10`). `paidOn`/`amount` omitted = today / the Modalidad's price.
 */
export async function registerPayment(
  db: pg.ClientBase,
  {
    customerId,
    planId,
    paidOn = null,
    amount = null,
  }: { customerId: string; planId: string; paidOn?: string | null; amount?: number | null },
): Promise<PaymentRow> {
  const { rows: [payment] } = await db.query<PaymentRow>(
    `SELECT id, customer_id, plan_id, paid_on::text, days, amount, starts_on::text, due_on::text
     FROM register_payment($1, $2, $3::date, $4::numeric)`,
    [customerId, planId, paidOn, amount],
  );
  return payment!;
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
