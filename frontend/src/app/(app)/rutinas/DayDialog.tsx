'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { gqlRequest } from '@/lib/graphql';
import { DELETE_DAY, INSERT_DAY, UPDATE_DAY, type RoutineDay } from './routines';

/**
 * Create (no `day`, at `position`) or rename/delete a Día de rutina. Give it a `key` that changes per opening.
 */
export function DayDialog({
  routineId,
  day,
  position,
  defaultName,
  onClose,
}: {
  routineId: string;
  day?: Pick<RoutineDay, 'id' | 'name' | 'exercises'>;
  position: number;
  /** Prefilled name of a new Día, e.g. "Día 3". */
  defaultName?: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const [name, setName] = useState(day?.name ?? defaultName ?? '');
  const [touched, setTouched] = useState(false);
  const nameError = name.trim() ? undefined : 'Escriba el nombre del Día';

  const done = (message: string) => {
    notify.success(message);
    qc.invalidateQueries({ queryKey: ['routine', routineId] });
    qc.invalidateQueries({ queryKey: ['routine-templates'] });
    onClose();
  };

  const save = useMutation({
    mutationFn: (value: string) =>
      day
        ? gqlRequest(UPDATE_DAY, { id: day.id, set: { name: value } })
        : gqlRequest(INSERT_DAY, { object: { routine_id: routineId, name: value, position } }),
    onSuccess: () => done(day ? 'Día guardado' : 'Día agregado'),
    onError: () => notify.error('No se pudo guardar el Día'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_DAY, { id }),
    onSuccess: () => done('Día eliminado'),
    onError: () => notify.error('No se pudo eliminar el Día'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!nameError) save.mutate(name.trim());
  };

  const askDelete = async () => {
    if (!day) return;
    const count = day.exercises.length;
    const ok = await confirm({
      title: `¿Eliminar ${day.name}?`,
      message: count > 0 ? `También se eliminarán sus ${count === 1 ? 'Ejercicio' : `${count} Ejercicios`}.` : undefined,
      confirmText: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(day.id);
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{day ? 'Editar Día' : 'Nuevo Día'}</DialogTitle>
        <DialogContent>
          <TextField
            label="Nombre del Día"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={touched && !!nameError}
            helperText={touched && nameError ? nameError : 'P. ej. Día 1 – Pecho y tríceps'}
            autoFocus
            required
            fullWidth
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          {day && (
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
