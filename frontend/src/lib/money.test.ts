import { describe, expect, it } from 'vitest';
import { formatColones, parseColones } from './money';

/** Expected strings use a plain space for readability; the formatter uses a non-breaking one. */
const nbsp = (s: string) => s.replaceAll(' ', ' ');

describe('formatColones', () => {
  it('groups thousands with a non-breaking space and drops ,00', () => {
    expect(formatColones(20000)).toBe(nbsp('₡20 000'));
    expect(formatColones(1234567)).toBe(nbsp('₡1 234 567'));
    expect(formatColones(999)).toBe('₡999');
    expect(formatColones(0)).toBe('₡0');
  });

  it('shows two decimals with a comma when there are céntimos', () => {
    expect(formatColones(1500.5)).toBe(nbsp('₡1 500,50'));
    expect(formatColones(0.05)).toBe('₡0,05');
    expect(formatColones(12345.67)).toBe(nbsp('₡12 345,67'));
  });

  it('rounds to céntimos', () => {
    expect(formatColones(1.005 + 0.0001)).toBe('₡1,01');
    expect(formatColones(999.999)).toBe(nbsp('₡1 000'));
  });

  it('puts the sign before ₡ and never shows -₡0', () => {
    expect(formatColones(-2500)).toBe(nbsp('-₡2 500'));
    expect(formatColones(-0.001)).toBe('₡0');
  });
});

describe('parseColones', () => {
  it.each([
    ['20000', 20000],
    ['20 000', 20000],
    ['20 000', 20000],
    ['20.000', 20000],
    ['₡20 000', 20000],
    ['1 500,50', 1500.5],
    ['1500.5', 1500.5],
    ['1.000.000', 1000000],
    ['0', 0],
  ])('parses %j', (input, expected) => {
    expect(parseColones(input)).toBe(expected);
  });

  it.each(['', 'abc', '-100', '1,234', '12,5,0', '1,'])('rejects %j', (input) => {
    expect(parseColones(input)).toBeNull();
  });
});
