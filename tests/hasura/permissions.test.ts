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
