import { describe, expect, it } from 'vitest';
import { formatSentAt } from './notifications';

describe('formatSentAt', () => {
  it('shows Costa Rica time (UTC-6)', () => {
    expect(formatSentAt('2026-12-01T14:00:00+00:00')).toMatch(/^01\/12\/2026,? 8:00 a\.? ?m\.?$/);
    expect(formatSentAt('2026-12-02T00:00:00Z')).toMatch(/^01\/12\/2026,? 6:00 p\.? ?m\.?$/);
  });
});
