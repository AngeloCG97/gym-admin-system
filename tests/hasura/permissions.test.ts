import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

/** Any uuid: tables that every Cliente can read don't depend on which one asks. */
const ANY_CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';

describe('opening_hours', () => {
  const ids: string[] = [];
  afterAll(() => asRoot(`mutation($ids: [uuid!]!) { delete_opening_hours(where: { id: { _in: $ids } }) { affected_rows } }`, { ids }));

  it('administrator can insert, read, update and delete ranges', async () => {
    const inserted = await asAdmin<{ insert_opening_hours_one: { id: string } }>(
      `mutation { insert_opening_hours_one(object: { weekday: 7, opens_at: "23:00", closes_at: "23:30" }) { id } }`,
    );
    expect(inserted.errors).toBeUndefined();
    const id = inserted.data!.insert_opening_hours_one.id;
    ids.push(id);

    const updated = await asAdmin(`mutation($id: uuid!) { update_opening_hours_by_pk(pk_columns: { id: $id }, _set: { closes_at: "23:45" }) { closes_at } }`, { id });
    expect(updated.data).toEqual({ update_opening_hours_by_pk: { closes_at: '23:45:00' } });

    const deleted = await asAdmin(`mutation($id: uuid!) { delete_opening_hours_by_pk(id: $id) { id } }`, { id });
    expect(deleted.data).toEqual({ delete_opening_hours_by_pk: { id } });
  });

  it('administrator gets the overlap message as data-exception', async () => {
    const result = await asAdmin(
      `mutation { insert_opening_hours(objects: [
        { weekday: 7, opens_at: "22:00", closes_at: "23:00" }, { weekday: 7, opens_at: "22:30", closes_at: "23:30" }
      ]) { affected_rows } }`,
    );
    expect(errorCode(result)).toBe('data-exception');
    expect(result.errors![0]!.message).toBe('Los rangos del domingo se traslapan');
  });

  it('customer can read but not write', async () => {
    const read = await asCustomer(ANY_CUSTOMER_ID, '{ opening_hours { id weekday opens_at closes_at } }');
    expect(read.errors).toBeUndefined();
    const token = await signTestJwt({ role: 'customer', userId: ANY_CUSTOMER_ID });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(expect.arrayContaining([expect.stringMatching(/opening_hours/)]));
  });
});

describe('special_day', () => {
  const ids: string[] = [];
  afterAll(() => asRoot(`mutation($ids: [uuid!]!) { delete_special_day(where: { id: { _in: $ids } }) { affected_rows } }`, { ids }));

  it('administrator inserts with nested ranges and replaces them in one mutation', async () => {
    const inserted = await asAdmin<{ insert_special_day_one: { id: string } }>(
      `mutation { insert_special_day_one(object: {
        date: "2099-09-15", name: "Feriado – Día de la Independencia", is_closed: false,
        ranges: { data: [{ opens_at: "08:00", closes_at: "12:00" }] }
      }) { id } }`,
    );
    expect(inserted.errors).toBeUndefined();
    const id = inserted.data!.insert_special_day_one.id;
    ids.push(id);

    const replaced = await asAdmin(
      `mutation($id: uuid!) {
        update_special_day_by_pk(pk_columns: { id: $id }, _set: { name: "Feriado" }) { id }
        delete_special_day_range(where: { special_day_id: { _eq: $id } }) { affected_rows }
        insert_special_day_range(objects: [
          { special_day_id: $id, opens_at: "07:00", closes_at: "09:00" },
          { special_day_id: $id, opens_at: "15:00", closes_at: "18:00" }
        ]) { affected_rows }
      }`,
      { id },
    );
    expect(replaced.errors).toBeUndefined();

    const read = await asCustomer(ANY_CUSTOMER_ID, `query($id: uuid!) {
      special_day_by_pk(id: $id) { name is_closed ranges(order_by: { opens_at: asc }) { opens_at closes_at } }
    }`, { id });
    expect(read.data).toEqual({
      special_day_by_pk: {
        name: 'Feriado',
        is_closed: false,
        ranges: [{ opens_at: '07:00:00', closes_at: '09:00:00' }, { opens_at: '15:00:00', closes_at: '18:00:00' }],
      },
    });
  });

  it('rejects an open Horario especial without ranges', async () => {
    const result = await asAdmin(`mutation { insert_special_day_one(object: { date: "2099-09-16", name: "X", is_closed: false }) { id } }`);
    expect(result.data).toBeUndefined();
    expect(result.errors).toBeDefined();
  });

  it('rejects a second Horario especial on the same date as constraint-violation', async () => {
    const first = await asAdmin<{ insert_special_day_one: { id: string } }>(
      `mutation { insert_special_day_one(object: { date: "2099-09-17", name: "Cerrado", is_closed: true }) { id } }`,
    );
    ids.push(first.data!.insert_special_day_one.id);
    const second = await asAdmin(`mutation { insert_special_day_one(object: { date: "2099-09-17", name: "Otro", is_closed: true }) { id } }`);
    expect(errorCode(second)).toBe('constraint-violation');
  });

  it('customer cannot write', async () => {
    const token = await signTestJwt({ role: 'customer', userId: ANY_CUSTOMER_ID });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(expect.arrayContaining([expect.stringMatching(/special_day/)]));
  });
});

describe('opening_hours_on / opening_hours_between', () => {
  const query = `{
    opening_hours_on(args: { day: "2099-01-05" }) { day weekday is_closed }
    opening_hours_between(args: { from_day: "2099-01-05", to_day: "2099-01-06" }) { day }
  }`;

  it.each(['administrator', 'customer'] as Role[])('can be called by %s', async (role) => {
    const result = await graphql<{ opening_hours_on: { day: string; weekday: number }[]; opening_hours_between: unknown[] }>(query, {
      auth: { token: await signTestJwt({ role, userId: ANY_CUSTOMER_ID }) },
    });
    expect(result.errors).toBeUndefined();
    expect(result.data!.opening_hours_on[0]).toMatchObject({ day: '2099-01-05', weekday: 1 });
    expect(new Set(result.data!.opening_hours_between.map((r) => (r as { day: string }).day))).toEqual(new Set(['2099-01-05', '2099-01-06']));
  });

  it('rejects requests without a JWT', async () => {
    const result = await graphql(query, { auth: { none: true } });
    expect(errorCode(result)).toBe('invalid-headers');
  });

  it('exposes no mutation on the return type opening_hours_slot', async () => {
    expect(await rootFieldNames(await signTestJwt(), 'mutationType')).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/opening_hours_slot/)]),
    );
  });
});

describe('gym_settings', () => {
  let original: { whatsapp_phone: string | null; address: string | null };
  afterAll(() => asRoot(`mutation($set: gym_settings_set_input!) { update_gym_settings_by_pk(pk_columns: { id: true }, _set: $set) { id } }`, { set: original }));

  it('administrator reads and edits the single row, but cannot insert or delete', async () => {
    const read = await asAdmin<{ gym_settings_by_pk: typeof original }>('{ gym_settings_by_pk(id: true) { whatsapp_phone address } }');
    original = read.data!.gym_settings_by_pk;

    const updated = await asAdmin(
      `mutation { update_gym_settings_by_pk(pk_columns: { id: true }, _set: { whatsapp_phone: "88887777", address: "Cairo, Siquirres" }) { whatsapp_phone address } }`,
    );
    expect(updated.data).toEqual({ update_gym_settings_by_pk: { whatsapp_phone: '88887777', address: 'Cairo, Siquirres' } });

    const mutations = await rootFieldNames(await signTestJwt(), 'mutationType');
    expect(mutations).not.toContain('insert_gym_settings');
    expect(mutations).not.toContain('delete_gym_settings');
  });

  it('rejects a WhatsApp that is not 8 digits', async () => {
    const result = await asAdmin(`mutation { update_gym_settings_by_pk(pk_columns: { id: true }, _set: { whatsapp_phone: "8888" }) { id } }`);
    expect(result.errors).toBeDefined();
  });

  it('customer reads WhatsApp and address but cannot edit', async () => {
    const read = await asCustomer(ANY_CUSTOMER_ID, '{ gym_settings { whatsapp_phone address } }');
    expect(read.errors).toBeUndefined();
    expect((read.data as { gym_settings: unknown[] }).gym_settings).toHaveLength(1);
    const token = await signTestJwt({ role: 'customer', userId: ANY_CUSTOMER_ID });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(expect.arrayContaining([expect.stringMatching(/gym_settings/)]));
  });
});

describe('customer as the Cliente (role customer)', () => {
  const created: string[] = [];

  async function createCustomer(phone: string, name: string) {
    const result = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($object: customer_insert_input!) { insert_customer_one(object: $object) { id } }`,
      { object: { name, phone, password_hash: 'x', notes: 'Solo para el Administrador' } },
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

  it('sees only their own row, and not another Cliente', async () => {
    const ana = await createCustomer('79990101', 'Ana Propia');
    const luis = await createCustomer('79990102', 'Luis Ajeno');

    const list = await asCustomer<{ customer: { id: string; name: string; phone: string }[] }>(
      ana,
      `{ customer {
        id name phone must_change_password national_id birth_date emergency_contact_name emergency_contact_phone created_at
      } }`,
    );
    expect(list.errors).toBeUndefined();
    expect(list.data!.customer).toHaveLength(1);
    expect(list.data!.customer[0]).toMatchObject({ id: ana, name: 'Ana Propia', phone: '79990101', must_change_password: true });

    const other = await asCustomer<{ customer_by_pk: unknown }>(ana, `query ($id: uuid!) { customer_by_pk(id: $id) { id } }`, {
      id: luis,
    });
    expect(other.errors).toBeUndefined();
    expect(other.data!.customer_by_pk).toBeNull();
  });

  it('cannot read notes nor aggregate Clientes', async () => {
    const id = await createCustomer('79990103', 'Sin notas');
    expect(errorCode(await asCustomer(id, '{ customer { notes } }'))).toBe('validation-failed');
    expect(errorCode(await asCustomer(id, '{ customer_aggregate { aggregate { count } } }'))).toBe('validation-failed');
  });

  it('cannot insert, update or delete Clientes (password changes go through Hapi)', async () => {
    const token = await signTestJwt({ role: 'customer', userId: crypto.randomUUID() });
    const mutations = await rootFieldNames(token, 'mutationType');
    expect(mutations.filter((name) => /_customer(_|$)/.test(name))).toEqual([]);
  });
});

describe('routine, routine_day, routine_exercise, customer_visible_routine, assign_routine', () => {
  const customers: string[] = [];
  const templates: string[] = [];

  async function createCustomer(phone: string) {
    const result = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($object: customer_insert_input!) { insert_customer_one(object: $object) { id } }`,
      { object: { name: 'Rutinas', phone, password_hash: 'x' } },
    );
    if (result.errors) throw new Error(JSON.stringify(result.errors));
    customers.push(result.data!.insert_customer_one.id);
    return result.data!.insert_customer_one.id;
  }

  /** Plantilla with one Día and two Ejercicios, inserted as the Administrador (nested insert). */
  async function createTemplate(name = `Plantilla ${Date.now()}`) {
    const result = await asAdmin<{ insert_routine_one: { id: string; days: { id: string; exercises: { id: string }[] }[] } }>(
      `mutation ($object: routine_insert_input!) {
        insert_routine_one(object: $object) { id days { id exercises(order_by: { position: asc }) { id } } }
      }`,
      {
        object: {
          name,
          notes: 'Objetivo',
          days: {
            data: [
              {
                name: 'Día 1 – Pecho',
                position: 1,
                exercises: {
                  data: [
                    { name: 'Press de banca', position: 1, sets: '4', reps: '10-12', load: '20 kg', rest: '90 s' },
                    { name: 'Fondos', position: 2, sets: '3', reps: 'al fallo' },
                  ],
                },
              },
            ],
          },
        },
      },
    );
    if (result.errors) throw new Error(JSON.stringify(result.errors));
    templates.push(result.data!.insert_routine_one.id);
    return result.data!.insert_routine_one;
  }

  const ASSIGN = `mutation ($customer_id: uuid!, $template_id: uuid, $name: String) {
    assign_routine(args: { customer_id: $customer_id, template_id: $template_id, name: $name }) { id name archived_at }
  }`;
  async function assign(customerId: string, templateId: string | null = null, name: string | null = null) {
    const result = await asAdmin<{ assign_routine: { id: string; name: string; archived_at: string | null }[] }>(ASSIGN, {
      customer_id: customerId,
      template_id: templateId,
      name,
    });
    if (result.errors) throw new Error(JSON.stringify(result.errors));
    return result.data!.assign_routine[0]!;
  }

  afterAll(async () => {
    await asRoot(`mutation ($ids: [uuid!]!) { delete_customer(where: { id: { _in: $ids } }) { affected_rows } }`, {
      ids: customers,
    });
    await asRoot(`mutation ($ids: [uuid!]!) { delete_routine(where: { id: { _in: $ids } }) { affected_rows } }`, {
      ids: templates,
    });
  });

  it('administrator can create, read, edit, reorder and delete a Plantilla with its Días and Ejercicios', async () => {
    const template = await createTemplate();
    const [first, second] = template.days[0]!.exercises;

    const reordered = await asAdmin<{ update_routine_exercise_many: { affected_rows: number }[] }>(
      `mutation ($updates: [routine_exercise_updates!]!) { update_routine_exercise_many(updates: $updates) { affected_rows } }`,
      {
        updates: [
          { where: { id: { _eq: first!.id } }, _set: { position: 2 } },
          { where: { id: { _eq: second!.id } }, _set: { position: 1 } },
        ],
      },
    );
    expect(reordered.errors).toBeUndefined();

    const edited = await asAdmin(
      `mutation ($id: uuid!, $day: uuid!) {
        update_routine_by_pk(pk_columns: { id: $id }, _set: { name: "Fuerza", notes: "Nuevo objetivo" }) { id }
        update_routine_day_by_pk(pk_columns: { id: $day }, _set: { name: "Día 1 – Pecho y tríceps" }) { id }
        insert_routine_day_one(object: { routine_id: $id, name: "Día 2", position: 2 }) { id }
      }`,
      { id: template.id, day: template.days[0]!.id },
    );
    expect(edited.errors).toBeUndefined();

    const read = await asAdmin<{ routine_by_pk: unknown }>(
      `query ($id: uuid!) { routine_by_pk(id: $id) {
        name notes customer_id archived_at
        days(order_by: { position: asc }) { name exercises(order_by: { position: asc }) { name sets reps load rest notes } }
      } }`,
      { id: template.id },
    );
    expect(read.data!.routine_by_pk).toEqual({
      name: 'Fuerza',
      notes: 'Nuevo objetivo',
      customer_id: null,
      archived_at: null,
      days: [
        {
          name: 'Día 1 – Pecho y tríceps',
          exercises: [
            { name: 'Fondos', sets: '3', reps: 'al fallo', load: null, rest: null, notes: null },
            { name: 'Press de banca', sets: '4', reps: '10-12', load: '20 kg', rest: '90 s', notes: null },
          ],
        },
        { name: 'Día 2', exercises: [] },
      ],
    });

    const deleted = await asAdmin<{ delete_routine_exercise_by_pk: { id: string }; delete_routine_by_pk: { id: string } }>(
      `mutation ($id: uuid!, $exercise: uuid!) {
        delete_routine_exercise_by_pk(id: $exercise) { id }
        delete_routine_by_pk(id: $id) { id }
      }`,
      { id: template.id, exercise: first!.id },
    );
    expect(deleted.errors).toBeUndefined();
    expect(deleted.data!.delete_routine_by_pk).toEqual({ id: template.id });
  });

  it("administrator cannot set a routine's customer_id or archived_at directly", async () => {
    const customerId = await createCustomer('79991001');
    const insert = await asAdmin(
      `mutation ($c: uuid!) { insert_routine_one(object: { name: "X", customer_id: $c }) { id } }`,
      { c: customerId },
    );
    expect(errorCode(insert)).toBe('validation-failed');
    const template = await createTemplate();
    const update = await asAdmin(
      `mutation ($id: uuid!) { update_routine_by_pk(pk_columns: { id: $id }, _set: { archived_at: "2026-01-01T00:00:00Z" }) { id } }`,
      { id: template.id },
    );
    expect(errorCode(update)).toBe('validation-failed');
  });

  it('administrator assigns a Rutina: copy of the Plantilla, previous one archived and read-only', async () => {
    const customerId = await createCustomer('79991002');
    const template = await createTemplate('Hipertrofia');
    const first = await assign(customerId, template.id);
    expect(first).toMatchObject({ name: 'Hipertrofia', archived_at: null });
    const second = await assign(customerId, null, 'Vacía');
    expect(second).toMatchObject({ name: 'Vacía', archived_at: null });

    const list = await asAdmin<{ routine: { id: string; archived_at: string | null; days: { exercises: unknown[] }[] }[] }>(
      `query ($c: uuid!) { routine(where: { customer_id: { _eq: $c } }, order_by: { created_at: asc }) {
        id archived_at days { exercises { name } }
      } }`,
      { c: customerId },
    );
    expect(list.data!.routine.map((r) => r.id)).toEqual([first.id, second.id]);
    expect(list.data!.routine[0]!.archived_at).not.toBeNull();
    expect(list.data!.routine[0]!.days[0]!.exercises).toHaveLength(2);

    // The historial is read-only: updates match no row, inserts fail the check.
    const update = await asAdmin<{ update_routine_by_pk: unknown }>(
      `mutation ($id: uuid!) { update_routine_by_pk(pk_columns: { id: $id }, _set: { name: "Cambio" }) { id } }`,
      { id: first.id },
    );
    expect(update.data!.update_routine_by_pk).toBeNull();
    const insertDay = await asAdmin(
      `mutation ($id: uuid!) { insert_routine_day_one(object: { routine_id: $id, name: "Día 9" }) { id } }`,
      { id: first.id },
    );
    expect(errorCode(insertDay)).toBe('permission-error');

    // The active one is editable.
    const insertActive = await asAdmin(
      `mutation ($id: uuid!) { insert_routine_day_one(object: { routine_id: $id, name: "Día 1" }) { id } }`,
      { id: second.id },
    );
    expect(insertActive.errors).toBeUndefined();
  });

  it('assign_routine returns data-exception with a Spanish message for an unknown Cliente', async () => {
    const result = await asAdmin(ASSIGN, { customer_id: crypto.randomUUID(), template_id: null, name: null });
    expect(errorCode(result)).toBe('data-exception');
    expect(result.errors![0]!.message).toContain('El Cliente no existe');
  });

  it('assign_routine requires a JWT', async () => {
    const result = await graphql(ASSIGN, { auth: { none: true }, variables: { customer_id: crypto.randomUUID() } });
    expect(errorCode(result)).toBe('invalid-headers');
  });

  it('customer_visible_routine is read-only', async () => {
    const mutations = await rootFieldNames(await signTestJwt(), 'mutationType');
    expect(mutations).toEqual(expect.arrayContaining(['assign_routine', 'insert_routine_one', 'update_routine_day_many']));
    expect(mutations).not.toEqual(expect.arrayContaining([expect.stringMatching(/customer_visible_routine/)]));
    const read = await asAdmin('{ customer_visible_routine_aggregate { aggregate { count } } }');
    expect(read.errors).toBeUndefined();
  });

  it('customer sees only their active Rutina and the 2 previous ones, with Días and Ejercicios', async () => {
    const customerId = await createCustomer('79991003');
    const otherId = await createCustomer('79991004');
    const template = await createTemplate();
    const ids: string[] = [];
    for (const name of ['R1', 'R2', 'R3']) ids.push((await assign(customerId, null, name)).id);
    ids.push((await assign(customerId, template.id, 'R4')).id);
    const otherRoutine = await assign(otherId, template.id);

    const read = await asCustomer<{
      routine: { id: string; name: string; customer_visible: { rank: number }; days: { exercises: { name: string }[] }[] }[];
      routine_day: { id: string }[];
      routine_exercise: { id: string }[];
    }>(
      customerId,
      `{
        routine(order_by: { customer_visible: { rank: asc } }) {
          id name customer_visible { rank } days { exercises(order_by: { position: asc }) { name } }
        }
        routine_day { id }
        routine_exercise { id }
      }`,
    );
    expect(read.errors).toBeUndefined();
    expect(read.data!.routine.map((r) => [r.name, r.customer_visible.rank])).toEqual([
      ['R4', 1],
      ['R3', 2],
      ['R2', 3],
    ]);
    expect(read.data!.routine[0]!.days[0]!.exercises.map((e) => e.name)).toEqual(['Press de banca', 'Fondos']);
    // Only the Días/Ejercicios of their visible Rutinas (not the Plantilla's, nor the other Cliente's).
    expect(read.data!.routine_day).toHaveLength(1);
    expect(read.data!.routine_exercise).toHaveLength(2);

    const byId = await asCustomer<{ r1: unknown; other: unknown; template: unknown }>(
      customerId,
      `query ($r1: uuid!, $other: uuid!, $template: uuid!) {
        r1: routine_by_pk(id: $r1) { id }
        other: routine_by_pk(id: $other) { id }
        template: routine_by_pk(id: $template) { id }
      }`,
      { r1: ids[0], other: otherRoutine.id, template: template.id },
    );
    expect(byId.data).toEqual({ r1: null, other: null, template: null });

    const view = await asCustomer<{ customer_visible_routine: { customer_id: string }[] }>(
      customerId,
      '{ customer_visible_routine { customer_id rank } }',
    );
    expect(view.data!.customer_visible_routine).toHaveLength(3);
    expect(new Set(view.data!.customer_visible_routine.map((v) => v.customer_id))).toEqual(new Set([customerId]));
  });

  it('customer cannot change Rutinas nor call assign_routine', async () => {
    const token = await signTestJwt({ role: 'customer', userId: crypto.randomUUID() });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/routine/)]),
    );
    expect(errorCode(await asCustomer(crypto.randomUUID(), '{ routine_day { created_at } }'))).toBe('validation-failed');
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

describe('monthly_income / monthly_income_by_plan (Ingreso del mes)', () => {
  it('administrator reads both views (and their aggregates)', async () => {
    const read = await asAdmin(`{
      monthly_income(order_by: { month: desc }, limit: 2) { month payment_count total }
      monthly_income_aggregate { aggregate { sum { total } } }
      monthly_income_by_plan(limit: 2) { month plan_id plan_name payment_count total plan { name } }
    }`);
    expect(read.errors).toBeUndefined();
  });

  it('they are views: no insert/update/delete for any role', async () => {
    for (const role of ['administrator', 'customer'] as Role[]) {
      const mutations = await rootFieldNames(await signTestJwt({ role, userId: crypto.randomUUID() }), 'mutationType');
      expect(mutations).not.toEqual(expect.arrayContaining([expect.stringMatching(/monthly_income/)]));
    }
  });

  it('customer does not see them', async () => {
    const id = crypto.randomUUID();
    const queries = await rootFieldNames(await signTestJwt({ role: 'customer', userId: id }), 'queryType');
    expect(queries).not.toEqual(expect.arrayContaining([expect.stringMatching(/monthly_income/)]));
    expect(errorCode(await asCustomer(id, '{ monthly_income { total } }'))).toBe('validation-failed');
    expect(errorCode(await asCustomer(id, '{ monthly_income_by_plan { total } }'))).toBe('validation-failed');
  });
});

describe('gym_class / class_schedule / class_cancellation', () => {
  const classIds: string[] = [];
  afterAll(() => asRoot(`mutation($ids: [uuid!]!) { delete_gym_class(where: { id: { _in: $ids } }) { affected_rows } }`, { ids: classIds }));

  it('administrator creates a Clase with nested schedules, edits it, cancels a date, undoes it and deletes the Clase', async () => {
    const inserted = await asAdmin<{ insert_gym_class_one: { id: string; schedules: { id: string }[] } }>(
      `mutation { insert_gym_class_one(object: {
        name: "Cardio dance", instructor: "Ana", description: "Baile",
        schedules: { data: [{ weekday: 1, starts_at: "18:00", ends_at: "19:00" }] }
      }) { id schedules { id } } }`,
    );
    expect(inserted.errors).toBeUndefined();
    const { id, schedules } = inserted.data!.insert_gym_class_one;
    classIds.push(id);
    const scheduleId = schedules[0]!.id;

    const edited = await asAdmin(
      `mutation($id: uuid!, $scheduleId: uuid!) {
        update_gym_class_by_pk(pk_columns: { id: $id }, _set: { instructor: null }) { instructor }
        update_class_schedule_many(updates: [{ where: { id: { _eq: $scheduleId } }, _set: { starts_at: "17:30" } }]) { affected_rows }
        insert_class_schedule(objects: [{ class_id: $id, weekday: 3, starts_at: "18:00", ends_at: "19:00" }]) { affected_rows }
      }`,
      { id, scheduleId },
    );
    expect(edited.errors).toBeUndefined();

    const cancelled = await asAdmin(
      `mutation($scheduleId: uuid!) {
        insert_class_cancellation_one(object: { class_schedule_id: $scheduleId, date: "2098-03-03", reason: "Instructora enferma" }) { id }
      }`,
      { scheduleId },
    );
    expect(cancelled.errors).toBeUndefined();

    const read = await asAdmin<{ gym_class_by_pk: unknown }>(
      `query($id: uuid!) { gym_class_by_pk(id: $id) {
        name instructor schedules(order_by: { weekday: asc }) { weekday starts_at cancellations { date reason } }
      } }`,
      { id },
    );
    expect(read.data!.gym_class_by_pk).toEqual({
      name: 'Cardio dance',
      instructor: null,
      schedules: [
        { weekday: 1, starts_at: '17:30:00', cancellations: [{ date: '2098-03-03', reason: 'Instructora enferma' }] },
        { weekday: 3, starts_at: '18:00:00', cancellations: [] },
      ],
    });

    const undone = await asAdmin<{ delete_class_cancellation: { affected_rows: number } }>(
      `mutation($scheduleId: uuid!) {
        delete_class_cancellation(where: { class_schedule_id: { _eq: $scheduleId }, date: { _eq: "2098-03-03" } }) { affected_rows }
      }`,
      { scheduleId },
    );
    expect(undone.data!.delete_class_cancellation.affected_rows).toBe(1);

    const deleted = await asAdmin(`mutation($id: uuid!) { delete_gym_class_by_pk(id: $id) { id } }`, { id });
    expect(deleted.data).toEqual({ delete_gym_class_by_pk: { id } });
  });

  it('administrator gets the weekday message as data-exception', async () => {
    const inserted = await asAdmin<{ insert_gym_class_one: { id: string; schedules: { id: string }[] } }>(
      `mutation { insert_gym_class_one(object: {
        name: "Yoga", schedules: { data: [{ weekday: 1, starts_at: "06:00", ends_at: "07:00" }] }
      }) { id schedules { id } } }`,
    );
    classIds.push(inserted.data!.insert_gym_class_one.id);
    const result = await asAdmin(
      `mutation($scheduleId: uuid!) { insert_class_cancellation_one(object: { class_schedule_id: $scheduleId, date: "2098-03-04" }) { id } }`,
      { scheduleId: inserted.data!.insert_gym_class_one.schedules[0]!.id },
    );
    expect(errorCode(result)).toBe('data-exception');
    expect(result.errors![0]!.message).toBe('La fecha no cae en lunes (el día de ese horario de la Clase)');
  });

  it('customer reads Clases and schedules, but not cancellations, and cannot write', async () => {
    const read = await asCustomer(ANY_CUSTOMER_ID, '{ gym_class { id name instructor description schedules { weekday starts_at ends_at } } }');
    expect(read.errors).toBeUndefined();

    expect(errorCode(await asCustomer(ANY_CUSTOMER_ID, '{ class_cancellation { id } }'))).toBe('validation-failed');
    expect(errorCode(await asCustomer(ANY_CUSTOMER_ID, '{ class_schedule { cancellations { id } } }'))).toBe('validation-failed');

    const token = await signTestJwt({ role: 'customer', userId: ANY_CUSTOMER_ID });
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/gym_class|class_schedule|class_cancellation/)]),
    );
  });
});

describe('class_occurrences', () => {
  let classId: string;
  let specialDayId: string;

  beforeAll(async () => {
    const inserted = await asRoot<{ insert_gym_class_one: { id: string; schedules: { id: string }[] } }>(
      `mutation { insert_gym_class_one(object: {
        name: "Clase de permisos", schedules: { data: [{ weekday: 1, starts_at: "18:00", ends_at: "19:00" }] }
      }) { id schedules { id } } }`,
    );
    classId = inserted.data!.insert_gym_class_one.id;
    await asRoot(
      `mutation($scheduleId: uuid!) {
        insert_class_cancellation_one(object: { class_schedule_id: $scheduleId, date: "2098-03-03", reason: "Sin instructora" }) { id }
      }`,
      { scheduleId: inserted.data!.insert_gym_class_one.schedules[0]!.id },
    );
    const special = await asRoot<{ insert_special_day_one: { id: string } }>(
      `mutation { insert_special_day_one(object: { date: "2098-03-10", name: "Feriado de permisos", is_closed: true }) { id } }`,
    );
    specialDayId = special.data!.insert_special_day_one.id;
  });
  afterAll(async () => {
    await asRoot(`mutation($id: uuid!) { delete_gym_class_by_pk(id: $id) { id } }`, { id: classId });
    await asRoot(`mutation($id: uuid!) { delete_special_day_by_pk(id: $id) { id } }`, { id: specialDayId });
  });

  const query = `{
    class_occurrences(args: { from_day: "2098-03-03", to_day: "2098-03-10" }) {
      day weekday class_id class_schedule_id name instructor starts_at ends_at status cancellation reason outside_opening_hours
    }
  }`;

  it.each(['administrator', 'customer'] as Role[])('can be called by %s, with manual and automatic cancellations', async (role) => {
    const result = await graphql<{ class_occurrences: { class_id: string; day: string; status: string; cancellation: string; reason: string }[] }>(
      query,
      { auth: { token: await signTestJwt({ role, userId: ANY_CUSTOMER_ID }) } },
    );
    expect(result.errors).toBeUndefined();
    const mine = result.data!.class_occurrences.filter((o) => o.class_id === classId);
    expect(mine.map(({ day, status, cancellation, reason }) => ({ day, status, cancellation, reason }))).toEqual([
      { day: '2098-03-03', status: 'cancelled', cancellation: 'manual', reason: 'Sin instructora' },
      { day: '2098-03-10', status: 'cancelled', cancellation: 'automatic', reason: 'Feriado de permisos' },
    ]);
  });

  it('rejects requests without a JWT', async () => {
    const result = await graphql(query, { auth: { none: true } });
    expect(errorCode(result)).toBe('invalid-headers');
  });

  it('exposes no mutation on the return type class_occurrence', async () => {
    expect(await rootFieldNames(await signTestJwt(), 'mutationType')).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/class_occurrence/)]),
    );
  });
});

describe('notification and push_subscription', () => {
  const created: string[] = [];

  /** A Cliente with one Notificación and one push subscription (inserted with the admin secret, as Hapi does). */
  async function createCustomerWithNotification(phone: string, title: string) {
    const result = await asRoot<{ insert_customer_one: { id: string } }>(
      `mutation ($object: customer_insert_input!) { insert_customer_one(object: $object) { id } }`,
      { object: { name: 'Notificaciones', phone, password_hash: 'x' } },
    );
    if (result.errors) throw new Error(JSON.stringify(result.errors));
    const id = result.data!.insert_customer_one.id;
    created.push(id);
    const inserted = await asRoot(
      `mutation ($n: notification_insert_input!, $s: push_subscription_insert_input!) {
        insert_notification_one(object: $n) { id }
        insert_push_subscription_one(object: $s) { id }
      }`,
      {
        n: { customer_id: id, kind: 'due_today', reference_date: '2030-01-01', title, body: 'Cuerpo', url: '/cliente/' },
        s: { customer_id: id, endpoint: `https://push.example/${id}`, p256dh: 'k', auth: 'a' },
      },
    );
    if (inserted.errors) throw new Error(JSON.stringify(inserted.errors));
    return id;
  }

  afterAll(async () => {
    await asRoot(`mutation ($ids: [uuid!]!) { delete_customer(where: { id: { _in: $ids } }) { affected_rows } }`, {
      ids: created,
    });
  });

  it('customer reads only their own Notificaciones', async () => {
    const ana = await createCustomerWithNotification('79990201', 'De Ana');
    await createCustomerWithNotification('79990202', 'De Luis');

    const result = await asCustomer<{ notification: unknown[] }>(
      ana,
      `{ notification { id kind reference_date reference_id title body url created_at notification_kind { comment } } }`,
    );
    expect(result.errors).toBeUndefined();
    expect(result.data!.notification).toEqual([
      expect.objectContaining({ title: 'De Ana', kind: 'due_today', notification_kind: { comment: 'Vence hoy' } }),
    ]);
    expect(errorCode(await asCustomer(ana, '{ notification { customer_id } }'))).toBe('validation-failed');
    expect(errorCode(await asCustomer(ana, '{ notification { sent_count } }'))).toBe('validation-failed');
  });

  it('customer cannot write Notificaciones and the Administrador cannot read them', async () => {
    const customerToken = await signTestJwt({ role: 'customer', userId: crypto.randomUUID() });
    expect((await rootFieldNames(customerToken, 'mutationType')).filter((name) => /notification/.test(name))).toEqual([]);
    const adminToken = await signTestJwt();
    expect((await rootFieldNames(adminToken, 'queryType')).filter((name) => /^notification/.test(name))).toEqual([]);
    expect((await rootFieldNames(adminToken, 'mutationType')).filter((name) => /notification/.test(name))).toEqual([]);
  });

  it.each(['administrator', 'customer'] as Role[])('push_subscription is not part of the %s schema', async (role) => {
    const token = await signTestJwt({ role, userId: crypto.randomUUID() });
    const mentions = expect.arrayContaining([expect.stringMatching(/push_subscription/)]);
    expect(await rootFieldNames(token, 'queryType')).not.toEqual(mentions);
    expect(await rootFieldNames(token, 'mutationType')).not.toEqual(mentions);
    expect(await typeNames(token)).not.toEqual(mentions);
  });
});
