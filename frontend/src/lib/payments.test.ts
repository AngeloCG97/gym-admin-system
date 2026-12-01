import { describe, expect, it } from 'vitest';
import {
  addDays,
  amountInputText,
  computeChain,
  paymentStatusColor,
  paymentStatusFromSlug,
  paymentStatusText,
  previewRegistration,
  validatePaymentForm,
} from './payments';

describe('addDays', () => {
  it.each([
    ['2026-03-10', 30, '2026-04-09'],
    ['2026-02-08', 30, '2026-03-10'],
    ['2026-12-15', 30, '2027-01-14'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-10', 0, '2026-03-10'],
  ])('%s + %i = %s', (iso, days, expected) => {
    expect(addDays(iso, days)).toBe(expected);
  });
});

// CONTEXT.md: Ana, Mensual (30 días), Vencimiento 10 Mar (first Pago on 8 Feb).
const ana = [{ paid_on: '2026-02-08', days: 30 }];
const mensual = (paid_on: string) => ({ paid_on, days: 30 });

describe('previewRegistration (same rule as register_payment)', () => {
  it('first Pago counts from the Fecha de pago', () => {
    expect(previewRegistration([], mensual('2026-03-10'))).toEqual({
      starts_on: '2026-03-10',
      due_on: '2026-04-09',
      newDueOn: '2026-04-09',
      recalculatesLater: false,
    });
  });

  it.each([
    ['2026-03-15', '2026-03-15', '2026-04-14'], // late
    ['2026-03-10', '2026-03-10', '2026-04-09'], // same day
    ['2026-03-05', '2026-03-10', '2026-04-09'], // early
  ])('Ana pays on %s → starts %s, Vencimiento %s', (paidOn, startsOn, dueOn) => {
    expect(previewRegistration(ana, mensual(paidOn))).toMatchObject({ starts_on: startsOn, due_on: dueOn, newDueOn: dueOn });
  });

  it('two Pagos in advance → 9 May', () => {
    expect(previewRegistration([...ana, mensual('2026-03-05')], mensual('2026-03-05')).newDueOn).toBe('2026-05-09');
  });

  it('a Fecha de pago before other Pagos recalculates the chain', () => {
    const preview = previewRegistration([...ana, mensual('2026-03-15')], mensual('2026-03-01'));
    expect(preview).toEqual({ starts_on: '2026-03-10', due_on: '2026-04-09', newDueOn: '2026-05-09', recalculatesLater: true });
  });
});

describe('computeChain', () => {
  it('orders by Fecha de pago, then registration order', () => {
    const chain = computeChain([
      { id: 'b', paid_on: '2026-03-05', days: 30 },
      { id: 'a', paid_on: '2026-02-08', days: 30 },
      { id: 'c', paid_on: '2026-03-05', days: 7 },
    ]);
    expect(chain.map((p) => [p.id, p.starts_on, p.due_on])).toEqual([
      ['a', '2026-02-08', '2026-03-10'],
      ['b', '2026-03-10', '2026-04-09'],
      ['c', '2026-04-09', '2026-04-16'],
    ]);
  });
});

describe('paymentStatusText / paymentStatusColor', () => {
  it.each([
    ['up_to_date', 9, 'Faltan 9 días', 'success'],
    ['due_soon', 2, 'Faltan 2 días', 'warning'],
    ['due_soon', 1, 'Vence mañana', 'warning'],
    ['due_soon', 0, 'Vence hoy', 'warning'],
    ['overdue', -1, 'Vencido hace 1 día', 'error'],
    ['overdue', -12, 'Vencido hace 12 días', 'error'],
    ['no_payments', null, 'Sin pagos', 'default'],
  ] as const)('%s with %s days left → %s', (status, days_left, text, color) => {
    expect(paymentStatusText({ status, days_left })).toBe(text);
    expect(paymentStatusColor(status)).toBe(color);
  });

  it('maps the ?estado= slugs (/clientes/?estado=vencido)', () => {
    expect(paymentStatusFromSlug('vencido')).toBe('overdue');
    expect(paymentStatusFromSlug('por-vencer')).toBe('due_soon');
    expect(paymentStatusFromSlug('otro')).toBeNull();
    expect(paymentStatusFromSlug(null)).toBeNull();
  });
});

describe('validatePaymentForm', () => {
  const TODAY = '2026-12-01';
  const ok = { customerId: 'c', planId: 'p', paidOn: '2026-11-30', amount: '₡20 000' };

  it('returns the mutation variables', () => {
    expect(validatePaymentForm(ok, TODAY)).toEqual({
      values: { customer_id: 'c', plan_id: 'p', paid_on: '2026-11-30', amount: 20000 },
      errors: null,
    });
    expect(validatePaymentForm({ ...ok, paidOn: TODAY, amount: '0' }, TODAY).values).toMatchObject({ amount: 0 });
  });

  it('reports every missing or invalid field', () => {
    expect(validatePaymentForm({ customerId: null, planId: null, paidOn: '', amount: '-5' }, TODAY).errors).toEqual({
      customerId: 'Elija el Cliente',
      planId: 'Elija la Modalidad',
      paidOn: 'Elija la Fecha de pago',
      amount: 'Escriba un monto válido (0 o más)',
    });
    expect(validatePaymentForm({ ...ok, paidOn: '2026-12-02' }, TODAY).errors).toEqual({ paidOn: 'No puede ser posterior a hoy' });
  });

  it('formats the price for the amount input', () => {
    expect(amountInputText(20000)).toBe('20\u00a0000');
    expect(amountInputText(1500.5)).toBe('1\u00a0500,50');
  });
});
