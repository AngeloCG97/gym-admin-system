/**
 * Ranges being edited in a dialog (Horario de atención of a weekday, or a Horario especial).
 * Values are `HH:MM` from `<input type="time">`. The database enforces the same rules (CHECK + trigger).
 */
export interface RangeInput {
  opensAt: string;
  closesAt: string;
}

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/;

/** Minutes since midnight; `00:00` as a closing time means midnight (24:00). */
function minutes(time: string, closing = false): number {
  const [h, m] = time.split(':').map(Number);
  const value = h! * 60 + m!;
  return closing && value === 0 ? 24 * 60 : value;
}

/** Closing at `00:00` in the time input means midnight: stored as `24:00`. */
export function toClosingTime(time: string): string {
  return minutes(time) === 0 ? '24:00' : time;
}

/** A stored range (`05:00:00`, `24:00:00`) as time-input values (`05:00`, `00:00`). */
export function toRangeInput(opensAt: string, closesAt: string): RangeInput {
  const close = closesAt.slice(0, 5);
  return { opensAt: opensAt.slice(0, 5), closesAt: close === '24:00' ? '00:00' : close };
}

/** Error message for one range, or null when valid. */
export function rangeError(range: RangeInput): string | null {
  if (!TIME.test(range.opensAt) || !TIME.test(range.closesAt)) return 'Indica la hora de apertura y de cierre';
  if (minutes(range.opensAt) >= minutes(range.closesAt, true)) return 'La apertura debe ser antes del cierre';
  return null;
}

/** First error of the whole list (per-range errors, then overlaps), or null when everything is valid. */
export function rangesError(ranges: RangeInput[]): string | null {
  for (const range of ranges) {
    const error = rangeError(range);
    if (error) return error;
  }
  const sorted = [...ranges].sort((a, b) => minutes(a.opensAt) - minutes(b.opensAt));
  for (let i = 1; i < sorted.length; i++) {
    if (minutes(sorted[i]!.opensAt) < minutes(sorted[i - 1]!.closesAt, true)) return 'Los rangos se traslapan';
  }
  return null;
}

/** Sorted by opening time, with `00:00` closings sent as `24:00`, ready for the mutation. */
export function normalizeRanges(ranges: RangeInput[]): { opens_at: string; closes_at: string }[] {
  return [...ranges]
    .sort((a, b) => minutes(a.opensAt) - minutes(b.opensAt))
    .map((r) => ({ opens_at: r.opensAt, closes_at: toClosingTime(r.closesAt) }));
}
