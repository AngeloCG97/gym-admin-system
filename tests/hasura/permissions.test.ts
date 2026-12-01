import { afterAll, describe, expect, it } from 'vitest';
import { asAdmin, asRoot, graphql, rootFieldNames, signTestJwt, typeNames, type Role } from '../helpers/hasura.ts';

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
