import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env } from '../helpers/env.ts';
import { asRoot } from '../helpers/hasura.ts';

/** POST /customers and POST /customers/{id}/reset-access end to end (Hapi → Hasura → Postgres). */

const PHONE = '79991001';
let token: string;
const created: string[] = [];

function post(path: string, body: unknown, auth: string | null = token) {
  return fetch(`${env.apiUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body),
  });
}

async function storedAccess(id: string) {
  const result = await asRoot<{ customer_by_pk: { phone: string; password_hash: string; must_change_password: boolean } }>(
    `query ($id: uuid!) { customer_by_pk(id: $id) { phone password_hash must_change_password } }`,
    { id },
  );
  return result.data!.customer_by_pk;
}

beforeAll(async () => {
  const response = await fetch(`${env.apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: env.adminUsername, password: env.adminPassword }),
  });
  token = ((await response.json()) as { token: string }).token;
});

afterAll(async () => {
  await asRoot(`mutation ($ids: [uuid!]!) { delete_customer(where: { id: { _in: $ids } }) { affected_rows } }`, {
    ids: created,
  });
});

describe('POST /customers', () => {
  it('creates the Cliente with a normalized phone and a hashed Contraseña temporal', async () => {
    const response = await post('/customers', { name: 'Ana API', phone: '7999-1001', birthDate: '1990-05-31' });
    expect(response.status).toBe(201);
    const { id, temporaryPassword } = (await response.json()) as { id: string; temporaryPassword: string };
    created.push(id);
    expect(temporaryPassword).toMatch(/^[2-9a-hjkmnp-z]{6}$/);

    const stored = await storedAccess(id);
    expect(stored.phone).toBe(PHONE);
    expect(stored.must_change_password).toBe(true);
    expect(stored.password_hash).toMatch(/^\$2[aby]\$/);
    expect(stored.password_hash).not.toContain(temporaryPassword);
  });

  it('answers 409 with a clear message for a repeated phone', async () => {
    const response = await post('/customers', { name: 'Otra', phone: `+506 ${PHONE}` });
    expect(response.status).toBe(409);
    expect(((await response.json()) as { message: string }).message).toBe('Ya existe un Cliente con el teléfono 7999-1001');
  });

  it('answers 401 without a token', async () => {
    const response = await post('/customers', { name: 'Sin sesión', phone: '79991002' }, null);
    expect(response.status).toBe(401);
  });

  it('stores the Modalidad habitual, and answers 400 for an unknown one', async () => {
    const plan = await asRoot<{ insert_plan_one: { id: string } }>(
      `mutation ($name: String!) { insert_plan_one(object: { name: $name, days: 30, price: 20000 }) { id } }`,
      { name: `Mensual API ${Date.now()}` },
    );
    const planId = plan.data!.insert_plan_one.id;
    const ids: string[] = [];
    try {
      const response = await post('/customers', { name: 'Con Modalidad', phone: '79991003', usualPlanId: planId });
      expect(response.status).toBe(201);
      const { id } = (await response.json()) as { id: string };
      ids.push(id);
      const stored = await asRoot<{ customer_by_pk: { usual_plan_id: string } }>(
        `query ($id: uuid!) { customer_by_pk(id: $id) { usual_plan_id } }`,
        { id },
      );
      expect(stored.data!.customer_by_pk.usual_plan_id).toBe(planId);

      const unknown = await post('/customers', { name: 'Sin Modalidad', phone: '79991004', usualPlanId: crypto.randomUUID() });
      expect(unknown.status).toBe(400);
      expect(((await unknown.json()) as { message: string }).message).toBe('La Modalidad habitual no existe');
    } finally {
      await asRoot(`mutation ($ids: [uuid!]!) { delete_customer(where: { id: { _in: $ids } }) { affected_rows } }`, { ids });
      await asRoot(`mutation ($id: uuid!) { delete_plan_by_pk(id: $id) { id } }`, { id: planId });
    }
  });
});

describe('POST /customers/{id}/reset-access', () => {
  it('replaces the password and sets must_change_password', async () => {
    const id = created[0]!;
    await asRoot(`mutation ($id: uuid!) { update_customer_by_pk(pk_columns: { id: $id }, _set: { must_change_password: false }) { id } }`, {
      id,
    });
    const before = await storedAccess(id);

    const response = await post(`/customers/${id}/reset-access`, {});
    expect(response.status).toBe(200);
    expect(((await response.json()) as { temporaryPassword: string }).temporaryPassword).toHaveLength(6);

    const after = await storedAccess(id);
    expect(after.must_change_password).toBe(true);
    expect(after.password_hash).not.toBe(before.password_hash);
  });

  it('answers 404 for an unknown Cliente', async () => {
    const response = await post('/customers/00000000-0000-4000-8000-000000000000/reset-access', {});
    expect(response.status).toBe(404);
  });
});
