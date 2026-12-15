import { describe, expect, it } from 'vitest';
import { upcomingNotices, weekdaysText, weeklyClassRows, weeklyHoursRows } from './profile';

describe('weekdaysText', () => {
  it('merges runs of 3 or more days', () => {
    expect(weekdaysText([1, 2, 3, 4, 5])).toBe('Lunes a viernes');
    expect(weekdaysText([5, 4, 3, 2, 1, 6])).toBe('Lunes a sábado');
  });

  it('lists short runs and separate days', () => {
    expect(weekdaysText([6, 7])).toBe('Sábado y domingo');
    expect(weekdaysText([1, 3, 5])).toBe('Lunes, miércoles y viernes');
    expect(weekdaysText([4])).toBe('Jueves');
    expect(weekdaysText([1, 2, 3, 5, 7])).toBe('Lunes a miércoles, viernes y domingo');
  });
});

describe('weeklyHoursRows', () => {
  it('groups days with the same hours and shows the closed ones', () => {
    const split = (weekday: number) => [
      { weekday, opens_at: '15:00:00', closes_at: '20:30:00' },
      { weekday, opens_at: '05:30:00', closes_at: '11:20:00' },
    ];
    const rows = weeklyHoursRows([
      ...[1, 2, 3, 4, 5].flatMap(split),
      { weekday: 6, opens_at: '08:00:00', closes_at: '11:20:00' },
    ]);
    expect(rows).toEqual([
      { days: 'Lunes a viernes', hours: '5:30 a. m. – 11:20 a. m. · 3:00 p. m. – 8:30 p. m.' },
      { days: 'Sábado', hours: '8:00 a. m. – 11:20 a. m.' },
      { days: 'Domingo', hours: 'Cerrado' },
    ]);
  });
});

describe('weeklyClassRows', () => {
  it('merges the weekdays of the same Clase and time', () => {
    const base = { name: 'Cardio Dance', instructor: 'Bernal', starts_at: '19:00:00', ends_at: '20:00:00' };
    const rows = weeklyClassRows([
      { ...base, weekday: 4 },
      { name: 'Zumba', instructor: null, weekday: 2, starts_at: '18:00:00', ends_at: '19:00:00' },
      { ...base, weekday: 1 },
    ]);
    expect(rows).toEqual([
      { name: 'Cardio Dance', instructor: 'Bernal', days: 'Lunes y jueves', time: '7:00 p. m. – 8:00 p. m.' },
      { name: 'Zumba', instructor: null, days: 'Martes', time: '6:00 p. m. – 7:00 p. m.' },
    ]);
  });
});

describe('upcomingNotices', () => {
  it('lists Horarios especiales and Clases canceladas by date', () => {
    const notices = upcomingNotices(
      {
        openingHours: [
          { day: '2026-12-15', weekday: 2, opens_at: '05:30:00', closes_at: '11:20:00', special_day_id: null, special_day_name: null, is_closed: false },
          { day: '2026-12-25', weekday: 5, opens_at: null, closes_at: null, special_day_id: 'x', special_day_name: 'Navidad', is_closed: true },
        ],
        classes: [
          {
            day: '2026-12-17',
            weekday: 4,
            class_id: 'c',
            class_schedule_id: 's',
            name: 'Cardio Dance',
            instructor: null,
            starts_at: '19:00:00',
            ends_at: '20:00:00',
            status: 'cancelled',
            cancellation: 'manual',
            reason: 'Instructor enfermo',
            outside_opening_hours: false,
          },
        ],
      },
      '2026-12-15',
    );
    expect(notices).toEqual([
      'Jueves 17 de diciembre · Cardio Dance: Cancelada: Instructor enfermo',
      'Viernes 25 de diciembre · Navidad: Cerrado',
    ]);
  });
});
