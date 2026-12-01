import { afterAll, describe, expect, it } from 'vitest';
import { asAdmin, asCustomer, asRoot, graphql, rootFieldNames, signTestJwt, typeNames, type Role } from '../helpers/hasura.ts';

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

// A Cliente that does not need to exist: schedule tables are public to every `customer`.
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
