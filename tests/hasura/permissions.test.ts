import { describe, expect, it } from 'vitest';
import { graphql, rootFieldNames, signTestJwt, typeNames, type Role } from '../helpers/hasura.ts';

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
