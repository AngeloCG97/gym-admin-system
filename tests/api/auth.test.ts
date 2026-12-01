import { decodeJwt } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../helpers/env.ts';
import { asRoot, graphql } from '../helpers/hasura.ts';

/** End-to-end login and password change through Hapi: the issued token must be accepted by Hasura. */

interface LoginResult {
  token: string;
  expiresAt: string;
  role: string;
  mustChangePassword: boolean;
}

function login(username: string, password: string) {
  return fetch(`${env.apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

async function loginOk(username: string, password: string) {
  const response = await login(username, password);
  expect(response.status).toBe(200);
  return (await response.json()) as LoginResult;
}

function changePassword(token: string | null, body: unknown) {
  return fetch(`${env.apiUrl}/auth/change-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

describe('POST /auth/login', () => {
  it('logs in the initial Administrador with role administrator and returns a token Hasura accepts', async () => {
    const { token, expiresAt, role, mustChangePassword } = await loginOk(env.adminUsername, env.adminPassword);
    expect(role).toBe('administrator');
    expect(mustChangePassword).toBe(false);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(decodeJwt(token)['https://hasura.io/jwt/claims']).toMatchObject({
      'x-hasura-default-role': 'administrator',
      'x-hasura-allowed-roles': ['administrator'],
    });

    const result = await graphql('{ __typename }', { auth: { token } });
    expect(result.errors).toBeUndefined();
  });

  it('returns 401 with a generic message for bad credentials', async () => {
    const response = await login(env.adminUsername, 'wrong-password');
    expect(response.status).toBe(401);
    expect(((await response.json()) as { message: string }).message).toBe('Usuario o contraseña incorrectos');
  });

  it('allows the configured CORS origin', async () => {
    const response = await fetch(`${env.apiUrl}/auth/login`, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'POST' },
    });
    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
  });
});

describe('Cliente access (login by phone + mandatory password change)', () => {
  const PHONE = '79992001';
  let customerId: string;
  let temporaryPassword: string;

  beforeAll(async () => {
    const admin = await loginOk(env.adminUsername, env.adminPassword);
    const response = await fetch(`${env.apiUrl}/customers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ name: 'Cliente Acceso', phone: PHONE }),
    });
    expect(response.status).toBe(201);
    ({ id: customerId, temporaryPassword } = (await response.json()) as { id: string; temporaryPassword: string });
  });

  afterAll(async () => {
    await asRoot(`mutation ($id: uuid!) { delete_customer_by_pk(id: $id) { id } }`, { id: customerId });
  });

  it('logs in with the phone in any format and the Contraseña temporal, as customer', async () => {
    const result = await loginOk('7999-2001', temporaryPassword);
    expect(result.role).toBe('customer');
    expect(result.mustChangePassword).toBe(true);
    expect(decodeJwt(result.token)['https://hasura.io/jwt/claims']).toEqual({
      'x-hasura-default-role': 'customer',
      'x-hasura-allowed-roles': ['customer'],
      'x-hasura-user-id': customerId,
    });

    // Hasura accepts the token and shows the Cliente only their own row.
    const me = await graphql<{ customer: { id: string }[] }>('{ customer { id } }', { auth: { token: result.token } });
    expect(me.errors).toBeUndefined();
    expect(me.data!.customer).toEqual([{ id: customerId }]);
  });

  it('answers the same generic message for an unknown phone and a wrong password', async () => {
    for (const [username, password] of [
      ['7999-2999', temporaryPassword],
      [PHONE, 'incorrecta'],
    ] as const) {
      const response = await login(username, password);
      expect(response.status).toBe(401);
      expect(((await response.json()) as { message: string }).message).toBe('Usuario o contraseña incorrectos');
    }
  });

  it('cannot use an Administrador-only endpoint (403)', async () => {
    const { token } = await loginOk(PHONE, temporaryPassword);
    const response = await fetch(`${env.apiUrl}/customers/${customerId}/reset-access`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(403);
  });

  it('changes the password: validates, clears must_change_password and the new one works', async () => {
    const { token } = await loginOk(PHONE, temporaryPassword);

    const short = await changePassword(token, { currentPassword: temporaryPassword, newPassword: '12345' });
    expect(short.status).toBe(400);
    expect(((await short.json()) as { message: string }).message).toBe(
      'La nueva contraseña debe tener al menos 6 caracteres',
    );

    const wrong = await changePassword(token, { currentPassword: 'incorrecta', newPassword: 'mi-clave-1' });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { message: string }).message).toBe('La contraseña actual no es correcta');

    const ok = await changePassword(token, { currentPassword: temporaryPassword, newPassword: 'mi-clave-1' });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ mustChangePassword: false });

    const stored = await asRoot<{ customer_by_pk: { must_change_password: boolean } }>(
      `query ($id: uuid!) { customer_by_pk(id: $id) { must_change_password } }`,
      { id: customerId },
    );
    expect(stored.data!.customer_by_pk.must_change_password).toBe(false);

    expect((await login(PHONE, temporaryPassword)).status).toBe(401);
    expect((await loginOk(PHONE, 'mi-clave-1')).mustChangePassword).toBe(false);
  });

  it('requires a session', async () => {
    expect((await changePassword(null, { currentPassword: 'x', newPassword: 'yyyyyy' })).status).toBe(401);
  });
});

describe('POST /auth/change-password as the Administrador', () => {
  const NEW_PASSWORD = 'otra-clave-admin';

  afterAll(async () => {
    // Restore the initial password for the other test files, whatever happened above.
    const response = await login(env.adminUsername, NEW_PASSWORD);
    if (response.ok) {
      const { token } = (await response.json()) as LoginResult;
      await changePassword(token, { currentPassword: NEW_PASSWORD, newPassword: env.adminPassword });
    }
  });

  it('lets the Administrador change their own password', async () => {
    const { token } = await loginOk(env.adminUsername, env.adminPassword);
    const response = await changePassword(token, { currentPassword: env.adminPassword, newPassword: NEW_PASSWORD });
    expect(response.status).toBe(200);
    expect((await login(env.adminUsername, env.adminPassword)).status).toBe(401);
    expect((await loginOk(env.adminUsername, NEW_PASSWORD)).role).toBe('administrator');
  });
});

describe('GET /public/gym-contact', () => {
  it('answers without a session with only the WhatsApp of the Gimnasio (or null)', async () => {
    const response = await fetch(`${env.apiUrl}/public/gym-contact`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['whatsapp']);
    expect(body.whatsapp === null || typeof body.whatsapp === 'string').toBe(true);
  });
});

describe('GET /health', () => {
  it('responds ok', async () => {
    const response = await fetch(`${env.apiUrl}/health`);
    expect(response.status).toBe(200);
  });
});
