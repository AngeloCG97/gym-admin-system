/**
 * Pagos and Estado de pago: pure logic shared by the Administrador's screens (and the Cliente's app, T11).
 * The source of truth is SQL (`register_payment`, `customer_payment_status`); this file replicates the
 * Regla del Vencimiento only to preview the new Vencimiento before registering a Pago.
 */
import { formatColones, parseColones } from './money';

export type PaymentStatus = 'up_to_date' | 'due_soon' | 'overdue' | 'no_payments';

/** A row of the view `customer_payment_status` (also `customer.payment_status`). */
export interface PaymentStatusInfo {
  /** Vencimiento (ISO); null without Pagos. */
  due_on: string | null;
  /** due_on − today; null without Pagos. */
  days_left: number | null;
  status: PaymentStatus;
}

/** Estados in the order of the filters, with their CONTEXT.md labels and the `?estado=` slug of /clientes/. */
export const PAYMENT_STATUSES: { value: PaymentStatus; label: string; slug: string }[] = [
  { value: 'up_to_date', label: 'Al día', slug: 'al-dia' },
  { value: 'due_soon', label: 'Por vencer', slug: 'por-vencer' },
  { value: 'overdue', label: 'Vencido', slug: 'vencido' },
  { value: 'no_payments', label: 'Sin pagos', slug: 'sin-pagos' },
];

/** `vencido` → `overdue`; unknown slugs → null. */
export function paymentStatusFromSlug(slug: string | null | undefined): PaymentStatus | null {
  return PAYMENT_STATUSES.find((s) => s.slug === slug)?.value ?? null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Text of the Estado de pago chip: "Faltan N días", "Vence mañana", "Vence hoy", "Vencido hace N días",
 * "Sin pagos".
 */
export function paymentStatusText({ status, days_left }: Pick<PaymentStatusInfo, 'status' | 'days_left'>): string {
  if (status === 'no_payments' || days_left === null) return 'Sin pagos';
  if (days_left < 0) return `Vencido hace ${plural(-days_left, 'día', 'días')}`;
  if (days_left === 0) return 'Vence hoy';
  if (days_left === 1) return 'Vence mañana';
  return `Faltan ${days_left} días`;
}

/** MUI color of each Estado (green / orange / red / gray; never the brand yellow). */
export function paymentStatusColor(status: PaymentStatus): 'success' | 'warning' | 'error' | 'default' {
  switch (status) {
    case 'up_to_date':
      return 'success';
    case 'due_soon':
      return 'warning';
    case 'overdue':
      return 'error';
    default:
      return 'default';
  }
}

/** Adds calendar days to an ISO date (`2026-03-10` + 30 → `2026-04-09`), without timezone shifts. */
export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day! + days));
  return date.toISOString().slice(0, 10);
}

export interface ChainPayment {
  paid_on: string;
  days: number;
}

/**
 * Regla del Vencimiento over a Cliente's Pagos, in the same order as SQL (Fecha de pago, then registration
 * order: pass `payments` in registration order). starts_on = max(paid_on, previous due_on), first one =
 * paid_on; due_on = starts_on + days. Returns the Pagos sorted by the chain with their dates.
 */
export function computeChain<T extends ChainPayment>(payments: T[]): (T & { starts_on: string; due_on: string })[] {
  const ordered = payments.map((p, index) => ({ p, index })).sort((a, b) =>
    a.p.paid_on === b.p.paid_on ? a.index - b.index : a.p.paid_on < b.p.paid_on ? -1 : 1,
  );
  let previousDue: string | null = null;
  return ordered.map(({ p }) => {
    const startsOn: string = previousDue && previousDue > p.paid_on ? previousDue : p.paid_on;
    const dueOn = addDays(startsOn, p.days);
    previousDue = dueOn;
    return { ...p, starts_on: startsOn, due_on: dueOn };
  });
}

export interface RegistrationPreview {
  /** Dates of the new Pago. */
  starts_on: string;
  due_on: string;
  /** The Cliente's Vencimiento after registering (the last one of the chain). */
  newDueOn: string;
  /** True when the Fecha de pago is before other Pagos: their dates are recalculated. */
  recalculatesLater: boolean;
}

/**
 * What registering `next` would do, given the Cliente's existing Pagos in registration order
 * (`order_by: created_at`). Same result as `register_payment`.
 */
export function previewRegistration(existing: ChainPayment[], next: ChainPayment): RegistrationPreview {
  const marker = { ...next, isNew: true };
  const chain = computeChain<ChainPayment & { isNew?: boolean }>([...existing, marker]);
  const created = chain.find((p) => p.isNew)!;
  return {
    starts_on: created.starts_on,
    due_on: created.due_on,
    newDueOn: chain[chain.length - 1]!.due_on,
    recalculatesLater: existing.some((p) => p.paid_on > next.paid_on),
  };
}

export interface PaymentFormFields {
  customerId: string | null;
  planId: string | null;
  /** ISO date from `<input type="date">`. */
  paidOn: string;
  /** Monto as typed. */
  amount: string;
}

export interface PaymentValues {
  customer_id: string;
  plan_id: string;
  paid_on: string;
  amount: number;
}

export type PaymentFormErrors = Partial<Record<keyof PaymentFormFields, string>>;

/** `numeric(12,2)` limit. */
const MAX_AMOUNT = 9_999_999_999.99;

/** Validates "Registrar Pago" with the same rules as `register_payment` (Spanish messages). */
export function validatePaymentForm(
  fields: PaymentFormFields,
  today: string,
): { values: PaymentValues; errors: null } | { values: null; errors: PaymentFormErrors } {
  const errors: PaymentFormErrors = {};
  if (!fields.customerId) errors.customerId = 'Elija el Cliente';
  if (!fields.planId) errors.planId = 'Elija la Modalidad';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.paidOn)) errors.paidOn = 'Elija la Fecha de pago';
  else if (fields.paidOn > today) errors.paidOn = 'No puede ser posterior a hoy';
  const amount = parseColones(fields.amount);
  if (amount === null || amount > MAX_AMOUNT) errors.amount = 'Escriba un monto válido (0 o más)';

  if (Object.keys(errors).length > 0) return { values: null, errors };
  return {
    values: { customer_id: fields.customerId!, plan_id: fields.planId!, paid_on: fields.paidOn, amount: amount! },
    errors: null,
  };
}

/** Plain amount for an input (no `₡`): `20000` → `20 000`, `1500.5` → `1 500,50`. */
export function amountInputText(amount: number): string {
  return formatColones(amount).replace('₡', '');
}
