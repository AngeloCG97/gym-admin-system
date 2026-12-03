import { describe, expect, it } from 'vitest';
import { formatDayCount, moveUpdates, nextPosition, textOrNull } from './routines';

describe('textOrNull', () => {
  it('trims and turns empty text into null', () => {
    expect(textOrNull('  20 kg ')).toBe('20 kg');
    expect(textOrNull('   ')).toBeNull();
  });
});

describe('nextPosition', () => {
  it('goes after the highest position (gaps allowed)', () => {
    expect(nextPosition([])).toBe(1);
    expect(nextPosition([{ position: 1 }, { position: 5 }, { position: 2 }])).toBe(6);
  });
});

describe('moveUpdates', () => {
  const items = [
    { id: 'a', position: 1 },
    { id: 'b', position: 2 },
    { id: 'c', position: 3 },
  ];
  const set = (id: string, position: number) => ({ where: { id: { _eq: id } }, _set: { position } });

  it('swaps an item with the previous one', () => {
    expect(moveUpdates(items, 2, -1)).toEqual([set('c', 2), set('b', 3)]);
  });

  it('swaps an item with the next one', () => {
    expect(moveUpdates(items, 0, 1)).toEqual([set('b', 1), set('a', 2)]);
  });

  it('does nothing past the ends', () => {
    expect(moveUpdates(items, 0, -1)).toEqual([]);
    expect(moveUpdates(items, 2, 1)).toEqual([]);
  });

  it('renumbers gaps and repeated positions', () => {
    const messy = [
      { id: 'a', position: 3 },
      { id: 'b', position: 3 },
      { id: 'c', position: 10 },
    ];
    // b already has position 3: no update for it.
    expect(moveUpdates(messy, 1, 1)).toEqual([set('a', 1), set('c', 2)]);
  });
});

describe('formatDayCount', () => {
  it('uses singular for one Día', () => {
    expect(formatDayCount(1)).toBe('1 Día');
    expect(formatDayCount(0)).toBe('0 Días');
  });
});
