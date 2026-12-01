import { describe, expect, it } from 'vitest';
import { formatDays, validatePlanForm } from './plans';

describe('validatePlanForm', () => {
  it('returns trimmed, typed values', () => {
    expect(validatePlanForm({ name: '  Mensual ', days: '30', price: '20 000' })).toEqual({
      values: { name: 'Mensual', days: 30, price: 20000 },
      errors: null,
    });
  });

  it('reports every invalid field', () => {
    const result = validatePlanForm({ name: ' ', days: '0', price: '-1' });
    expect(result.values).toBeNull();
    expect(Object.keys(result.errors ?? {})).toEqual(['name', 'days', 'price']);
  });

  it.each(['1.5', 'x', '', '-3'])('rejects days %j', (days) => {
    expect(validatePlanForm({ name: 'Diario', days, price: '2000' }).errors?.days).toBeDefined();
  });

  it('rejects a price beyond numeric(12,2)', () => {
    expect(validatePlanForm({ name: 'X', days: '1', price: '10000000000' }).errors?.price).toBeDefined();
  });
});

describe('formatDays', () => {
  it('uses singular for one day', () => {
    expect(formatDays(1)).toBe('1 día');
    expect(formatDays(30)).toBe('30 días');
  });
});
