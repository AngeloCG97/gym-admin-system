import { decodeJwt, jwtVerify } from 'jose';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Account } from '../src/auth/accounts.ts';
import type { AdminUserStore } from '../src/auth/admin-users.ts';
import { ensureInitialAdmin } from '../src/auth/initial-admin.ts';
import { hashPassword, verifyPassword } from '../src/auth/passwords.ts';
import {
  ADMIN_ROLE,
  CUSTOMER_ROLE,
  HASURA_CLAIMS_NAMESPACE,
  ROLES,
  requireRole,
  signAccessToken,
  type Role,
} from '../src/auth/tokens.ts';
import { INVALID_CREDENTIALS_MESSAGE, WRONG_CURRENT_PASSWORD_MESSAGE } from '../src/routes/auth.ts';
import { buildTestServer, JWT_SECRET, memoryAccounts } from './fakes.ts';

const ADMIN_ID = '00000000-0000-0000-0000-000000000001';
const CUSTOMER_ID = '00000000-0000-4000-8000-000000000002';

function memoryAdminUsers(users: { username: string; passwordHash: string }[] = []): AdminUserStore & {
  users: { username: string; passwordHash: string }[];
} {
  return {
    users,
    async count() {
      return users.length;
    },
    async create(username, passwordHash) {
      users.push({ username, passwordHash });
    },
  };
}

// bcrypt is slow: hash once for all tests and copy the accounts per test (change-password mutates them).
const ADMIN_HASH = hashPassword('s3creta');
const CUSTOMER_HASH = hashPassword('temp22');

async function freshAccounts() {
  const accounts: Account[] = [
    { id: ADMIN_ID, role: ADMIN_ROLE, name: 'ana', passwordHash: await ADMIN_HASH, mustChangePassword: false },
    // The fake looks Clientes up by `name` = phone.
    { id: CUSTOMER_ID, role: CUSTOMER_ROLE, name: '88887777', passwordHash: await CUSTOMER_HASH, mustChangePassword: true },
  ];
  return memoryAccounts(accounts);
}

function login(accounts: ReturnType<typeof memoryAccounts>, payload: object) {
  return buildTestServer({ accounts }).inject({ method: 'POST', url: '/auth/login', payload });
}

async function bearer(role: Role, id: string) {
  const { token } = await signAccessToken({ id, name: 'x', role }, { secret: JWT_SECRET, expiresInSeconds: 3600 });
  return `Bearer ${token}`;
}

function message(res: { payload: string }) {
  return (JSON.parse(res.payload) as { message: string }).message;
}

describe('POST /auth/login', () => {
  let accounts: ReturnType<typeof memoryAccounts>;
  beforeEach(async () => {
    accounts = await freshAccounts();
  });

  it('returns an administrator JWT with an expiration for valid credentials', async () => {
    const res = await login(accounts, { username: 'ana', password: 's3creta' });

    expect(res.statusCode).toBe(200);
    const body = res.result as { token: string; expiresAt: string; role: string; mustChangePassword: boolean };
    expect(body.role).toBe('administrator');
    expect(body.mustChangePassword).toBe(false);
    const { payload } = await jwtVerify(body.token, new TextEncoder().encode(JWT_SECRET));
    expect(payload[HASURA_CLAIMS_NAMESPACE]).toEqual({
      'x-hasura-default-role': 'administrator',
      'x-hasura-allowed-roles': ['administrator'],
      'x-hasura-user-id': ADMIN_ID,
    });
    expect(payload.exp).toBe(payload.iat! + 3600);
    expect(new Date(body.expiresAt).getTime()).toBe(decodeJwt(body.token).exp! * 1000);
  });

  it.each(['88887777', '8888-7777', ' 8888 7777 ', '+506 8888-7777'])(
    'logs a Cliente in by phone (%j) with role customer and mustChangePassword',
    async (phone) => {
      const res = await login(accounts, { username: phone, password: 'temp22' });
      expect(res.statusCode).toBe(200);
      const body = res.result as { token: string; role: string; mustChangePassword: boolean };
      expect(body.role).toBe('customer');
      expect(body.mustChangePassword).toBe(true);
      const { payload } = await jwtVerify(body.token, new TextEncoder().encode(JWT_SECRET));
      expect(payload[HASURA_CLAIMS_NAMESPACE]).toEqual({
        'x-hasura-default-role': 'customer',
        'x-hasura-allowed-roles': ['customer'],
        'x-hasura-user-id': CUSTOMER_ID,
      });
    },
  );

  it.each([
    ['wrong password', { username: 'ana', password: 'nope' }],
    ['unknown user', { username: 'otra', password: 's3creta' }],
    ['wrong Cliente password', { username: '8888-7777', password: 'nope' }],
    ['unknown phone', { username: '7777-6666', password: 'temp22' }],
    ['Administrador password with a Cliente phone', { username: '88887777', password: 's3creta' }],
  ])('returns 401 with a generic message for %s', async (_case, payload) => {
    const res = await login(accounts, payload);
    expect(res.statusCode).toBe(401);
    expect(message(res)).toBe(INVALID_CREDENTIALS_MESSAGE);
  });

  it('returns 400 when fields are missing', async () => {
    const res = await login(accounts, { username: 'ana' });
    expect(res.statusCode).toBe(400);
  });

  it('only allows the configured CORS origin', async () => {
    const server = buildTestServer();
    const allowed = await server.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'POST' },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const denied = await server.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('POST /auth/change-password', () => {
  let accounts: ReturnType<typeof memoryAccounts>;
  beforeEach(async () => {
    accounts = await freshAccounts();
  });

  async function changePassword(authorization: string | undefined, payload: object) {
    return buildTestServer({ accounts }).inject({
      method: 'POST',
      url: '/auth/change-password',
      headers: authorization ? { authorization } : {},
      payload,
    });
  }

  const customer = () => accounts.accounts.find((a) => a.id === CUSTOMER_ID)!;
  const admin = () => accounts.accounts.find((a) => a.id === ADMIN_ID)!;

  it('changes the Cliente password and clears must_change_password', async () => {
    const res = await changePassword(await bearer(CUSTOMER_ROLE, CUSTOMER_ID), {
      currentPassword: 'temp22',
      newPassword: 'mi-clave',
    });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual({ mustChangePassword: false });
    expect(customer().mustChangePassword).toBe(false);
    expect(await verifyPassword('mi-clave', customer().passwordHash)).toBe(true);

    const relogin = await login(accounts, { username: '88887777', password: 'mi-clave' });
    expect((relogin.result as { mustChangePassword: boolean }).mustChangePassword).toBe(false);
  });

  it('lets the Administrador change their own password', async () => {
    const res = await changePassword(await bearer(ADMIN_ROLE, ADMIN_ID), {
      currentPassword: 's3creta',
      newPassword: 'nueva-clave',
    });
    expect(res.statusCode).toBe(200);
    expect(await verifyPassword('nueva-clave', admin().passwordHash)).toBe(true);
    expect(customer().mustChangePassword).toBe(true);
  });

  it('accepts exactly 6 characters and rejects 5 with a Spanish message', async () => {
    const auth = await bearer(CUSTOMER_ROLE, CUSTOMER_ID);
    const short = await changePassword(auth, { currentPassword: 'temp22', newPassword: '12345' });
    expect(short.statusCode).toBe(400);
    expect(message(short)).toBe('La nueva contraseña debe tener al menos 6 caracteres');
    expect(customer().mustChangePassword).toBe(true);

    const ok = await changePassword(auth, { currentPassword: 'temp22', newPassword: '123456' });
    expect(ok.statusCode).toBe(200);
  });

  it('rejects a wrong current password with 400 (not 401) and changes nothing', async () => {
    const before = customer().passwordHash;
    const res = await changePassword(await bearer(CUSTOMER_ROLE, CUSTOMER_ID), {
      currentPassword: 'otra',
      newPassword: 'mi-clave',
    });
    expect(res.statusCode).toBe(400);
    expect(message(res)).toBe(WRONG_CURRENT_PASSWORD_MESSAGE);
    expect(customer().passwordHash).toBe(before);
    expect(customer().mustChangePassword).toBe(true);
  });

  it('uses the account of the token, never one from the payload', async () => {
    const res = await changePassword(await bearer(CUSTOMER_ROLE, CUSTOMER_ID), {
      currentPassword: 'temp22',
      newPassword: 'mi-clave',
      id: ADMIN_ID,
    });
    expect(res.statusCode).toBe(200);
    expect(await verifyPassword('s3creta', admin().passwordHash)).toBe(true);
  });

  it('requires a session (401 without token, even with a bad payload)', async () => {
    expect((await changePassword(undefined, {})).statusCode).toBe(401);
  });

  it('answers 401 when the account of the token no longer exists', async () => {
    const res = await changePassword(await bearer(CUSTOMER_ROLE, '00000000-0000-4000-8000-000000000099'), {
      currentPassword: 'temp22',
      newPassword: 'mi-clave',
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('GET /public/gym-contact', () => {
  it('returns only the WhatsApp of the Gimnasio, without a session', async () => {
    const res = await buildTestServer({ gymContact: { whatsapp: async () => '88112233' } }).inject({
      method: 'GET',
      url: '/public/gym-contact',
    });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual({ whatsapp: '88112233' });
  });

  it('returns null when it is not configured', async () => {
    const res = await buildTestServer().inject({ method: 'GET', url: '/public/gym-contact' });
    expect(res.result).toEqual({ whatsapp: null });
  });
});

describe('GET /public/gym-profile', () => {
  it('returns the public profile without a session, for today in Costa Rica', async () => {
    const days: string[] = [];
    const profile = {
      contact: { whatsapp: '88112233', address: 'Cairo, Siquirres' },
      plans: [{ name: 'Mensual', days: 30, price: 20000 }],
      weeklyHours: [],
      weeklyClasses: [],
      openingHours: [],
      classes: [],
    };
    const res = await buildTestServer({
      gymProfile: {
        profile: async (today) => {
          days.push(today);
          return profile;
        },
      },
      // 2026-12-16 03:00 UTC is still 2026-12-15 (21:00) in Costa Rica.
      now: () => new Date('2026-12-16T03:00:00Z'),
    }).inject({ method: 'GET', url: '/public/gym-profile' });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual(profile);
    expect(days).toEqual(['2026-12-15']);
  });
});

describe('GET /health', () => {
  it('responds ok', async () => {
    const res = await buildTestServer().inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual({ status: 'ok' });
  });
});

describe('ensureInitialAdmin', () => {
  it('creates the admin with a bcrypt hash when there are no admins', async () => {
    const store = memoryAdminUsers();
    expect(await ensureInitialAdmin(store, { username: 'admin', password: 'pw' })).toBe(true);
    expect(store.users).toHaveLength(1);
    expect(store.users[0]!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await verifyPassword('pw', store.users[0]!.passwordHash)).toBe(true);
  });

  it('does nothing when an admin already exists', async () => {
    const store = memoryAdminUsers([{ username: 'ana', passwordHash: 'h' }]);
    expect(await ensureInitialAdmin(store, { username: 'admin', password: 'pw' })).toBe(false);
    expect(store.users).toHaveLength(1);
  });
});

describe('ROLES', () => {
  it("never includes Hasura's superuser role `admin`", () => {
    expect(ROLES).not.toContain('admin');
  });

  it('are the Administrador and the Cliente', () => {
    expect(ROLES).toEqual(['administrator', 'customer']);
  });
});

describe('requireRole', () => {
  const jwt = { secret: JWT_SECRET, expiresInSeconds: 3600 };
  const principal = { id: 'user-1', name: 'admin', role: ADMIN_ROLE } as const;

  it('returns the user id and role of a valid token with an allowed role', async () => {
    const { token } = await signAccessToken(principal, jwt);
    expect(await requireRole(`Bearer ${token}`, JWT_SECRET, [ADMIN_ROLE])).toEqual({ id: 'user-1', role: 'administrator' });
  });

  it('rejects a missing header with 401', async () => {
    await expect(requireRole(undefined, JWT_SECRET, [ADMIN_ROLE])).rejects.toMatchObject({
      output: { statusCode: 401 },
    });
  });

  it('rejects a token signed with another secret or already expired with 401', async () => {
    const other = await signAccessToken(principal, { ...jwt, secret: 'another-secret-that-is-at-least-32-chars' });
    await expect(requireRole(`Bearer ${other.token}`, JWT_SECRET, [ADMIN_ROLE])).rejects.toMatchObject({
      output: { statusCode: 401 },
    });
    const expired = await signAccessToken(principal, { ...jwt, now: new Date(Date.now() - 2 * 3600 * 1000) });
    await expect(requireRole(`Bearer ${expired.token}`, JWT_SECRET, [ADMIN_ROLE])).rejects.toMatchObject({
      output: { statusCode: 401 },
    });
  });

  it('rejects a role that is not allowed with 403', async () => {
    const { token } = await signAccessToken(principal, jwt);
    await expect(requireRole(`Bearer ${token}`, JWT_SECRET, [])).rejects.toMatchObject({
      output: { statusCode: 403 },
    });
  });

  it('rejects a Cliente token on an Administrador-only check with 403', async () => {
    const { token } = await signAccessToken({ ...principal, role: CUSTOMER_ROLE }, jwt);
    await expect(requireRole(`Bearer ${token}`, JWT_SECRET, [ADMIN_ROLE])).rejects.toMatchObject({
      output: { statusCode: 403 },
    });
  });
});
