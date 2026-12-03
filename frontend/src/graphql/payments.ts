/** Pagos: GraphQL documents and result types shared by Clientes, /pagos/ and the panel (T06). */
import type { PaymentStatusInfo } from '@/lib/payments';

/** Selection of `customer.payment_status` / `customer_payment_status`. */
export const PAYMENT_STATUS_FIELDS = 'due_on days_left status';

/**
 * Query keys that change when a Pago is registered or removed (invalidate them all): Clientes (list and
 * detail, with their Estado de pago) and every Pagos query.
 */
export const PAYMENT_QUERY_KEYS = [['customers'], ['customer'], ['payments']] as const;

export interface PaymentRow {
  id: string;
  paid_on: string;
  days: number;
  amount: number;
  starts_on: string;
  due_on: string;
  created_at: string;
  plan: { id: string; name: string };
}

const PAYMENT_ROW_FIELDS = 'id paid_on days amount starts_on due_on created_at plan { id name }';

/** Pagos of a Cliente, newest first (history in the Cliente's detail). */
export const CUSTOMER_PAYMENTS_QUERY = `query CustomerPayments($customerId: uuid!) {
  payment(where: { customer_id: { _eq: $customerId } }, order_by: [{ paid_on: desc }, { created_at: desc }]) {
    ${PAYMENT_ROW_FIELDS}
  }
}`;

/** Recent Pagos of every Cliente (/pagos/). */
export const RECENT_PAYMENTS_QUERY = `query RecentPayments($limit: Int!) {
  payment(order_by: [{ paid_on: desc }, { created_at: desc }], limit: $limit) {
    ${PAYMENT_ROW_FIELDS}
    customer { id name }
  }
}`;

export interface RecentPaymentRow extends PaymentRow {
  customer: { id: string; name: string };
}

/** Pagos of a Cliente in registration order, to preview the new Vencimiento (`previewRegistration`). */
export const PAYMENT_CHAIN_QUERY = `query PaymentChain($customerId: uuid!) {
  payment(where: { customer_id: { _eq: $customerId } }, order_by: [{ created_at: asc }]) { paid_on days }
}`;

/** Clientes to choose from in "Registrar Pago" when it is opened without one. */
export const PAYMENT_CUSTOMERS_QUERY = `query PaymentCustomers {
  customer(order_by: [{ name: asc }]) { id name phone usual_plan_id payment_status { ${PAYMENT_STATUS_FIELDS} } }
}`;

export interface PaymentCustomer {
  id: string;
  name: string;
  phone?: string;
  usual_plan_id: string | null;
  payment_status?: PaymentStatusInfo | null;
}

export const REGISTER_PAYMENT = `mutation RegisterPayment($customer_id: uuid!, $plan_id: uuid!, $paid_on: date!, $amount: numeric!) {
  register_payment(args: { customer_id: $customer_id, plan_id: $plan_id, paid_on: $paid_on, amount: $amount }) {
    id due_on
  }
}`;

export const REMOVE_PAYMENT = `mutation RemovePayment($id: uuid!) {
  remove_payment(args: { payment_id: $id }) { id }
}`;
