import { describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/auth/passwords.ts';
import { ADMIN_ROLE, signAccessToken, type Role } from '../src/auth/tokens.ts';
import { formatPhone, normalizePhone } from '../src/customers/phone.ts';
import { UnknownPlanError, type CustomerStore, type NewCustomer } from '../src/customers/store.ts';
import {
  generateTemporaryPassword,
  TEMPORARY_PASSWORD_ALPHABET,
  TEMPORARY_PASSWORD_LENGTH,
} from '../src/customers/temporary-password.ts';
import { createServer } from '../src/server.ts';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const UNKNOWN_PLAN_ID = '44444444-4444-4444-8444-444444444444';

interface StoredCustomer extends NewCustomer {
  id: string;
  passwordHash: string;
  mustChangePassword: boolean;
}

function memoryCustomers(rows: StoredCustomer[] = []): CustomerStore & { rows: StoredCustomer[] } {
  return {
    rows,
    async create(customer, passwordHash) {
      if (rows.some((r) => r.phone === customer.phone)) return null;
      if (customer.usualPlanId === UNKNOWN_PLAN_ID) throw new UnknownPlanError();
      const id = `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`;
      rows.push({ ...customer, id, passwordHash, mustChangePassword: true });
      return { id };
    },
    async resetAccess(id, passwordHash) {
      const row = rows.find((r) => r.id === id);
      if (!row) return false;
      row.passwordHash = passwordHash;
      row.mustChangePassword = true;
      return true;
    },
  };
}

function buildServer(customers: CustomerStore) {
  return createServer({
    config: {
      port: 0,
      host: 'localhost',
      corsOrigins: ['http://localhost:3000'],
      jwt: { secret: JWT_SECRET, expiresInSeconds: 3600 },
    },
    adminUsers: { findByUsername: async () => null, count: async () => 1, create: async () => {} },
    customers,
  });
}

async function bearer(role: Role = ADMIN_ROLE) {
  const { token } = await signAccessToken({ id: 'admin-1', name: 'admin', role }, { secret: JWT_SECRET, expiresInSeconds: 3600 });
  return `Bearer ${token}`;
}

function message(res: { payload: string }) {
  return (JSON.parse(res.payload) as { message: string }).message;
}

describe('normalizePhone', () => {
  it.each([
    ['88887777', '88887777'],
    ['8888-7777', '88887777'],
    [' 8888 7777 ', '88887777'],
    ['+506 8888-7777', '88887777'],
    ['506 8888 7777', '88887777'],
    ['(506) 8888.7777', '88887777'],
  ])('normalizes %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '8888-777', '888877771', 'abcdefgh', '+1 8888 7777', '8888/7777'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('formats 8 digits with a dash', () => {
    expect(formatPhone('88887777')).toBe('8888-7777');
  });
});

describe('generateTemporaryPassword', () => {
  it('has 6 characters from the alphabet without ambiguous ones', () => {
    for (let i = 0; i < 200; i++) {
      const password = generateTemporaryPassword();
      expect(password).toHaveLength(TEMPORARY_PASSWORD_LENGTH);
      for (const c of password) expect(TEMPORARY_PASSWORD_ALPHABET).toContain(c);
      expect(password).not.toMatch(/[0O1lIio]/);
    }
  });

  it('uses the random source for every character', () => {
    expect(generateTemporaryPassword(() => 0)).toBe('222222');
    expect(generateTemporaryPassword((max) => max - 1)).toBe('zzzzzz');
  });
});

describe('POST /customers', () => {
  const payload = { name: ' Ana Soto ', phone: '8888-7777' };

  it('creates the Cliente with a hashed Contraseña temporal, returned once', async () => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer() },
      payload: { ...payload, nationalId: ' 1-1111-1111 ', birthDate: '1990-05-31', emergencyContactName: '', notes: '  ' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.result as { id: string; temporaryPassword: string };
    expect(body.id).toBe(store.rows[0]!.id);
    expect(body.temporaryPassword).toMatch(/^[2-9a-hjkmnp-z]{6}$/);
    const row = store.rows[0]!;
    expect(row).toMatchObject({
      name: 'Ana Soto',
      phone: '88887777',
      nationalId: '1-1111-1111',
      birthDate: '1990-05-31',
      emergencyContactName: null,
      emergencyContactPhone: null,
      notes: null,
      usualPlanId: null,
      mustChangePassword: true,
    });
    expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await verifyPassword(body.temporaryPassword, row.passwordHash)).toBe(true);
  });

  it('normalizes the emergency contact phone', async () => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer() },
      payload: { ...payload, emergencyContactName: 'Luis', emergencyContactPhone: '7000 1234' },
    });
    expect(res.statusCode).toBe(201);
    expect(store.rows[0]).toMatchObject({ emergencyContactName: 'Luis', emergencyContactPhone: '70001234' });
  });

  it('stores the Modalidad habitual (usualPlanId)', async () => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer() },
      payload: { ...payload, usualPlanId: PLAN_ID },
    });
    expect(res.statusCode).toBe(201);
    expect(store.rows[0]!.usualPlanId).toBe(PLAN_ID);
  });

  it('returns 400 when the Modalidad habitual does not exist', async () => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer() },
      payload: { ...payload, usualPlanId: UNKNOWN_PLAN_ID },
    });
    expect(res.statusCode).toBe(400);
    expect(message(res)).toBe('La Modalidad habitual no existe');
  });

  it('returns 409 with a clear message when the phone is taken', async () => {
    const store = memoryCustomers();
    const server = buildServer(store);
    const headers = { authorization: await bearer() };
    await server.inject({ method: 'POST', url: '/customers', headers, payload });
    const res = await server.inject({ method: 'POST', url: '/customers', headers, payload: { name: 'Otra', phone: '88887777' } });
    expect(res.statusCode).toBe(409);
    expect(message(res)).toBe('Ya existe un Cliente con el teléfono 8888-7777');
    expect(store.rows).toHaveLength(1);
  });

  it.each([
    [{ phone: '88887777' }, 'El nombre es obligatorio'],
    [{ name: '  ', phone: '88887777' }, 'El nombre es obligatorio'],
    [{ name: 'Ana' }, 'El teléfono es obligatorio'],
    [{ name: 'Ana', phone: '8888-777' }, 'El teléfono debe tener 8 dígitos'],
    [{ name: 'Ana', phone: '88887777', emergencyContactPhone: '123' }, 'El teléfono del contacto de emergencia debe tener 8 dígitos'],
    [{ name: 'Ana', phone: '88887777', birthDate: '1990-02-30' }, 'La fecha de nacimiento no es válida'],
    [{ name: 'Ana', phone: '88887777', birthDate: '31/05/1990' }, 'La fecha de nacimiento no es válida'],
    [{ name: 'Ana', phone: '88887777', usualPlanId: 'mensual' }, 'La Modalidad habitual no es válida'],
  ])('returns 400 for %j', async (body, expected) => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer() },
      payload: body,
    });
    expect(res.statusCode).toBe(400);
    expect(message(res)).toBe(expected);
    expect(store.rows).toHaveLength(0);
  });

  it('returns 401 without a token, even with an invalid payload', async () => {
    const res = await buildServer(memoryCustomers()).inject({ method: 'POST', url: '/customers', payload: {} });
    expect(res.statusCode).toBe(401);
  });

  it('returns 403 for a role other than administrator', async () => {
    const store = memoryCustomers();
    const res = await buildServer(store).inject({
      method: 'POST',
      url: '/customers',
      headers: { authorization: await bearer('customer' as Role) },
      payload,
    });
    // `customer` is not an issued role yet (T03), so its token is rejected as invalid (401);
    // once T03 adds it to ROLES this becomes 403. Either way nothing is created.
    expect([401, 403]).toContain(res.statusCode);
    expect(store.rows).toHaveLength(0);
  });
});

describe('POST /customers/{id}/reset-access', () => {
  const existing = (): StoredCustomer => ({
    id: CUSTOMER_ID,
    name: 'Ana',
    phone: '88887777',
    nationalId: null,
    birthDate: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    notes: null,
    usualPlanId: null,
    passwordHash: 'old-hash',
    mustChangePassword: false,
  });

  it('sets a new Contraseña temporal and must_change_password', async () => {
    const store = memoryCustomers([existing()]);
    const res = await buildServer(store).inject({
      method: 'POST',
      url: `/customers/${CUSTOMER_ID}/reset-access`,
      headers: { authorization: await bearer() },
    });
    expect(res.statusCode).toBe(200);
    const { temporaryPassword } = res.result as { temporaryPassword: string };
    expect(temporaryPassword).toHaveLength(6);
    expect(store.rows[0]!.mustChangePassword).toBe(true);
    expect(await verifyPassword(temporaryPassword, store.rows[0]!.passwordHash)).toBe(true);
  });

  it.each([['22222222-2222-4222-8222-222222222222'], ['not-a-uuid']])('returns 404 for unknown id %s', async (id) => {
    const res = await buildServer(memoryCustomers([existing()])).inject({
      method: 'POST',
      url: `/customers/${id}/reset-access`,
      headers: { authorization: await bearer() },
    });
    expect(res.statusCode).toBe(404);
    expect(message(res)).toBe('Cliente no encontrado');
  });

  it('returns 401 without a token and leaves the password alone', async () => {
    const store = memoryCustomers([existing()]);
    const res = await buildServer(store).inject({ method: 'POST', url: `/customers/${CUSTOMER_ID}/reset-access` });
    expect(res.statusCode).toBe(401);
    expect(store.rows[0]!.passwordHash).toBe('old-hash');
  });
});
