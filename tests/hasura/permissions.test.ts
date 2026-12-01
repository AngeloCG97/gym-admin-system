import { afterAll, describe, expect, it } from 'vitest';
import {
  asAdmin,
  asCustomer,
  asRoot,
  graphql,
  rootFieldNames,
  signTestJwt,
  typeNames,
  type Role,
} from '../helpers/hasura.ts';

/**
 * Hasura permissions for the roles `administrator` (the Administrador: everything) and, from T03 on,
 * `customer` (a Cliente: only their own rows). Each task that adds tables, views or functions
 * extends this file with one `describe` per table.
 */

function errorCode(result: { errors?: { extensions?: { code?: string } }[] }) {
  return result.errors?.[0]?.extensions?.code;
}

describe('authentication', () => {
  it('rejects requests without a JWT', async () => {
    const result = await graphql('{ __typename }', { auth: { none: true } });
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('invalid-headers');
  });

  it('rejects an expired JWT', async () => {
    const token = await signTestJwt({ expiresInSeconds: -30 });
    const result = await graphql('{ __typename }', { auth: { token } });
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('invalid-jwt');
  });

  it('rejects a JWT signed with another secret', async () => {
    const token = await signTestJwt({ secret: 'some-other-secret-that-is-32-chars-long!!' });
    const result = await graphql('{ __typename }', { auth: { token } });
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('invalid-jwt');
  });

  it('accepts a valid administrator JWT', async () => {
    const result = await graphql('{ __typename }', { auth: { token: await signTestJwt() } });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ __typename: 'query_root' });
  });
});

describe("Hasura's superuser role `admin`", () => {
  // Why the Administrador's role is `administrator`: a JWT with role `admin` skips every permission.
  // Hapi must never sign one (backend/test/auth.test.ts checks ROLES); this documents the danger.
  it('bypasses permissions, so it is never issued', async () => {
    const result = await graphql('{ admin_user { id } }', { auth: { token: await signTestJwt({ role: 'admin' as Role }) } });
    expect(result.errors).toBeUndefined();
  });
});

describe('admin_user', () => {
  const roles: Role[] = ['administrator', 'customer'];

  it.each(roles)('is not part of the %s schema', async (role) => {
    const token = await signTestJwt({ role });
    const mentionsAdminUser = expect.arrayContaining([expect.stringMatching(/admin_user/)]);
    expect(await rootFieldNames(token, 'queryType')).not.toEqual(mentionsAdminUser);
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(mentionsAdminUser);
    expect(await typeNames(token)).not.toEqual(mentionsAdminUser);
  });

  it.each(roles)('cannot be queried by %s', async (role) => {
    const result = await graphql('{ admin_user { id username password_hash } }', {
      auth: { token: await signTestJwt({ role }) },
    });
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('validation-failed');
  });
});

describe('plan', () => {
  const created: string[] = [];
  const name = `Modalidad prueba ${Date.now()}`;
  const insertPlan = (auth: typeof asAdmin, o: { name: string; days: number; price: number }) =>
    auth<{ insert_plan_one: { id: string; price: number } }>(
      'mutation ($o: plan_insert_input!) { insert_plan_one(object: $o) { id price } }',
      { o },
    );

  afterAll(async () => {
    await asRoot('mutation ($ids: [uuid!]!) { delete_plan(where: { id: { _in: $ids } }) { affected_rows } }', {
      ids: created,
    });
  });

  it('administrator can insert, select, update and delete', async () => {
    const inserted = await insertPlan(asAdmin, { name, days: 30, price: 20000 });
    expect(inserted.errors).toBeUndefined();
    const id = inserted.data!.insert_plan_one.id;
    created.push(id);
    expect(inserted.data!.insert_plan_one.price).toBe(20000);

    const selected = await asAdmin<{ plan_by_pk: { name: string; days: number; created_at: string } }>(
      'query ($id: uuid!) { plan_by_pk(id: $id) { name days created_at } }',
      { id },
    );
    expect(selected.data!.plan_by_pk).toMatchObject({ name, days: 30 });

    const updated = await asAdmin<{ update_plan_by_pk: { days: number; price: number } }>(
      'mutation ($id: uuid!) { update_plan_by_pk(pk_columns: { id: $id }, _set: { days: 15, price: 12000 }) { days price } }',
      { id },
    );
    expect(updated.data!.update_plan_by_pk).toEqual({ days: 15, price: 12000 });

    const deleted = await asAdmin<{ delete_plan_by_pk: { id: string } | null }>(
      'mutation ($id: uuid!) { delete_plan_by_pk(id: $id) { id } }',
      { id },
    );
    expect(deleted.data!.delete_plan_by_pk).toEqual({ id });
  });

  it('administrator gets constraint-violation for a repeated name', async () => {
    const first = await insertPlan(asAdmin, { name: `${name} dup`, days: 7, price: 5000 });
    created.push(first.data!.insert_plan_one.id);
    const second = await insertPlan(asAdmin, { name: `${name} dup`, days: 7, price: 5000 });
    expect(errorCode(second)).toBe('constraint-violation');
  });

  it('customer can read Modalidades (without created_at) but not change them', async () => {
    const root = await insertPlan(asRoot, { name: `${name} cliente`, days: 1, price: 2000 });
    const id = root.data!.insert_plan_one.id;
    created.push(id);
    const customerId = crypto.randomUUID();

    const read = await asCustomer<{ plan: { id: string; name: string; days: number; price: number }[] }>(
      customerId,
      '{ plan { id name days price } }',
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.plan).toContainEqual({ id, name: `${name} cliente`, days: 1, price: 2000 });

    expect(errorCode(await asCustomer(customerId, '{ plan { created_at } }'))).toBe('validation-failed');

    const token = await signTestJwt({ role: 'customer', userId: customerId });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/_plan/)]),
    );
  });
});

describe('customer', () => {
  const created: string[] = [];

  /** Clientes are created by Hapi (POST /customers); tests insert them with the admin secret. */
  async function createCustomer(phone: string, name = 'Permisos') {
    const result = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($object: customer_insert_input!) { insert_customer_one(object: $object) { id } }`,
      { object: { name, phone, password_hash: 'x' } },
    );
    if (result.errors) throw new Error(JSON.stringify(result.errors));
    created.push(result.data!.insert_customer_one.id);
    return result.data!.insert_customer_one.id;
  }

  afterAll(async () => {
    await asRoot(`mutation ($ids: [uuid!]!) { delete_customer(where: { id: { _in: $ids } }) { affected_rows } }`, {
      ids: created,
    });
  });

  it('administrator can read, update and delete Clientes', async () => {
    const id = await createCustomer('79990001');

    const read = await asAdmin<{ customer_by_pk: Record<string, unknown> }>(
      `query ($id: uuid!) { customer_by_pk(id: $id) {
        id name phone must_change_password national_id birth_date emergency_contact_name emergency_contact_phone notes created_at
      } }`,
      { id },
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.customer_by_pk).toMatchObject({ name: 'Permisos', phone: '79990001', must_change_password: true });

    const updated = await asAdmin<{ update_customer_by_pk: { notes: string; birth_date: string } }>(
      `mutation ($id: uuid!) { update_customer_by_pk(pk_columns: { id: $id }, _set: {
        name: "Permisos 2", national_id: "1-1111-1111", birth_date: "1990-05-31", notes: "Rodilla",
        emergency_contact_name: "Luis", emergency_contact_phone: "70001234"
      }) { notes birth_date } }`,
      { id },
    );
    expect(updated.errors).toBeUndefined();
    expect(updated.data!.update_customer_by_pk).toEqual({ notes: 'Rodilla', birth_date: '1990-05-31' });

    const aggregate = await asAdmin(`{ customer_aggregate { aggregate { count } } }`);
    expect(aggregate.errors).toBeUndefined();

    const deleted = await asAdmin<{ delete_customer_by_pk: { id: string } }>(
      `mutation ($id: uuid!) { delete_customer_by_pk(id: $id) { id } }`,
      { id },
    );
    expect(deleted.data!.delete_customer_by_pk).toEqual({ id });
  });

  it('administrator cannot insert Clientes (Hapi creates them with a Contraseña temporal)', async () => {
    const mutations = await rootFieldNames(await signTestJwt(), 'mutationType');
    expect(mutations).toEqual(expect.arrayContaining(['update_customer_by_pk', 'delete_customer_by_pk']));
    expect(mutations).not.toContain('insert_customer_one');
    expect(mutations).not.toContain('insert_customer');
  });

  it('administrator cannot change the password columns', async () => {
    const id = await createCustomer('79990002');
    for (const set of ['{ password_hash: "y" }', '{ must_change_password: false }']) {
      const result = await asAdmin(
        `mutation ($id: uuid!) { update_customer_by_pk(pk_columns: { id: $id }, _set: ${set}) { id } }`,
        { id },
      );
      expect(errorCode(result)).toBe('validation-failed');
    }
  });

  it('a repeated phone is a constraint-violation naming customer_phone_key', async () => {
    await createCustomer('79990003');
    const id = await createCustomer('79990004');
    const result = await asAdmin(
      `mutation ($id: uuid!) { update_customer_by_pk(pk_columns: { id: $id }, _set: { phone: "79990003" }) { id } }`,
      { id },
    );
    expect(errorCode(result)).toBe('constraint-violation');
    expect(result.errors![0]!.message).toContain('customer_phone_key');
  });

  it.each<Role>(['administrator', 'customer'])('never exposes password_hash to %s', async (role) => {
    const result = await graphql('{ customer { id password_hash } }', { auth: { token: await signTestJwt({ role }) } });
    expect(result.data).toBeUndefined();
    expect(errorCode(result)).toBe('validation-failed');
  });
});

describe('payment, register_payment, remove_payment and customer_payment_status', () => {
  const customers: string[] = [];
  const plans: string[] = [];

  async function setup(phone: string) {
    const customer = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($o: customer_insert_input!) { insert_customer_one(object: $o) { id } }`,
      { o: { name: `Pagos ${phone}`, phone, password_hash: 'x' } },
    );
    const plan = await asRoot<{ insert_plan_one: { id: string } }>(
      `mutation ($o: plan_insert_input!) { insert_plan_one(object: $o) { id } }`,
      { o: { name: `Mensual pagos ${phone} ${Date.now()}`, days: 30, price: 20000 } },
    );
    if (customer.errors || plan.errors) throw new Error(JSON.stringify([customer.errors, plan.errors]));
    customers.push(customer.data!.insert_customer_one.id);
    plans.push(plan.data!.insert_plan_one.id);
    return { customerId: customer.data!.insert_customer_one.id, planId: plan.data!.insert_plan_one.id };
  }

  const REGISTER = `mutation ($customer_id: uuid!, $plan_id: uuid!, $paid_on: date, $amount: numeric) {
    register_payment(args: { customer_id: $customer_id, plan_id: $plan_id, paid_on: $paid_on, amount: $amount }) {
      id paid_on days amount starts_on due_on
    }
  }`;
  type Registered = { register_payment: { id: string; paid_on: string; days: number; amount: number; starts_on: string; due_on: string }[] };

  afterAll(async () => {
    await asRoot(`mutation ($c: [uuid!]!, $p: [uuid!]!) {
      delete_payment(where: { customer_id: { _in: $c } }) { affected_rows }
      delete_customer(where: { id: { _in: $c } }) { affected_rows }
      delete_plan(where: { id: { _in: $p } }) { affected_rows }
    }`, { c: customers, p: plans });
  });

  it('administrator registers Pagos, reads them with their Modalidad and removes them', async () => {
    const { customerId, planId } = await setup('79996001');
    const first = await asAdmin<Registered>(REGISTER, { customer_id: customerId, plan_id: planId, paid_on: '2026-03-10' });
    expect(first.errors).toBeUndefined();
    expect(first.data!.register_payment[0]).toMatchObject({ paid_on: '2026-03-10', days: 30, amount: 20000, due_on: '2026-04-09' });

    // Without paid_on/amount: today in Costa Rica and the Modalidad's price.
    const second = await asAdmin<Registered>(REGISTER, { customer_id: customerId, plan_id: planId, amount: 15000 });
    expect(second.errors).toBeUndefined();
    expect(second.data!.register_payment[0]!.amount).toBe(15000);

    const read = await asAdmin<{
      customer_by_pk: { payments: { plan: { name: string } }[]; payment_status: { status: string; due_on: string } };
      payment_aggregate: { aggregate: { count: number } };
    }>(
      `query ($id: uuid!) {
        customer_by_pk(id: $id) { payments { plan { name } } payment_status { status due_on } }
        payment_aggregate(where: { customer_id: { _eq: $id } }) { aggregate { count } }
      }`,
      { id: customerId },
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.customer_by_pk.payments).toHaveLength(2);
    expect(read.data!.payment_aggregate.aggregate.count).toBe(2);
    expect(read.data!.customer_by_pk.payment_status.status).toBe('up_to_date');

    const removed = await asAdmin<{ remove_payment: { id: string }[] }>(
      `mutation ($id: uuid!) { remove_payment(args: { payment_id: $id }) { id } }`,
      { id: first.data!.register_payment[0]!.id },
    );
    expect(removed.errors).toBeUndefined();
    expect(removed.data!.remove_payment).toEqual([{ id: first.data!.register_payment[0]!.id }]);
  });

  it('register_payment errors come back as data-exception with the Spanish message', async () => {
    const { customerId, planId } = await setup('79996002');
    const result = await asAdmin(REGISTER, { customer_id: customerId, plan_id: planId, paid_on: '2999-01-01' });
    expect(errorCode(result)).toBe('data-exception');
    expect(result.errors![0]!.message).toBe('La Fecha de pago no puede ser posterior a hoy');
  });

  it('nobody inserts, updates or deletes payment directly', async () => {
    for (const role of ['administrator', 'customer'] as Role[]) {
      const mutations = await rootFieldNames(await signTestJwt({ role }), 'mutationType');
      for (const name of ['insert_payment', 'insert_payment_one', 'update_payment', 'update_payment_by_pk', 'delete_payment', 'delete_payment_by_pk']) {
        expect(mutations).not.toContain(name);
      }
    }
    const adminMutations = await rootFieldNames(await signTestJwt(), 'mutationType');
    expect(adminMutations).toEqual(expect.arrayContaining(['register_payment', 'remove_payment']));
  });

  it('customer cannot register or remove Pagos', async () => {
    const mutations = await rootFieldNames(await signTestJwt({ role: 'customer', userId: crypto.randomUUID() }), 'mutationType');
    expect(mutations).not.toContain('register_payment');
    expect(mutations).not.toContain('remove_payment');
  });

  it('customer_payment_status is a view: select only', async () => {
    const mutations = await rootFieldNames(await signTestJwt(), 'mutationType');
    expect(mutations).not.toEqual(expect.arrayContaining([expect.stringMatching(/customer_payment_status/)]));
    const read = await asAdmin(`{ customer_payment_status_aggregate(where: { status: { _eq: "overdue" } }) { aggregate { count } } }`);
    expect(read.errors).toBeUndefined();
  });

  it('customer reads only their own Pagos (with the Modalidad name) and Estado de pago', async () => {
    const mine = await setup('79996003');
    const other = await setup('79996004');
    await asRoot(REGISTER, { customer_id: mine.customerId, plan_id: mine.planId, paid_on: '2026-03-10', amount: 18000 });
    await asRoot(REGISTER, { customer_id: other.customerId, plan_id: other.planId, paid_on: '2026-03-10' });

    const read = await asCustomer<{
      payment: { paid_on: string; amount: number; days: number; starts_on: string; due_on: string; plan: { name: string } }[];
      customer_payment_status: { customer_id: string; due_on: string; days_left: number; status: string }[];
    }>(
      mine.customerId,
      `{ payment { paid_on amount days starts_on due_on plan { name } } customer_payment_status { customer_id due_on days_left status } }`,
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.payment).toEqual([
      { paid_on: '2026-03-10', amount: 18000, days: 30, starts_on: '2026-03-10', due_on: '2026-04-09', plan: { name: expect.stringContaining('79996003') } },
    ]);
    expect(read.data!.customer_payment_status).toEqual([
      { customer_id: mine.customerId, due_on: '2026-04-09', days_left: expect.any(Number), status: expect.any(String) },
    ]);

    for (const column of ['customer_id', 'created_at']) {
      expect(errorCode(await asCustomer(mine.customerId, `{ payment { ${column} } }`))).toBe('validation-failed');
    }
  });

  it('administrator reads and sets the Modalidad habitual (usual_plan_id)', async () => {
    const { customerId, planId } = await setup('79996005');
    const updated = await asAdmin<{ update_customer_by_pk: { usual_plan_id: string; usual_plan: { id: string } } }>(
      `mutation ($id: uuid!, $plan: uuid!) {
        update_customer_by_pk(pk_columns: { id: $id }, _set: { usual_plan_id: $plan }) { usual_plan_id usual_plan { id } }
      }`,
      { id: customerId, plan: planId },
    );
    expect(updated.errors).toBeUndefined();
    expect(updated.data!.update_customer_by_pk).toEqual({ usual_plan_id: planId, usual_plan: { id: planId } });
  });
});