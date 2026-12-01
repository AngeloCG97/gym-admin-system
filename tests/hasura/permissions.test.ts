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

// 2098-03-03 and 2098-03-10 are Mondays (ISO weekday 1).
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
