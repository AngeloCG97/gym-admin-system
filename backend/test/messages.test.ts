import { describe, expect, it } from 'vitest';
import {
  addDays,
  classCancelledNotification,
  costaRicaClock,
  formatLongDate,
  formatRanges,
  formatTime,
  paymentDueNotification,
  shouldNotifyNow,
  specialDayNotification,
} from '../src/notifications/messages.ts';

describe('dates and times', () => {
  it('reads the date and time in Costa Rica (UTC-6)', () => {
    expect(costaRicaClock(new Date('2026-04-08T14:00:00Z'))).toEqual({ today: '2026-04-08', minutes: 8 * 60 });
    // 00:00 UTC is 18:00 of the previous day in Costa Rica (evening cron).
    expect(costaRicaClock(new Date('2026-04-09T00:00:00Z'))).toEqual({ today: '2026-04-08', minutes: 18 * 60 });
    expect(costaRicaClock(new Date('2026-04-09T05:59:00Z'))).toEqual({ today: '2026-04-08', minutes: 23 * 60 + 59 });
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-04-30', 1)).toBe('2026-05-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('writes long dates in Costa Rican Spanish, with the year only when it is another one', () => {
    expect(formatLongDate('2026-04-09', '2026-04-07')).toBe('jueves 9 de abril');
    expect(formatLongDate('2026-09-15', '2026-09-13')).toBe('martes 15 de setiembre');
    expect(formatLongDate('2027-01-01', '2026-12-30')).toBe('viernes 1 de enero de 2027');
  });

  it('writes 12-hour times and ranges', () => {
    expect(formatTime('05:00:00')).toBe('5:00 a. m.');
    expect(formatTime('12:30:00')).toBe('12:30 p. m.');
    expect(formatTime('24:00:00')).toBe('12:00 a. m.');
    expect(formatRanges([{ opensAt: '06:00:00', closesAt: '12:00:00' }])).toBe('de 6:00 a. m. a 12:00 p. m.');
    expect(
      formatRanges([
        { opensAt: '06:00:00', closesAt: '10:00:00' },
        { opensAt: '14:00:00', closesAt: '18:00:00' },
        { opensAt: '19:00:00', closesAt: '21:00:00' },
      ]),
    ).toBe('de 6:00 a. m. a 10:00 a. m., de 2:00 p. m. a 6:00 p. m. y de 7:00 p. m. a 9:00 p. m.');
  });
});

describe('shouldNotifyNow', () => {
  const at = (today: string, hour: number) => ({ today, minutes: hour * 60 });

  it('sends right away for today at any hour', () => {
    expect(shouldNotifyNow('2026-04-08', at('2026-04-08', 7))).toBe(true);
    expect(shouldNotifyNow('2026-04-08', at('2026-04-08', 20))).toBe(true);
  });

  it('sends right away for tomorrow only from 18:00', () => {
    expect(shouldNotifyNow('2026-04-09', at('2026-04-08', 17.99))).toBe(false);
    expect(shouldNotifyNow('2026-04-09', at('2026-04-08', 18))).toBe(true);
  });

  it('leaves later or past dates alone', () => {
    expect(shouldNotifyNow('2026-04-10', at('2026-04-08', 23))).toBe(false);
    expect(shouldNotifyNow('2026-04-07', at('2026-04-08', 9))).toBe(false);
  });
});

describe('paymentDueNotification', () => {
  it('Por vencer: 2 days before the Vencimiento', () => {
    expect(paymentDueNotification('2026-04-09', '2026-04-07')).toEqual({
      kind: 'due_soon',
      referenceDate: '2026-04-09',
      title: 'Tu pago vence en 2 días',
      body: 'Tu pago vence el jueves 9 de abril.',
      url: '/cliente/',
    });
  });

  it('Vence hoy: on the Vencimiento', () => {
    expect(paymentDueNotification('2026-04-09', '2026-04-09')).toEqual({
      kind: 'due_today',
      referenceDate: '2026-04-09',
      title: 'Tu pago vence hoy',
      body: 'Hoy, jueves 9 de abril, vence tu pago. Renuévalo para seguir entrenando.',
      url: '/cliente/',
    });
  });
});

describe('specialDayNotification', () => {
  const base = { id: 'sd-1', date: '2026-04-09', name: 'Jueves Santo', ranges: [], cancelledClasses: [] };

  it('closed tomorrow', () => {
    expect(specialDayNotification({ ...base, isClosed: true }, '2026-04-08')).toEqual({
      kind: 'special_day',
      referenceDate: '2026-04-09',
      referenceId: 'sd-1',
      title: 'Mañana: Gimnasio cerrado – Jueves Santo',
      body: 'Horario especial del jueves 9 de abril.',
      url: '/cliente/horarios/',
    });
  });

  it('open with its ranges, listing the Clases it cancels', () => {
    const notification = specialDayNotification(
      {
        ...base,
        isClosed: false,
        ranges: [{ opensAt: '06:00:00', closesAt: '12:00:00' }],
        cancelledClasses: [
          { name: 'Spinning', startsAt: '17:00:00' },
          { name: 'Yoga', startsAt: '18:00:00' },
        ],
      },
      '2026-04-08',
    );
    expect(notification.title).toBe('Mañana abrimos de 6:00 a. m. a 12:00 p. m. – Jueves Santo');
    expect(notification.body).toBe(
      'Horario especial del jueves 9 de abril. Clases canceladas: Spinning (5:00 p. m.) y Yoga (6:00 p. m.).',
    );
  });

  it('says "Hoy" when it is about today', () => {
    expect(specialDayNotification({ ...base, isClosed: true }, '2026-04-09').title).toBe(
      'Hoy: Gimnasio cerrado – Jueves Santo',
    );
  });
});

describe('classCancelledNotification', () => {
  const occurrence = {
    classScheduleId: 'cs-1',
    date: '2026-04-09',
    name: 'Spinning',
    startsAt: '18:00:00',
    endsAt: '19:00:00',
    reason: 'Instructora enferma',
  };

  it('tomorrow, with its motive', () => {
    expect(classCancelledNotification(occurrence, '2026-04-08')).toEqual({
      kind: 'class_cancelled',
      referenceDate: '2026-04-09',
      referenceId: 'cs-1',
      title: 'Mañana no hay Spinning (Instructora enferma)',
      body: 'La Clase de Spinning del jueves 9 de abril (6:00 p. m. – 7:00 p. m.) se canceló.',
      url: '/cliente/horarios/',
    });
  });

  it('today, without motive', () => {
    expect(classCancelledNotification({ ...occurrence, reason: null }, '2026-04-09').title).toBe('Hoy no hay Spinning');
    expect(classCancelledNotification({ ...occurrence, reason: '  ' }, '2026-04-09').title).toBe('Hoy no hay Spinning');
  });
});
