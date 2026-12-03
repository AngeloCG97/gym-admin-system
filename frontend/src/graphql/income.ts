/**
 * Ingreso del mes (T07): GraphQL documents over the views `monthly_income` / `monthly_income_by_plan` and the
 * Pagos of a month. Query keys live under `['payments', ...]` so registering or removing a Pago (which invalidates
 * `PAYMENT_QUERY_KEYS`) refreshes them.
 */
import type { RecentPaymentRow } from './payments';

/** Query key of /ingresos/ for a month (ISO first day). */
export const incomeQueryKey = (month: string) => ['payments', 'income', month] as const;

/**
 * Ingreso of `$month` and `$previous` (months without Pagos have no row), the breakdown of `$month` by Modalidad
 * and its Pagos (`$from` ≤ paid_on < `$to`), newest first.
 */
export const MONTH_INCOME_QUERY = `query MonthIncome($month: date!, $previous: date!, $from: date!, $to: date!) {
  monthly_income(where: { month: { _in: [$month, $previous] } }) { month payment_count total }
  monthly_income_by_plan(where: { month: { _eq: $month } }, order_by: [{ total: desc }, { plan_name: asc }]) {
    plan_id plan_name payment_count total
  }
  payment(
    where: { paid_on: { _gte: $from, _lt: $to } }
    order_by: [{ paid_on: desc }, { created_at: desc }]
  ) {
    id paid_on days amount starts_on due_on created_at plan { id name } customer { id name }
  }
}`;

export interface MonthIncomeData {
  monthly_income: { month: string; payment_count: number; total: number }[];
  monthly_income_by_plan: { plan_id: string; plan_name: string; payment_count: number; total: number }[];
  payment: RecentPaymentRow[];
}
