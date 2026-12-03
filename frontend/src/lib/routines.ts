/**
 * Pure helpers to show Rutinas, shared by the Administrador's editor (`(app)/rutinas/`) and the Cliente's
 * Mi Rutina (`cliente/rutina/`).
 */

/** The columns of `routine_exercise` that make up its summary line. */
export interface ExerciseSummaryFields {
  sets: string | null;
  reps: string | null;
  load: string | null;
  rest: string | null;
}

/** "4 × 10-12 · 20 kg · Descanso 90 s" (only the parts that are filled in). */
export function formatExerciseSummary(exercise: ExerciseSummaryFields): string {
  const sets = exercise.sets?.trim();
  const reps = exercise.reps?.trim();
  const load = exercise.load?.trim();
  const rest = exercise.rest?.trim();
  const parts: string[] = [];
  if (sets && reps) parts.push(`${sets} × ${reps}`);
  else if (sets) parts.push(`${sets} ${sets === '1' ? 'serie' : 'series'}`);
  else if (reps) parts.push(`${reps} reps`);
  if (load) parts.push(load);
  if (rest) parts.push(`Descanso ${rest}`);
  return parts.join(' · ');
}

/** Costa Rica date (`dd/mm/aaaa`) of a timestamp such as `created_at` / `archived_at`. */
export function formatTimestampDate(timestamp: string): string {
  return new Intl.DateTimeFormat('es-CR', {
    timeZone: 'America/Costa_Rica',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(timestamp));
}
