import { expect, it } from 'vitest';
import { groupSlotsByDay, type OpeningHoursSlot } from './opening-hours';

const slot = (overrides: Partial<OpeningHoursSlot>): OpeningHoursSlot => ({
  day: '2026-12-07',
  weekday: 1,
  opens_at: null,
  closes_at: null,
  special_day_id: null,
  special_day_name: null,
  is_closed: false,
  ...overrides,
});

it('groups the rows of each date, closed days without ranges', () => {
  expect(
    groupSlotsByDay([
      slot({ day: '2026-12-06', weekday: 7, is_closed: true }),
      slot({ opens_at: '14:00:00', closes_at: '21:00:00' }),
      slot({ opens_at: '05:00:00', closes_at: '12:00:00' }),
      slot({ day: '2026-12-08', weekday: 2, is_closed: true, special_day_id: 'x', special_day_name: 'Feriado' }),
    ]),
  ).toEqual([
    { day: '2026-12-06', weekday: 7, isClosed: true, specialDayName: null, ranges: [] },
    {
      day: '2026-12-07',
      weekday: 1,
      isClosed: false,
      specialDayName: null,
      ranges: [
        { opensAt: '05:00:00', closesAt: '12:00:00' },
        { opensAt: '14:00:00', closesAt: '21:00:00' },
      ],
    },
    { day: '2026-12-08', weekday: 2, isClosed: true, specialDayName: 'Feriado', ranges: [] },
  ]);
});

it('returns nothing for no rows', () => {
  expect(groupSlotsByDay([])).toEqual([]);
});
