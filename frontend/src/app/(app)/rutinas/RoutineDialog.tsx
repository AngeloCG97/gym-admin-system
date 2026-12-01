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
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { gqlRequest } from '@/lib/graphql';
import { INSERT_TEMPLATE, UPDATE_ROUTINE, textOrNull, type RoutineSummary } from './routines';

/**
 * Name and notes (objetivo) of a Rutina or Plantilla de rutina. Without `routine` it creates a Plantilla and
 * calls `onCreated` with its id. Give it a `key` that changes per opening so its fields reset.
 */
export function RoutineDialog({
  routine,
  onClose,
  onCreated,
}: {
  routine?: Pick<RoutineSummary, 'id' | 'name' | 'notes' | 'customer_id'>;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const [name, setName] = useState(routine?.name ?? '');
  const [notes, setNotes] = useState(routine?.notes ?? '');
  const [touched, setTouched] = useState(false);
  const isTemplate = !routine || routine.customer_id === null;
  const noun = isTemplate ? 'Plantilla de rutina' : 'Rutina';

  const save = useMutation({
    mutationFn: async (values: { name: string; notes: string | null }) => {
      if (routine) {
        await gqlRequest(UPDATE_ROUTINE, { id: routine.id, set: values });
        return routine.id;
      }
      const data = await gqlRequest<{ insert_routine_one: { id: string } }>(INSERT_TEMPLATE, { object: values });
      return data.insert_routine_one.id;
    },
    onSuccess: (id) => {
      notify.success(routine ? `${noun} guardada` : `${noun} creada`);
      qc.invalidateQueries({ queryKey: ['routine', id] });
      qc.invalidateQueries({ queryKey: ['routine-templates'] });
      qc.invalidateQueries({ queryKey: ['customer-routines'] });
      if (!routine) onCreated?.(id);
      onClose();
    },
    onError: () => notify.error(`No se pudo guardar la ${noun}`),
  });

  const nameError = name.trim() ? undefined : 'Escriba el nombre';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!nameError) save.mutate({ name: name.trim(), notes: textOrNull(notes) });
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{routine ? `Editar ${noun}` : `Nueva ${noun}`}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Nombre"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={touched && !!nameError}
              helperText={touched && nameError ? nameError : isTemplate ? 'P. ej. Hipertrofia principiante' : undefined}
              autoFocus
              required
              fullWidth
            />
            <TextField
              label="Objetivo o notas"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              multiline
              minRows={2}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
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
