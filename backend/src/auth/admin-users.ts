import type { HasuraRequest } from '../hasura.ts';

/**
 * Persistence port for `admin_user` used at boot (initial Administrador); swapped for an in-memory fake in
 * unit tests. Login and password changes go through `AccountStore` (`accounts.ts`).
 */
export interface AdminUserStore {
  count(): Promise<number>;
  create(username: string, passwordHash: string): Promise<void>;
}

export function hasuraAdminUserStore(request: HasuraRequest): AdminUserStore {
  return {
    async count() {
      const data = await request<{ admin_user_aggregate: { aggregate: { count: number } } }>(
        `query CountAdminUsers { admin_user_aggregate { aggregate { count } } }`,
      );
      return data.admin_user_aggregate.aggregate.count;
    },

    async create(username, passwordHash) {
      // on_conflict keeps concurrent boots (several instances) idempotent.
      await request(
        `mutation CreateAdminUser($username: String!, $passwordHash: String!) {
          insert_admin_user_one(
            object: { username: $username, password_hash: $passwordHash }
            on_conflict: { constraint: admin_user_username_key, update_columns: [] }
          ) { id }
        }`,
        { username, passwordHash },
      );
    },
  };
}
