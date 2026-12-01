/** Modalidad (`plan`): GraphQL documents, types and the pure form logic of /modalidades/. */

import { parseColones } from '@/lib/money';

export interface Plan {
  id: string;
  name: string;
  days: number;
  price: number;
}

export interface PlansData {
  plan: Plan[];
}

export const PLANS_QUERY = `
  query Plans {
    plan(order_by: [{ days: desc }, { name: asc }]) { id name days price }
  }
`;

export const INSERT_PLAN = `
  mutation InsertPlan($object: plan_insert_input!) {
    insert_plan_one(object: $object) { id }
  }
`;

export const UPDATE_PLAN = `
  mutation UpdatePlan($id: uuid!, $set: plan_set_input!) {
    update_plan_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  }
`;

export const DELETE_PLAN = `
  mutation DeletePlan($id: uuid!) {
    delete_plan_by_pk(id: $id) { id }
  }
`;

/** "1 día", "30 días". */
export function formatDays(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

export interface PlanFormFields {
  name: string;
  days: string;
  price: string;
}

export type PlanValues = Omit<Plan, 'id'>;

/** Limits of the columns: `days integer`, `price numeric(12,2)`. */
const MAX_DAYS = 2_147_483_647;
const MAX_PRICE = 9_999_999_999.99;

export type PlanFormErrors = Partial<Record<keyof PlanFormFields, string>>;

/** Validates the dialog's fields: the same rules as the table's CHECKs, with Spanish messages. */
export function validatePlanForm(fields: PlanFormFields): { values: PlanValues; errors: null } | { values: null; errors: PlanFormErrors } {
  const errors: PlanFormErrors = {};
  const name = fields.name.trim();
  if (!name) errors.name = 'Escriba el nombre';

  const days = /^\d+$/.test(fields.days.trim()) ? Number(fields.days.trim()) : NaN;
  if (!Number.isInteger(days) || days <= 0 || days > MAX_DAYS) errors.days = 'Debe ser un número entero mayor que 0';

  const price = parseColones(fields.price);
  if (price === null || price > MAX_PRICE) errors.price = 'Escriba un monto válido (0 o más)';

  if (Object.keys(errors).length > 0) return { values: null, errors };
  return { values: { name, days, price: price! }, errors: null };
}
