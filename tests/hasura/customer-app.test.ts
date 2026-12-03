import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CUSTOMER_HOME_QUERY,
  CUSTOMER_PAYMENTS_QUERY,
  CUSTOMER_ROUTINES_QUERY,
  CUSTOMER_SCHEDULE_QUERY,
} from '../../frontend/src/graphql/customer-app.ts';
import { asAdmin, asCustomer, asRoot, graphql } from '../helpers/hasura.ts';

/**
 * The Cliente's app (T11) runs the exact documents of frontend/src/graphql/customer-app.ts with a `customer` JWT.
 * They take no Cliente id, so these tests check that Hasura's permissions give each Cliente exactly their own
 * Estado de pago, Modalidad habitual, Pagos and Rutinas (active + 2 previous), never another Cliente's.
 */

/** Today in Costa Rica, as SQL computes it. */
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(new Date());

function must<T>(result: { data?: T; errors?: unknown }): T {
  if (result.errors) throw new Error(JSON.stringify(result.errors));
  return result.data!;
}

interface Home {
  customer: {
    id: string;
    name: string;
    usual_plan: { id: string; name: string; days: number; price: number } | null;
    payment_status: { due_on: string | null; days_left: number | null; status: string } | null;
  }[];
  opening_hours_on: { day: string }[];
  class_occurrences: { day: string; class_id: string }[];
  routine: { id: string; name: string }[];
}

interface Routines {
  routine: {
    id: string;
    name: string;
    archived_at: string | null;
    days: { name: string; exercises: { name: string; sets: string | null; reps: string | null }[] }[];
  }[];
}

interface Payments {
  payment: { id: string; paid_on: string; amount: number; due_on: string; plan: { name: string } }[];
}

describe('Cliente app queries (role customer)', () => {
  const customers: string[] = [];
  const plans: string[] = [];
  const templates: string[] = [];
  let classId: string;
  let specialDayId: string;

  const ana = { id: '', planId: '', payments: [] as string[], routines: [] as string[] };
  const luis = { id: '', planId: '', payments: [] as string[], routines: [] as string[] };
  let carla = '';

  async function createPlan(name: string, price: number) {
    const id = must(
      await asRoot<{ insert_plan_one: { id: string } }>(
        `mutation ($o: plan_insert_input!) { insert_plan_one(object: $o) { id } }`,
        { o: { name: `${name} ${Date.now()}`, days: 30, price } },
      ),
    ).insert_plan_one.id;
    plans.push(id);
    return id;
  }

  async function createCustomer(name: string, phone: string, usualPlanId: string | null) {
    const id = must(
      await asRoot<{ insert_customer_one: { id: string } }>(
        `mutation ($o: customer_insert_input!) { insert_customer_one(object: $o) { id } }`,
        { o: { name, phone, password_hash: 'x', usual_plan_id: usualPlanId, notes: 'Solo para el Administrador' } },
      ),
    ).insert_customer_one.id;
    customers.push(id);
    return id;
  }

  async function pay(customerId: string, planId: string, paidOn: string | null, amount: number) {
    return must(
      await asAdmin<{ register_payment: { id: string }[] }>(
        `mutation ($c: uuid!, $p: uuid!, $d: date, $a: numeric) {
          register_payment(args: { customer_id: $c, plan_id: $p, paid_on: $d, amount: $a }) { id }
        }`,
        { c: customerId, p: planId, d: paidOn, a: amount },
      ),
    ).register_payment[0]!.id;
  }

  async function assign(customerId: string, name: string, templateId: string | null = null) {
    return must(
      await asAdmin<{ assign_routine: { id: string }[] }>(
        `mutation ($c: uuid!, $t: uuid, $n: String) { assign_routine(args: { customer_id: $c, template_id: $t, name: $n }) { id } }`,
        { c: customerId, t: templateId, n: name },
      ),
    ).assign_routine[0]!.id;
  }

  beforeAll(async () => {
    ana.planId = await createPlan('Mensual app Ana', 20000);
    luis.planId = await createPlan('Quincenal app Luis', 12000);
    ana.id = await createCustomer('Ana App', '79981101', ana.planId);
    luis.id = await createCustomer('Luis App', '79981102', luis.planId);
    carla = await createCustomer('Carla Sin Nada', '79981103', null);

    // Ana: paid today (Al día, 30 days left) after an older Pago; Luis: one Pago long ago (Vencido).
    ana.payments.push(await pay(ana.id, ana.planId, '2020-01-01', 18000));
    ana.payments.push(await pay(ana.id, ana.planId, null, 20000));
    luis.payments.push(await pay(luis.id, luis.planId, '2021-06-01', 12000));

    // Ana: 4 Rutinas (the oldest is no longer visible), the active one copied from a Plantilla; Luis: 1.
    const template = must(
      await asAdmin<{ insert_routine_one: { id: string } }>(
        `mutation ($o: routine_insert_input!) { insert_routine_one(object: $o) { id } }`,
        {
          o: {
            name: `Plantilla app ${Date.now()}`,
            days: {
              data: [
                {
                  name: 'Día 1 – Pierna',
                  position: 1,
                  exercises: { data: [{ name: 'Sentadilla', position: 1, sets: '4', reps: '10' }] },
                },
              ],
            },
          },
        },
      ),
    ).insert_routine_one.id;
    templates.push(template);
    for (const name of ['Ana 1', 'Ana 2', 'Ana 3']) ana.routines.push(await assign(ana.id, name));
    ana.routines.push(await assign(ana.id, 'Ana 4', template));
    luis.routines.push(await assign(luis.id, 'Luis 1', template));

    // Public schedule data far in the future, so it doesn't collide with other tests.
    const inserted = must(
      await asRoot<{ insert_gym_class_one: { id: string } }>(
        `mutation { insert_gym_class_one(object: {
          name: "Clase app Cliente", schedules: { data: [{ weekday: 1, starts_at: "18:00", ends_at: "19:00" }] }
        }) { id } }`,
      ),
    );
    classId = inserted.insert_gym_class_one.id;
    specialDayId = must(
      await asRoot<{ insert_special_day_one: { id: string } }>(
        `mutation { insert_special_day_one(object: { date: "2098-05-12", name: "Feriado app Cliente", is_closed: true }) { id } }`,
      ),
    ).insert_special_day_one.id;
  });

  afterAll(async () => {
    await asRoot(
      `mutation ($c: [uuid!]!, $p: [uuid!]!, $t: [uuid!]!, $class: uuid!, $special: uuid!) {
        delete_payment(where: { customer_id: { _in: $c } }) { affected_rows }
        delete_routine(where: { _or: [{ customer_id: { _in: $c } }, { id: { _in: $t } }] }) { affected_rows }
        delete_customer(where: { id: { _in: $c } }) { affected_rows }
        delete_plan(where: { id: { _in: $p } }) { affected_rows }
        delete_gym_class_by_pk(id: $class) { id }
        delete_special_day_by_pk(id: $special) { id }
      }`,
      { c: customers, p: plans, t: templates, class: classId, special: specialDayId },
    );
  });

  it('Inicio: each Cliente gets their own Estado de pago, Modalidad habitual and Rutina activa', async () => {
    const forAna = must(await asCustomer<Home>(ana.id, CUSTOMER_HOME_QUERY, { today }));
    expect(forAna.customer).toHaveLength(1);
    expect(forAna.customer[0]).toMatchObject({
      id: ana.id,
      name: 'Ana App',
      usual_plan: { id: ana.planId, days: 30, price: 20000 },
      payment_status: { days_left: 30, status: 'up_to_date' },
    });
    expect(forAna.routine).toEqual([{ id: ana.routines[3], name: 'Ana 4' }]);
    expect(forAna.opening_hours_on.every((slot) => slot.day === today)).toBe(true);
    expect(forAna.opening_hours_on.length).toBeGreaterThan(0);

    const forLuis = must(await asCustomer<Home>(luis.id, CUSTOMER_HOME_QUERY, { today }));
    expect(forLuis.customer).toHaveLength(1);
    expect(forLuis.customer[0]).toMatchObject({
      id: luis.id,
      usual_plan: { id: luis.planId, price: 12000 },
      payment_status: { due_on: '2021-07-01', status: 'overdue' },
    });
    expect(forLuis.routine.map((r) => r.id)).toEqual([luis.routines[0]]);
  });

  it('Inicio: a Cliente without Pagos, Modalidad habitual or Rutina sees only empty data of their own', async () => {
    const forCarla = must(await asCustomer<Home>(carla, CUSTOMER_HOME_QUERY, { today }));
    expect(forCarla.customer).toEqual([
      { id: carla, name: 'Carla Sin Nada', usual_plan: null, payment_status: { due_on: null, days_left: null, status: 'no_payments' } },
    ]);
    expect(forCarla.routine).toEqual([]);
    expect(must(await asCustomer<Routines>(carla, CUSTOMER_ROUTINES_QUERY)).routine).toEqual([]);
    expect(must(await asCustomer<Payments>(carla, CUSTOMER_PAYMENTS_QUERY)).payment).toEqual([]);
  });

  it('Mi Rutina: the active Rutina with Días and Ejercicios and the 2 previous ones, newest first', async () => {
    const forAna = must(await asCustomer<Routines>(ana.id, CUSTOMER_ROUTINES_QUERY));
    expect(forAna.routine.map((r) => [r.id, r.name, r.archived_at === null])).toEqual([
      [ana.routines[3], 'Ana 4', true],
      [ana.routines[2], 'Ana 3', false],
      [ana.routines[1], 'Ana 2', false],
    ]);
    expect(forAna.routine[0]!.days).toEqual([
      { id: expect.any(String), position: 1, name: 'Día 1 – Pierna', exercises: [expect.objectContaining({ name: 'Sentadilla', sets: '4', reps: '10' })] },
    ]);

    const forLuis = must(await asCustomer<Routines>(luis.id, CUSTOMER_ROUTINES_QUERY));
    expect(forLuis.routine.map((r) => r.id)).toEqual([luis.routines[0]]);
  });

  it('Mis Pagos: exactly the Cliente’s own Pagos, newest first, with their Modalidad', async () => {
    const forAna = must(await asCustomer<Payments>(ana.id, CUSTOMER_PAYMENTS_QUERY));
    expect(forAna.payment.map((p) => p.id)).toEqual([ana.payments[1], ana.payments[0]]);
    expect(forAna.payment.map((p) => [p.amount, p.plan.name.startsWith('Mensual app Ana')])).toEqual([
      [20000, true],
      [18000, true],
    ]);
    expect(forAna.payment[1]).toMatchObject({ paid_on: '2020-01-01', due_on: '2020-01-31' });

    const forLuis = must(await asCustomer<Payments>(luis.id, CUSTOMER_PAYMENTS_QUERY));
    expect(forLuis.payment.map((p) => p.id)).toEqual(luis.payments);
  });

  it('never returns another Cliente’s rows, even when asked for them explicitly', async () => {
    const explicit = must(
      await asCustomer<{ customer: unknown[]; routine: unknown[]; customer_payment_status: unknown[] }>(
        ana.id,
        `query ($luis: uuid!) {
          customer(where: { id: { _eq: $luis } }) { id }
          routine(where: { customer_id: { _eq: $luis } }) { id }
          customer_payment_status(where: { customer_id: { _eq: $luis } }) { status }
        }`,
        { luis: luis.id },
      ),
    );
    expect(explicit).toEqual({ customer: [], routine: [], customer_payment_status: [] });

    // Pagos expose no customer_id to a Cliente, so they can't even be filtered by another Cliente.
    const byCustomer = await asCustomer(ana.id, `query ($luis: uuid!) { payment(where: { customer_id: { _eq: $luis } }) { id } }`, {
      luis: luis.id,
    });
    expect(byCustomer.errors?.[0]?.extensions?.code).toBe('validation-failed');
  });

  it('Horarios: the public schedule is the same for every Cliente, with Clases canceladas by a Horario especial', async () => {
    const variables = { from: '2098-05-05', to: '2098-05-20', classesTo: '2098-05-12' };
    type Schedule = {
      opening_hours_between: { day: string; is_closed: boolean; special_day_name: string | null }[];
      class_occurrences: { day: string; class_id: string; status: string; reason: string | null }[];
    };
    const forAna = must(await asCustomer<Schedule>(ana.id, CUSTOMER_SCHEDULE_QUERY, variables));
    const forLuis = must(await asCustomer<Schedule>(luis.id, CUSTOMER_SCHEDULE_QUERY, variables));
    expect(forLuis).toEqual(forAna);

    expect(new Set(forAna.opening_hours_between.map((s) => s.day)).size).toBe(16);
    expect(forAna.opening_hours_between.filter((s) => s.day === '2098-05-12')).toEqual([
      expect.objectContaining({ is_closed: true, special_day_name: 'Feriado app Cliente' }),
    ]);
    expect(forAna.class_occurrences.filter((o) => o.class_id === classId).map(({ day, status, reason }) => ({ day, status, reason }))).toEqual([
      { day: '2098-05-05', status: 'scheduled', reason: null },
      { day: '2098-05-12', status: 'cancelled', reason: 'Feriado app Cliente' },
    ]);
  });

  it('rejects every Cliente query without a JWT', async () => {
    for (const query of [CUSTOMER_HOME_QUERY, CUSTOMER_ROUTINES_QUERY, CUSTOMER_PAYMENTS_QUERY]) {
      const result = await graphql(query, { auth: { none: true }, variables: { today } });
      expect(result.errors?.[0]?.extensions?.code).toBe('invalid-headers');
    }
  });
});
