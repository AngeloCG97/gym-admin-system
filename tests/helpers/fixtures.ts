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
