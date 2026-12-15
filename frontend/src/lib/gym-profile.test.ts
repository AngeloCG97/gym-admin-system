import { describe, expect, it } from 'vitest';
import { planDaysText, profileUrl } from './gym-profile';

describe('planDaysText', () => {
  it('uses singular for one day', () => {
    expect(planDaysText(1)).toBe('1 día');
    expect(planDaysText(30)).toBe('30 días');
  });
});

describe('profileUrl', () => {
  it('builds the absolute link to /perfil/', () => {
    // basePath is empty in tests (NEXT_PUBLIC_BASE_PATH unset).
    expect(profileUrl('https://example.com')).toBe('https://example.com/perfil/');
  });
});
