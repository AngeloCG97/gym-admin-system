import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_QUERY,
  RECENT_OVERDUE_WHERE,
  UPCOMING_WHERE,
  customersByStatusHref,
  moreOverdueText,
  statusFigures,
  todayHoursText,
} from './dashboard';

const agg = (count: number) => ({ aggregate: { count } });

describe('date windows (by days_left of customer_payment_status)', () => {
  it('Próximos Vencimientos: 7 days, today included', () => {
    expect(UPCOMING_WHERE).toEqual({ days_left: { _gte: 0, _lte: 6 } });
  });

  it('Vencidos recientes: from yesterday back to 30 days ago', () => {
    expect(RECENT_OVERDUE_WHERE).toEqual({ days_left: { _gte: -30, _lte: -1 } });
  });

  it('counts every Estado with an aggregate', () => {
    for (const status of ['up_to_date', 'due_soon', 'overdue', 'no_payments']) {
      expect(DASHBOARD_QUERY).toContain(`${status}: customer_payment_status_aggregate(where: { status: { _eq: "${status}" } })`);
    }
  });
});

describe('statusFigures', () => {
  it('returns the four Estados in order with counts and links', () => {
    expect(statusFigures({ up_to_date: agg(12), due_soon: agg(3), overdue: agg(5), no_payments: agg(1) })).toEqual([
      { status: 'up_to_date', label: 'Al día', count: 12, href: '/clientes/?estado=al-dia' },
      { status: 'due_soon', label: 'Por vencer', count: 3, href: '/clientes/?estado=por-vencer' },
      { status: 'overdue', label: 'Vencidos', count: 5, href: '/clientes/?estado=vencido' },
      { status: 'no_payments', label: 'Sin pagos', count: 1, href: '/clientes/?estado=sin-pagos' },
    ]);
  });
});

describe('customersByStatusHref', () => {
  it('uses the slugs of /clientes/', () => {
    expect(customersByStatusHref('overdue')).toBe('/clientes/?estado=vencido');
  });
});

describe('moreOverdueText', () => {
  it('is null when every recent Vencido is shown', () => {
    expect(moreOverdueText(4, 4)).toBeNull();
    expect(moreOverdueText(0, 0)).toBeNull();
  });

  it('says how many are left out', () => {
    expect(moreOverdueText(13, 10)).toBe('y 3 más en los últimos 30 días');
  });
});

describe('todayHoursText', () => {
  const base = { day: '2026-12-02', weekday: 3, specialDayName: null };

  it('joins the ranges in 12-hour format', () => {
    expect(
      todayHoursText({
        ...base,
        isClosed: false,
        ranges: [
          { opensAt: '05:00:00', closesAt: '12:00:00' },
          { opensAt: '14:00:00', closesAt: '21:00:00' },
        ],
      }),
    ).toBe('5:00 a. m. – 12:00 p. m. · 2:00 p. m. – 9:00 p. m.');
  });

  it('says Cerrado for a closed date or no data', () => {
    expect(todayHoursText({ ...base, isClosed: true, specialDayName: 'Navidad', ranges: [] })).toBe('Cerrado');
    expect(todayHoursText(undefined)).toBe('Cerrado');
  });
});
