import type { HasuraRequest } from '../hasura.ts';

/** Fields of a new Cliente (already validated and normalized by the route). */
export interface NewCustomer {
  name: string;
  /** 8 digits. */
  phone: string;
  nationalId: string | null;
  /** ISO date (`2000-01-31`). */
  birthDate: string | null;
  emergencyContactName: string | null;
  /** 8 digits. */
  emergencyContactPhone: string | null;
  notes: string | null;
  /** Modalidad habitual (`plan.id`), preselected when registering the Cliente's Pagos. */
  usualPlanId: string | null;
}

/** Thrown by `CustomerStore.create` when `usualPlanId` is not an existing Modalidad. */
export class UnknownPlanError extends Error {
  constructor() {
    super('La Modalidad habitual no existe');
    this.name = 'UnknownPlanError';
  }
}

/** Persistence port for `customer`; swapped for an in-memory fake in unit tests. */
export interface CustomerStore {
  /**
   * Inserts the Cliente with `must_change_password = true`. Returns `null` (and inserts nothing)
   * when another Cliente already has that phone. Throws `UnknownPlanError` when `usualPlanId` does not exist.
   */
  create(customer: NewCustomer, passwordHash: string): Promise<{ id: string } | null>;
  /** Replaces the password and sets `must_change_password = true`. `false` when the Cliente does not exist. */
  resetAccess(id: string, passwordHash: string): Promise<boolean>;
}

export function hasuraCustomerStore(request: HasuraRequest): CustomerStore {
  return {
    async create(customer, passwordHash) {
      // on_conflict with no update columns returns null instead of failing when the phone exists.
      const insert = request<{ insert_customer_one: { id: string } | null }>(
        `mutation CreateCustomer($object: customer_insert_input!) {
          insert_customer_one(
            object: $object
            on_conflict: { constraint: customer_phone_key, update_columns: [] }
          ) { id }
        }`,
        {
          object: {
            name: customer.name,
            phone: customer.phone,
            national_id: customer.nationalId,
            birth_date: customer.birthDate,
            emergency_contact_name: customer.emergencyContactName,
            emergency_contact_phone: customer.emergencyContactPhone,
            notes: customer.notes,
            usual_plan_id: customer.usualPlanId,
            password_hash: passwordHash,
            must_change_password: true,
          },
        },
      );
      try {
        return (await insert).insert_customer_one;
      } catch (error) {
        if (error instanceof Error && error.message.includes('customer_usual_plan_id_fkey')) throw new UnknownPlanError();
        throw error;
      }
    },

    async resetAccess(id, passwordHash) {
      const data = await request<{ update_customer_by_pk: { id: string } | null }>(
        `mutation ResetCustomerAccess($id: uuid!, $passwordHash: String!) {
          update_customer_by_pk(
            pk_columns: { id: $id }
            _set: { password_hash: $passwordHash, must_change_password: true }
          ) { id }
        }`,
        { id, passwordHash },
      );
      return data.update_customer_by_pk !== null;
    },
  };
}
