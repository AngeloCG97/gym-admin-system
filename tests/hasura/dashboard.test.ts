/**
 * Panel del Administrador (T06): the windows of Próximos Vencimientos and Vencidos recientes filtered by
 * `days_left` of `customer_payment_status`, and the counts per Estado with `_aggregate` as `administrator`.
 * Same filters as `frontend/src/app/(app)/dashboard.ts` (UPCOMING_WHERE, RECENT_OVERDUE_WHERE).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asAdmin, asRoot } from '../helpers/hasura.ts';

const UPCOMING_WHERE = { days_left: { _gte: 0, _lte: 6 } };
const RECENT_OVERDUE_WHERE = { days_left: { _gte: -30, _lte: -1 } };

/** Today in Costa Rica, as the view computes it. */
function todayCostaRica(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

type Row = { customer_id: string; due_on: string; days_left: number; status: string; customer: { name: string } };

describe('Panel del Administrador: customer_payment_status windows and counts', () => {
  const PAID_DAYS_AGO = 40;
  // days_left of each Cliente = plan days − 40.
  const cases = { hoy: 0, seis: 6, siete: 7, ayer: -1, treinta: -30, treintaYUno: -31 } as const;
  const ids: Record<string, string> = {};
  const plans: string[] = [];
  let noPayments = '';

  beforeAll(async () => {
    const paidOn = addDays(todayCostaRica(), -PAID_DAYS_AGO);
    let n = 0;
    for (const [label, daysLeft] of Object.entries(cases)) {
      n += 1;
      const created = await asRoot<{ insert_customer_one: { id: string }; insert_plan_one: { id: string } }>(
        `mutation ($c: customer_insert_input!, $p: plan_insert_input!) {
          insert_customer_one(object: $c) { id }
          insert_plan_one(object: $p) { id }
        }`,
        {
          c: { name: `Panel ${label}`, phone: `7999700${n}`, password_hash: 'x' },
          p: { name: `Panel ${label} ${Date.now()}`, days: PAID_DAYS_AGO + daysLeft, price: 1000 },
        },
      );
      if (created.errors) throw new Error(JSON.stringify(created.errors));
      ids[label] = created.data!.insert_customer_one.id;
      plans.push(created.data!.insert_plan_one.id);
      const paid = await asRoot(
        `mutation ($c: uuid!, $p: uuid!, $d: date!) { register_payment(args: { customer_id: $c, plan_id: $p, paid_on: $d }) { id } }`,
        { c: ids[label], p: created.data!.insert_plan_one.id, d: paidOn },
      );
      if (paid.errors) throw new Error(JSON.stringify(paid.errors));
    }
    const none = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($c: customer_insert_input!) { insert_customer_one(object: $c) { id } }`,
      { c: { name: 'Panel sin pagos', phone: '79997009', password_hash: 'x' } },
    );
    noPayments = none.data!.insert_customer_one.id;
  });

  afterAll(async () => {
    const customers = [...Object.values(ids), noPayments].filter(Boolean);
    await asRoot(
      `mutation ($c: [uuid!]!, $p: [uuid!]!) {
        delete_payment(where: { customer_id: { _in: $c } }) { affected_rows }
        delete_customer(where: { id: { _in: $c } }) { affected_rows }
        delete_plan(where: { id: { _in: $p } }) { affected_rows }
      }`,
      { c: customers, p: plans },
    );
  });

  const mine = (where: object) => ({ _and: [where, { customer_id: { _in: [...Object.values(ids), noPayments] } }] });

  it('Próximos Vencimientos: today to today + 6, ordered by Vencimiento, with the Cliente', async () => {
    const read = await asAdmin<{ customer_payment_status: Row[] }>(
      `query ($w: customer_payment_status_bool_exp!) {
        customer_payment_status(where: $w, order_by: [{ due_on: asc }]) { customer_id due_on days_left status customer { name } }
      }`,
      { w: mine(UPCOMING_WHERE) },
    );
    expect(read.errors).toBeUndefined();
    const today = todayCostaRica();
    expect(read.data!.customer_payment_status).toEqual([
      { customer_id: ids.hoy, due_on: today, days_left: 0, status: 'due_soon', customer: { name: 'Panel hoy' } },
      { customer_id: ids.seis, due_on: addDays(today, 6), days_left: 6, status: 'up_to_date', customer: { name: 'Panel seis' } },
    ]);
  });

  it('Vencidos recientes: 1 to 30 days ago, most recent first', async () => {
    const read = await asAdmin<{ customer_payment_status: Row[] }>(
      `query ($w: customer_payment_status_bool_exp!) {
        customer_payment_status(where: $w, order_by: [{ due_on: desc }]) { customer_id days_left status }
      }`,
      { w: mine(RECENT_OVERDUE_WHERE) },
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.customer_payment_status).toEqual([
      { customer_id: ids.ayer, days_left: -1, status: 'overdue' },
      { customer_id: ids.treinta, days_left: -30, status: 'overdue' },
    ]);
  });

  it('counts each Estado de pago with customer_payment_status_aggregate', async () => {
    const read = await asAdmin<Record<string, { aggregate: { count: number } }>>(
      `query ($c: [uuid!]!) {
        up_to_date: customer_payment_status_aggregate(where: { status: { _eq: "up_to_date" }, customer_id: { _in: $c } }) { aggregate { count } }
        due_soon: customer_payment_status_aggregate(where: { status: { _eq: "due_soon" }, customer_id: { _in: $c } }) { aggregate { count } }
        overdue: customer_payment_status_aggregate(where: { status: { _eq: "overdue" }, customer_id: { _in: $c } }) { aggregate { count } }
        no_payments: customer_payment_status_aggregate(where: { status: { _eq: "no_payments" }, customer_id: { _in: $c } }) { aggregate { count } }
      }`,
      { c: [...Object.values(ids), noPayments] },
    );
    expect(read.errors).toBeUndefined();
    const counts = Object.fromEntries(Object.entries(read.data!).map(([k, v]) => [k, v.aggregate.count]));
    // seis, siete → Al día; hoy → Por vencer; ayer, treinta, treintaYUno → Vencido.
    expect(counts).toEqual({ up_to_date: 2, due_soon: 1, overdue: 3, no_payments: 1 });
  });
});
