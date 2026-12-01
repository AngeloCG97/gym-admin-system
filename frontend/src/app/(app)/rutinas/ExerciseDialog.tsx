'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { gqlRequest } from '@/lib/graphql';
import { DELETE_EXERCISE, INSERT_EXERCISE, UPDATE_EXERCISE, textOrNull, type Exercise } from './routines';

/**
 * Create (no `exercise`, at `position` of the Día `dayId`) or edit/delete an Ejercicio. All its fields are free
 * text. Give it a `key` that changes per opening so its fields reset.
 */
export function ExerciseDialog({
  routineId,
  dayId,
  exercise,
  position,
  onClose,
}: {
  routineId: string;
  dayId: string;
  exercise?: Exercise;
  position: number;
  onClose: () => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const [name, setName] = useState(exercise?.name ?? '');
  const [sets, setSets] = useState(exercise?.sets ?? '');
  const [reps, setReps] = useState(exercise?.reps ?? '');
  const [load, setLoad] = useState(exercise?.load ?? '');
  const [rest, setRest] = useState(exercise?.rest ?? '');
  const [notes, setNotes] = useState(exercise?.notes ?? '');
  const [touched, setTouched] = useState(false);
  const nameError = name.trim() ? undefined : 'Escriba el nombre del Ejercicio';

  const done = (message: string) => {
    notify.success(message);
    qc.invalidateQueries({ queryKey: ['routine', routineId] });
    onClose();
  };

  const save = useMutation({
    mutationFn: (values: Omit<Exercise, 'id' | 'position'>) =>
      exercise
        ? gqlRequest(UPDATE_EXERCISE, { id: exercise.id, set: values })
        : gqlRequest(INSERT_EXERCISE, { object: { ...values, routine_day_id: dayId, position } }),
    onSuccess: () => done(exercise ? 'Ejercicio guardado' : 'Ejercicio agregado'),
    onError: () => notify.error('No se pudo guardar el Ejercicio'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_EXERCISE, { id }),
    onSuccess: () => done('Ejercicio eliminado'),
    onError: () => notify.error('No se pudo eliminar el Ejercicio'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (nameError) return;
    save.mutate({
      name: name.trim(),
      sets: textOrNull(sets),
      reps: textOrNull(reps),
      load: textOrNull(load),
      rest: textOrNull(rest),
      notes: textOrNull(notes),
    });
  };

  const askDelete = async () => {
    if (exercise && (await confirm({ title: `¿Eliminar ${exercise.name}?`, confirmText: 'Eliminar', danger: true }))) {
      remove.mutate(exercise.id);
    }
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{exercise ? 'Editar Ejercicio' : 'Nuevo Ejercicio'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Ejercicio"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={touched && !!nameError}
              helperText={touched && nameError ? nameError : 'P. ej. Press de banca'}
              autoFocus
              required
              fullWidth
            />
            <Stack direction="row" spacing={2}>
              <TextField label="Series" value={sets} onChange={(e) => setSets(e.target.value)} placeholder="4" fullWidth />
              <TextField
                label="Repeticiones"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                placeholder="10-12, al fallo"
                fullWidth
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField label="Carga" value={load} onChange={(e) => setLoad(e.target.value)} placeholder="20 kg" fullWidth />
              <TextField label="Descanso" value={rest} onChange={(e) => setRest(e.target.value)} placeholder="90 s" fullWidth />
            </Stack>
            <TextField label="Notas" value={notes} onChange={(e) => setNotes(e.target.value)} multiline minRows={2} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions>
          {exercise && (
            <Button color="error" onClick={askDelete} loading={remove.isPending} sx={{ mr: 'auto' }}>
              Eliminar
            </Button>
          )}
          <Button onClick={onClose} color="inherit">
            Cancelar
          </Button>
          <Button type="submit" variant="contained" loading={save.isPending}>
            Guardar
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
