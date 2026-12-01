import type { Account, AccountStore } from '../src/auth/accounts.ts';
import { createServer, type ServerDeps } from '../src/server.ts';

/** In-memory fakes of the persistence ports and a server built with them (for `server.inject`). */

export const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

export function memoryAccounts(accounts: Account[] = []): AccountStore & { accounts: Account[] } {
  const find = (role: Account['role'], id: string) => accounts.find((a) => a.role === role && a.id === id) ?? null;
  return {
    accounts,
    async findAdminByUsername(username) {
      return accounts.find((a) => a.role === 'administrator' && a.name === username) ?? null;
    },
    /** Fake Clientes keep their phone in `name` (the real store looks up `customer.phone`). */
    async findCustomerByPhone(phone) {
      return accounts.find((a) => a.role === 'customer' && a.name === phone) ?? null;
    },
    async findById(role, id) {
      return find(role, id);
    },
    async updatePassword(role, id, passwordHash) {
      const account = find(role, id);
      if (!account) return false;
      account.passwordHash = passwordHash;
      if (role === 'customer') account.mustChangePassword = false;
      return true;
    },
  };
}

/** Server with harmless defaults for every dependency; pass only the fakes a test cares about. */
export function buildTestServer(deps: Partial<Omit<ServerDeps, 'config'>> = {}) {
  return createServer({
    config: {
      port: 0,
      host: 'localhost',
      corsOrigins: ['http://localhost:3000'],
      jwt: { secret: JWT_SECRET, expiresInSeconds: 3600 },
    },
    customers: { create: async () => null, resetAccess: async () => false },
    accounts: memoryAccounts(),
    gymContact: { whatsapp: async () => null },
    ...deps,
  });
}
