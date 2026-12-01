'use client';

import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import EditIcon from '@mui/icons-material/Edit';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { gqlRequest } from '@/lib/graphql';
import { DayDialog } from './DayDialog';
import { ExerciseDialog } from './ExerciseDialog';
import { RoutineDialog } from './RoutineDialog';
import {
  REORDER_DAYS,
  REORDER_EXERCISES,
  ROUTINE_QUERY,
  formatExerciseSummary,
  moveUpdates,
  nextPosition,
  type Exercise,
  type Routine,
  type RoutineDay,
} from './routines';

type DialogState =
  | { kind: 'routine' }
  | { kind: 'day'; day?: RoutineDay; position: number; defaultName?: string }
  | { kind: 'exercise'; dayId: string; exercise?: Exercise; position: number };

/** Up/down arrows to reorder a Día or Ejercicio. */
function MoveButtons({
  label,
  index,
  count,
  disabled,
  onMove,
  direction = 'row',
}: {
  label: string;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (direction: -1 | 1) => void;
  direction?: 'row' | 'column';
}) {
  return (
    <Stack direction={direction} sx={{ flexShrink: 0 }}>
      <IconButton size="small" aria-label={`Subir ${label}`} disabled={disabled || index === 0} onClick={() => onMove(-1)}>
        <ArrowUpwardIcon fontSize="small" />
      </IconButton>
      <IconButton
        size="small"
        aria-label={`Bajar ${label}`}
        disabled={disabled || index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDownwardIcon fontSize="small" />
      </IconButton>
    </Stack>
  );
}

function ExerciseText({ exercise }: { exercise: Exercise }) {
  const summary = formatExerciseSummary(exercise);
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{exercise.name}</Typography>
      {summary && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {summary}
        </Typography>
      )}
      {exercise.notes && (
        <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {exercise.notes}
        </Typography>
      )}
    </Box>
  );
}

/**
 * Shows a Rutina or Plantilla de rutina (name, notes, Días with their Ejercicios in order) and, unless `readOnly`,
 * edits it: name/notes, add/rename/delete/reorder Días and Ejercicios (tap an Ejercicio to edit or delete it).
 * Used by /rutinas/detalle/ (Plantillas) and the Rutinas section of the Cliente's ficha. `subtitle` goes under the
 * name (e.g. "Activa desde 01/03/2026").
 */
export function RoutineEditor({
  routineId,
  readOnly = false,
  subtitle,
}: {
  routineId: string;
  readOnly?: boolean;
  subtitle?: ReactNode;
}) {
  const qc = useQueryClient();
  const notify = useNotify();
  const [dialog, setDialog] = useState<(DialogState & { key: number }) | null>(null);
  const open = (state: DialogState) => setDialog({ ...state, key: Date.now() });
  const close = () => setDialog(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ['routine', routineId],
    queryFn: () => gqlRequest<{ routine_by_pk: Routine | null }>(ROUTINE_QUERY, { id: routineId }),
  });

  const reorder = useMutation({
    mutationFn: ({ document, updates }: { document: string; updates: ReturnType<typeof moveUpdates> }) =>
      gqlRequest(document, { updates }),
    onError: () => notify.error('No se pudo cambiar el orden'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['routine', routineId] }),
  });
  const move = (document: string, items: { id: string; position: number }[], index: number, direction: -1 | 1) => {
    const updates = moveUpdates(items, index, direction);
    if (updates.length > 0) reorder.mutate({ document, updates });
  };

  if (isPending) return <Loading />;
  if (isError || !data.routine_by_pk) return <Alert severity="error">No se pudo cargar la Rutina.</Alert>;
  const routine = data.routine_by_pk;
  const editable = !readOnly && routine.archived_at === null;
  const busy = reorder.isPending;

  return (
    <Stack spacing={2}>
      <Card variant="outlined">
        <CardContent sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', '&:last-child': { pb: 2 } }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere' }}>
              {routine.name}
            </Typography>
            {subtitle && (
              <Typography variant="body2" color="text.secondary">
                {subtitle}
              </Typography>
            )}
            {routine.notes && (
              <Typography sx={{ mt: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{routine.notes}</Typography>
            )}
          </Box>
          {editable && (
            <IconButton aria-label="Editar nombre y notas" onClick={() => open({ kind: 'routine' })}>
              <EditIcon />
            </IconButton>
          )}
        </CardContent>
      </Card>

      {routine.days.length === 0 && (
        <Typography color="text.secondary">
          {editable ? 'Todavía no hay Días. Agregue el primero (p. ej. "Día 1 – Pecho y tríceps").' : 'Sin Días.'}
        </Typography>
      )}

      {routine.days.map((day, dayIndex) => (
        <Card key={day.id} variant="outlined">
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 2, pr: 1, py: 1 }}>
            <Typography sx={{ flexGrow: 1, fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>{day.name}</Typography>
            {editable && (
              <>
                <MoveButtons
                  label={day.name}
                  index={dayIndex}
                  count={routine.days.length}
                  disabled={busy}
                  onMove={(direction) => move(REORDER_DAYS, routine.days, dayIndex, direction)}
                />
                <IconButton size="small" aria-label={`Editar ${day.name}`} onClick={() => open({ kind: 'day', day, position: day.position })}>
                  <EditIcon fontSize="small" />
                </IconButton>
              </>
            )}
          </Box>
          <Divider />
          {day.exercises.length === 0 && (
            <Typography color="text.secondary" sx={{ px: 2, py: 1.5 }}>
              Sin Ejercicios.
            </Typography>
          )}
          {day.exercises.map((exercise, index) => (
            <Box
              key={exercise.id}
              sx={{ display: 'flex', alignItems: 'center', borderBottom: index < day.exercises.length - 1 ? 1 : 0, borderColor: 'divider' }}
            >
              {editable ? (
                <>
                  <ListItemButton
                    aria-label={`Editar ${exercise.name}`}
                    onClick={() => open({ kind: 'exercise', dayId: day.id, exercise, position: exercise.position })}
                    sx={{ py: 1, px: 2, minWidth: 0 }}
                  >
                    <ExerciseText exercise={exercise} />
                  </ListItemButton>
                  <MoveButtons
                    label={exercise.name}
                    index={index}
                    count={day.exercises.length}
                    disabled={busy}
                    direction="column"
                    onMove={(direction) => move(REORDER_EXERCISES, day.exercises, index, direction)}
                  />
                </>
              ) : (
                <Box sx={{ py: 1, px: 2, minWidth: 0 }}>
                  <ExerciseText exercise={exercise} />
                </Box>
              )}
            </Box>
          ))}
          {editable && (
            <Box sx={{ px: 1, pb: 1, pt: day.exercises.length > 0 ? 0.5 : 0 }}>
              <Button
                size="small"
                startIcon={<AddIcon />}
                onClick={() => open({ kind: 'exercise', dayId: day.id, position: nextPosition(day.exercises) })}
              >
                Agregar Ejercicio
              </Button>
            </Box>
          )}
        </Card>
      ))}

      {editable && (
        <Box>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => open({ kind: 'day', position: nextPosition(routine.days), defaultName: `Día ${routine.days.length + 1}` })}>
            Agregar Día
          </Button>
        </Box>
      )}

      {dialog?.kind === 'routine' && <RoutineDialog key={dialog.key} routine={routine} onClose={close} />}
      {dialog?.kind === 'day' && (
        <DayDialog
          key={dialog.key}
          routineId={routine.id}
          day={dialog.day}
          position={dialog.position}
          defaultName={dialog.defaultName}
          onClose={close}
        />
      )}
      {dialog?.kind === 'exercise' && (
        <ExerciseDialog
          key={dialog.key}
          routineId={routine.id}
          dayId={dialog.dayId}
          exercise={dialog.exercise}
          position={dialog.position}
          onClose={close}
        />
      )}
    </Stack>
  );
}
