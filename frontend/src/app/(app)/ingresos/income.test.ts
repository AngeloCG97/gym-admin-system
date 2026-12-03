import { describe, expect, it } from 'vitest';
import {
  addMonths,
  compareIncome,
  costaRicaToday,
  currentMonth,
  formatPercent,
  incomeOf,
  monthFromParam,
  monthLabel,
  monthOf,
  monthParam,
  monthRange,
  paymentCountText,
} from './income';

describe('months', () => {
  it('today and the current month are Costa Rica’s (UTC-6), not the browser’s', () => {
    expect(costaRicaToday(new Date('2026-12-01T05:59:00Z'))).toBe('2026-11-30');
    expect(costaRicaToday(new Date('2026-12-01T06:00:00Z'))).toBe('2026-12-01');
    expect(currentMonth(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-01');
    expect(currentMonth(new Date('2026-12-15T18:00:00Z'))).toBe('2026-12-01');
  });

  it('first day of the month', () => {
    expect(monthOf('2026-11-17')).toBe('2026-11-01');
  });

  it('adds months across years', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01');
    expect(addMonths('2026-03-01', -14)).toBe('2025-01-01');
    expect(addMonths('2026-03-01', 0)).toBe('2026-03-01');
  });

  it('range of a month: from its first day to the first day of the next (exclusive)', () => {
    expect(monthRange('2026-12-01')).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(monthRange('2028-02-01')).toEqual({ from: '2028-02-01', to: '2028-03-01' });
  });

  it('names months in Spanish', () => {
    expect(monthLabel('2026-01-01')).toBe('Enero de 2026');
    expect(monthLabel('2026-09-01')).toBe('Septiembre de 2026');
    expect(monthLabel('2026-12-01')).toBe('Diciembre de 2026');
  });

  it('reads ?mes= defaulting to the current month and never going to the future', () => {
    const current = '2026-12-01';
    expect(monthParam('2026-11-01')).toBe('2026-11');
    expect(monthFromParam('2026-11', current)).toBe('2026-11-01');
    expect(monthFromParam('2026-12', current)).toBe('2026-12-01');
    expect(monthFromParam('2027-01', current)).toBe(current);
    expect(monthFromParam(null, current)).toBe(current);
    expect(monthFromParam('2026-13', current)).toBe(current);
    expect(monthFromParam('2026-00', current)).toBe(current);
    expect(monthFromParam('noviembre', current)).toBe(current);
  });
});

describe('income', () => {
  it('a month without a row is ₡0 with 0 Pagos', () => {
    const rows = [{ month: '2026-11-01', payment_count: 3, total: 50000 }];
    expect(incomeOf(rows, '2026-11-01')).toEqual({ payment_count: 3, total: 50000 });
    expect(incomeOf(rows, '2026-10-01')).toEqual({ payment_count: 0, total: 0 });
  });

  it('compares with the previous month in ₡ and %', () => {
    expect(compareIncome(120000, 100000)).toEqual({ difference: 20000, percent: 20, trend: 'up' });
    expect(compareIncome(75000, 100000)).toEqual({ difference: -25000, percent: -25, trend: 'down' });
    expect(compareIncome(100000, 100000)).toEqual({ difference: 0, percent: 0, trend: 'same' });
    expect(compareIncome(0, 0)).toEqual({ difference: 0, percent: null, trend: 'same' });
  });

  it('no % when the previous month was ₡0', () => {
    expect(compareIncome(20000, 0)).toEqual({ difference: 20000, percent: null, trend: 'up' });
  });

  it('formats the % with one decimal at most and a decimal comma', () => {
    expect(formatPercent(20)).toBe('+20\u00A0%');
    expect(formatPercent(12.345)).toBe('+12,3\u00A0%');
    expect(formatPercent(-25)).toBe('-25\u00A0%');
    expect(formatPercent(0)).toBe('0\u00A0%');
    expect(formatPercent(0.01)).toBe('0\u00A0%');
  });

  it('counts Pagos', () => {
    expect(paymentCountText(0)).toBe('0 Pagos');
    expect(paymentCountText(1)).toBe('1 Pago');
    expect(paymentCountText(2)).toBe('2 Pagos');
  });
});
