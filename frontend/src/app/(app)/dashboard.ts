/**
 * Panel del Administrador (Inicio): GraphQL document, result types and pure helpers.
 *
 * Everything that depends on "today" for the Estado de pago is filtered by `days_left` of the view
 * `customer_payment_status` (computed in SQL with today in Costa Rica), never by comparing `due_on` with the
 * browser's date, so the panel and the Estado de pago chips always agree.
 */
import type { PaymentCustomer } from '@/graphql/payments';
import type { DayHours } from '@/graphql/opening-hours';
import { formatTimeRange } from '@/lib/hours';
import { PAYMENT_STATUSES, type PaymentStatus, type PaymentStatusInfo } from '@/lib/payments';

/** Próximos Vencimientos: Vencimiento within the next 7 days, today included (days_left 0..6). */
export const UPCOMING_DAYS = 7;
/** Vencidos recientes: Vencido 30 days ago or less (days_left -30..-1). */
export const RECENT_OVERDUE_DAYS = 30;
/** Vencidos recientes shown on the panel; the rest are in /clientes/?estado=vencido. */
export const RECENT_OVERDUE_LIMIT = 10;

/** Query key: under the `['customers']` prefix, so `PAYMENT_QUERY_KEYS` refreshes it after a Pago. */
export const DASHBOARD_QUERY_KEY = ['customers', 'dashboard'] as const;

export const UPCOMING_WHERE = { days_left: { _gte: 0, _lte: UPCOMING_DAYS - 1 } };
export const RECENT_OVERDUE_WHERE = { days_left: { _gte: -RECENT_OVERDUE_DAYS, _lte: -1 } };

const count = (status: PaymentStatus) =>
  `${status}: customer_payment_status_aggregate(where: { status: { _eq: "${status}" } }) { aggregate { count } }`;

const ROW_FIELDS = 'customer_id due_on days_left status customer { id name phone usual_plan_id }';

export const DASHBOARD_QUERY = `query Dashboard($upcoming: customer_payment_status_bool_exp!, $recent: customer_payment_status_bool_exp!, $recentLimit: Int!) {
  ${PAYMENT_STATUSES.map((s) => count(s.value)).join('\n  ')}
  upcoming: customer_payment_status(where: $upcoming, order_by: [{ due_on: asc }, { customer: { name: asc } }]) { ${ROW_FIELDS} }
  recent_overdue: customer_payment_status(where: $recent, order_by: [{ due_on: desc }, { customer: { name: asc } }], limit: $recentLimit) { ${ROW_FIELDS} }
  recent_overdue_count: customer_payment_status_aggregate(where: $recent) { aggregate { count } }
}`;

export const DASHBOARD_VARIABLES = {
  upcoming: UPCOMING_WHERE,
  recent: RECENT_OVERDUE_WHERE,
  recentLimit: RECENT_OVERDUE_LIMIT,
};

interface Aggregate {
  aggregate: { count: number };
}

/** A Cliente in Próximos Vencimientos / Vencidos recientes (a row of `customer_payment_status`). */
export interface DueRow extends PaymentStatusInfo {
  customer_id: string;
  due_on: string;
  days_left: number;
  customer: PaymentCustomer;
}

export type DashboardData = Record<PaymentStatus, Aggregate> & {
  upcoming: DueRow[];
  recent_overdue: DueRow[];
  recent_overdue_count: Aggregate;
};

/** One figure of the panel: label, number and the link to the filtered Clientes list. */
export interface StatusFigure {
  status: PaymentStatus;
  label: string;
  count: number;
  href: string;
}

/** Labels of the figures (plural where it reads better). */
const FIGURE_LABELS: Record<PaymentStatus, string> = {
  up_to_date: 'Al día',
  due_soon: 'Por vencer',
  overdue: 'Vencidos',
  no_payments: 'Sin pagos',
};

/** `/clientes/?estado=vencido` */
export function customersByStatusHref(status: PaymentStatus): string {
  const slug = PAYMENT_STATUSES.find((s) => s.value === status)!.slug;
  return `/clientes/?estado=${slug}`;
}

/** The four figures in the order of `PAYMENT_STATUSES` (Al día · Por vencer · Vencidos · Sin pagos). */
export function statusFigures(data: Pick<DashboardData, PaymentStatus>): StatusFigure[] {
  return PAYMENT_STATUSES.map(({ value }) => ({
    status: value,
    label: FIGURE_LABELS[value],
    count: data[value]?.aggregate.count ?? 0,
    href: customersByStatusHref(value),
  }));
}

/** "y 3 más": Vencidos recientes not shown because of `RECENT_OVERDUE_LIMIT`; null when all are shown. */
export function moreOverdueText(total: number, shown: number): string | null {
  const more = total - shown;
  return more > 0 ? `y ${more} más en los últimos ${RECENT_OVERDUE_DAYS} días` : null;
}

/** Horario de hoy for "Hoy en el Gimnasio": `Cerrado` or the ranges joined with ` · `. */
export function todayHoursText(day: DayHours | undefined): string {
  if (!day || day.isClosed || day.ranges.length === 0) return 'Cerrado';
  return day.ranges.map((r) => formatTimeRange(r.opensAt, r.closesAt)).join(' · ');
}
