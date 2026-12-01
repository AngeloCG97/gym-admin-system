import { describe, expect, it } from 'vitest';
import { formatCrPhone, parseCrPhone, whatsappUrl } from './whatsapp';

describe('parseCrPhone', () => {
  it.each([
    ['88887777', '88887777'],
    ['8888-7777', '88887777'],
    [' 8888 7777 ', '88887777'],
  ])('%s → %s', (input, expected) => {
    expect(parseCrPhone(input)).toBe(expected);
  });

  it.each(['', '8888777', '888877776', '+50688887777', 'abcdefgh'])('rejects %j', (input) => {
    expect(parseCrPhone(input)).toBeNull();
  });
});

describe('whatsappUrl', () => {
  it('prefixes the Costa Rica country code', () => {
    expect(whatsappUrl('88887777')).toBe('https://wa.me/50688887777');
    expect(whatsappUrl('8888-7777')).toBe('https://wa.me/50688887777');
  });

  it('adds an encoded prefilled message', () => {
    expect(whatsappUrl('88887777', 'Hola, olvidé mi contraseña')).toBe(
      'https://wa.me/50688887777?text=Hola%2C%20olvid%C3%A9%20mi%20contrase%C3%B1a',
    );
  });

  it('rejects an invalid number', () => {
    expect(() => whatsappUrl('123')).toThrow();
  });
});

it('formats a phone as 8888-7777', () => {
  expect(formatCrPhone('88887777')).toBe('8888-7777');
});
