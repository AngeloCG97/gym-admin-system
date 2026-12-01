import { describe, expect, it } from 'vitest';
import { formatPhone, normalizePhone, whatsappUrl } from './phone';

describe('normalizePhone', () => {
  it.each([
    ['88887777', '88887777'],
    ['8888-7777', '88887777'],
    [' 8888 7777 ', '88887777'],
    ['+506 8888-7777', '88887777'],
    ['(506) 8888.7777', '88887777'],
  ])('normalizes %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '8888-777', '888877771', 'abcdefgh', '+1 8888 7777'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('formatPhone', () => {
  it('adds a dash to 8 digits and leaves anything else alone', () => {
    expect(formatPhone('88887777')).toBe('8888-7777');
    expect(formatPhone('123')).toBe('123');
  });
});

describe('whatsappUrl', () => {
  it('prefixes the Costa Rica country code', () => {
    expect(whatsappUrl('88887777')).toBe('https://wa.me/50688887777');
    expect(whatsappUrl('8888-7777')).toBe('https://wa.me/50688887777');
  });

  it('encodes the prefilled message', () => {
    expect(whatsappUrl('88887777', 'Hola, Ana & co.')).toBe('https://wa.me/50688887777?text=Hola%2C%20Ana%20%26%20co.');
  });
});
