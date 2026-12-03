import { describe, expect, it } from 'vitest';
import { groupSlotsByDay, type OpeningHoursSlot } from '@/graphql/opening-hours';
import {
  dayHeading,
  dayHoursText,
  paymentCoverageText,
  paymentStatusCard,
  paymentStatusCardText,
  scheduleWindow,
  splitRoutines,
  splitScheduleDays,
  type CustomerRoutine,
  type PaymentStatusCard,
} from './cliente';

const today = '2026-04-04';

describe('paymentStatusCard', () => {
  it('says how many days are left and the Vencimiento (Al día)', () => {
    const card = paymentStatusCard({ status: 'up_to_date', days_left: 5, due_on: '2026-04-09' }, today);
    expect(card).toEqual({ headline: 'Faltan 5 días', detail: 'Vence el jueves 9 de abril', color: 'success' });
    expect(paymentStatusCardText(card)).toBe('Faltan 5 días · Vence el jueves 9 de abril');
  });

  it('Por vencer: 2 días, mañana and hoy', () => {
    expect(paymentStatusCardText(paymentStatusCard({ status: 'due_soon', days_left: 2, due_on: '2026-04-06' }, today))).toBe(
      'Faltan 2 días · Vence el lunes 6 de abril',
    );
    expect(paymentStatusCard({ status: 'due_soon', days_left: 1, due_on: '2026-04-05' }, today)).toEqual({
      headline: 'Vence mañana',
      detail: 'Domingo 5 de abril',
      color: 'warning',
    });
    expect(paymentStatusCard({ status: 'due_soon', days_left: 0, due_on: today }, today)).toEqual({
      headline: 'Vence hoy',
      detail: 'Sábado 4 de abril',
      color: 'warning',
    });
  });

  it('Vencido: days since and the date it was due', () => {
    expect(paymentStatusCard({ status: 'overdue', days_left: -3, due_on: '2026-04-01' }, today)).toEqual({
      headline: 'Vencido hace 3 días',
      detail: 'Venció el miércoles 1 de abril',
      color: 'error',
    });
    expect(paymentStatusCard({ status: 'overdue', days_left: -1, due_on: '2026-04-03' }, today).headline).toBe('Vencido hace 1 día');
  });

  it('shows the year when the Vencimiento is in another year', () => {
    expect(paymentStatusCard({ status: 'up_to_date', days_left: 30, due_on: '2027-01-02' }, '2026-12-03').detail).toBe(
      'Vence el sábado 2 de enero de 2027',
    );
  });

  it('Sin pagos', () => {
    const expected: PaymentStatusCard = { headline: 'Aún no tienes pagos registrados', detail: null, color: 'default' };
    expect(paymentStatusCard({ status: 'no_payments', days_left: null, due_on: null }, today)).toEqual(expected);
    expect(paymentStatusCard(null, today)).toEqual(expected);
    expect(paymentStatusCardText(expected)).toBe('Aún no tienes pagos registrados');
  });
});

describe('splitRoutines', () => {
  const routine = (id: string, archived_at: string | null): CustomerRoutine => ({
    id,
    name: id,
    notes: null,
    archived_at,
    created_at: '2026-01-01T12:00:00Z',
    days: [],
  });

  it('separates the active Rutina from the previous ones, keeping the order', () => {
    const { active, previous } = splitRoutines([
      routine('activa', null),
      routine('anterior-1', '2026-03-01T12:00:00Z'),
      routine('anterior-2', '2026-02-01T12:00:00Z'),
    ]);
    expect(active?.id).toBe('activa');
    expect(previous.map((r) => r.id)).toEqual(['anterior-1', 'anterior-2']);
  });

  it('works without an active Rutina and never shows more than 2 previous', () => {
    const { active, previous } = splitRoutines([
      routine('a', '2026-03-01T12:00:00Z'),
      routine('b', '2026-02-01T12:00:00Z'),
      routine('c', '2026-01-01T12:00:00Z'),
    ]);
    expect(active).toBeNull();
    expect(previous.map((r) => r.id)).toEqual(['a', 'b']);
    expect(splitRoutines([])).toEqual({ active: null, previous: [] });
  });
});

describe('schedule helpers', () => {
  const slot = (day: string, weekday: number, extra: Partial<OpeningHoursSlot> = {}): OpeningHoursSlot => ({
    day,
    weekday,
    opens_at: '05:00:00',
    closes_at: '12:00:00',
    special_day_id: null,
    special_day_name: null,
    is_closed: false,
    ...extra,
  });

  it('windows: the week ends 6 days after today, Horarios especiales 30 days after', () => {
    expect(scheduleWindow('2026-12-30')).toEqual({ from: '2026-12-30', weekTo: '2027-01-05', specialDaysTo: '2027-01-29' });
  });

  it('texts of a date: ranges or Cerrado', () => {
    const [open, closed] = groupSlotsByDay([
      slot('2026-04-06', 1),
      slot('2026-04-06', 1, { opens_at: '14:00:00', closes_at: '21:00:00' }),
      slot('2026-04-07', 2, { opens_at: null, closes_at: null, is_closed: true }),
    ]);
    expect(dayHoursText(open!)).toBe('5:00 a. m. – 12:00 p. m. · 2:00 p. m. – 9:00 p. m.');
    expect(dayHoursText(closed!)).toBe('Cerrado');
  });

  it('headings: Hoy, Mañana or the long date', () => {
    expect(dayHeading(today, today)).toBe('Hoy');
    expect(dayHeading('2026-04-05', today)).toBe('Mañana');
    expect(dayHeading('2026-04-09', today)).toBe('Jueves 9 de abril');
  });

  it('splits the week from the next Horarios especiales', () => {
    const days = groupSlotsByDay([
      slot('2026-04-04', 6),
      slot('2026-04-08', 3, { special_day_id: 's1', special_day_name: 'Mantenimiento', opens_at: '08:00:00' }),
      slot('2026-04-10', 5),
      slot('2026-04-15', 3, { special_day_id: 's2', special_day_name: 'Feriado', opens_at: null, closes_at: null, is_closed: true }),
    ]);
    const { week, specialDays } = splitScheduleDays(days, '2026-04-10');
    expect(week.map((d) => d.day)).toEqual(['2026-04-04', '2026-04-08', '2026-04-10']);
    expect(specialDays.map((d) => [d.day, d.specialDayName])).toEqual([
      ['2026-04-08', 'Mantenimiento'],
      ['2026-04-15', 'Feriado'],
    ]);
  });
});

describe('paymentCoverageText', () => {
  it('is the day before the Vencimiento', () => {
    expect(paymentCoverageText({ due_on: '2026-04-09' })).toBe('Cubre hasta el 08/04/2026');
    expect(paymentCoverageText({ due_on: '2027-01-01' })).toBe('Cubre hasta el 31/12/2026');
  });
});
