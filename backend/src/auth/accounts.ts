import type { HasuraRequest } from '../hasura.ts';
import { ADMIN_ROLE, CUSTOMER_ROLE, type Role } from './tokens.ts';

/**
 * Who can log in: the Administrador (`admin_user`, by username) or a Cliente (`customer`, by phone).
 * `name` becomes the JWT `name` claim (username of the Administrador, name of the Cliente).
 */
export interface Account {
  id: string;
  role: Role;
  name: string;
  passwordHash: string;
  /** Always `false` for the Administrador; `customer.must_change_password` for a Cliente. */
  mustChangePassword: boolean;
}

/** Persistence port for logging in and changing passwords; swapped for an in-memory fake in unit tests. */
export interface AccountStore {
  findAdminByUsername(username: string): Promise<Account | null>;
  /** `phone` is already normalized (8 digits). */
  findCustomerByPhone(phone: string): Promise<Account | null>;
  findById(role: Role, id: string): Promise<Account | null>;
  /**
   * Replaces the password hash. For a Cliente it also sets `must_change_password = false`.
   * `false` when the account does not exist.
   */
  updatePassword(role: Role, id: string, passwordHash: string): Promise<boolean>;
}

interface AdminRow {
  id: string;
  username: string;
  password_hash: string;
}

interface CustomerRow {
  id: string;
  name: string;
  password_hash: string;
  must_change_password: boolean;
}

const adminAccount = (row: AdminRow): Account => ({
  id: row.id,
  role: ADMIN_ROLE,
  name: row.username,
  passwordHash: row.password_hash,
  mustChangePassword: false,
});

const customerAccount = (row: CustomerRow): Account => ({
  id: row.id,
  role: CUSTOMER_ROLE,
  name: row.name,
  passwordHash: row.password_hash,
  mustChangePassword: row.must_change_password,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hasuraAccountStore(request: HasuraRequest): AccountStore {
  return {
    async findAdminByUsername(username) {
      const data = await request<{ admin_user: AdminRow[] }>(
        `query FindAdminAccount($username: String!) {
          admin_user(where: { username: { _eq: $username } }, limit: 1) { id username password_hash }
        }`,
        { username },
      );
      return data.admin_user[0] ? adminAccount(data.admin_user[0]) : null;
    },

    async findCustomerByPhone(phone) {
      const data = await request<{ customer: CustomerRow[] }>(
        `query FindCustomerAccount($phone: String!) {
          customer(where: { phone: { _eq: $phone } }, limit: 1) { id name password_hash must_change_password }
        }`,
        { phone },
      );
      return data.customer[0] ? customerAccount(data.customer[0]) : null;
    },

    async findById(role, id) {
      // The id comes from a verified JWT, but a malformed uuid would make Hasura fail instead of "not found".
      if (!UUID.test(id)) return null;
      if (role === ADMIN_ROLE) {
        const data = await request<{ admin_user_by_pk: AdminRow | null }>(
          `query AdminAccountById($id: uuid!) { admin_user_by_pk(id: $id) { id username password_hash } }`,
          { id },
        );
        return data.admin_user_by_pk ? adminAccount(data.admin_user_by_pk) : null;
      }
      const data = await request<{ customer_by_pk: CustomerRow | null }>(
        `query CustomerAccountById($id: uuid!) {
          customer_by_pk(id: $id) { id name password_hash must_change_password }
        }`,
        { id },
      );
      return data.customer_by_pk ? customerAccount(data.customer_by_pk) : null;
    },

    async updatePassword(role, id, passwordHash) {
      if (!UUID.test(id)) return false;
      if (role === ADMIN_ROLE) {
        const data = await request<{ update_admin_user_by_pk: { id: string } | null }>(
          `mutation UpdateAdminPassword($id: uuid!, $passwordHash: String!) {
            update_admin_user_by_pk(pk_columns: { id: $id }, _set: { password_hash: $passwordHash }) { id }
          }`,
          { id, passwordHash },
        );
        return data.update_admin_user_by_pk !== null;
      }
      const data = await request<{ update_customer_by_pk: { id: string } | null }>(
        `mutation UpdateCustomerPassword($id: uuid!, $passwordHash: String!) {
          update_customer_by_pk(
            pk_columns: { id: $id }
            _set: { password_hash: $passwordHash, must_change_password: false }
          ) { id }
        }`,
        { id, passwordHash },
      );
      return data.update_customer_by_pk !== null;
    },
  };
}
