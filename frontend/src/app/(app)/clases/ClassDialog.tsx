'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormHelperText from '@mui/material/FormHelperText';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { gqlRequest } from '@/lib/graphql';
import { WEEKDAYS, weekdayName } from '@/lib/hours';
import {
  INSERT_CLASS,
  SAVE_CLASS,
  newScheduleColumns,
  scheduleChanges,
  scheduleError,
  toScheduleInput,
  validateClassForm,
  type ClassValues,
  type GymClass,
  type ScheduleInput,
} from './classes';

const DEFAULT_SCHEDULE: ScheduleInput = { weekday: 1, startsAt: '18:00', endsAt: '19:00' };

/** Suggests a new Horario de clase: the same hours as the last one, the next day. */
function nextSchedule(list: ScheduleInput[]): ScheduleInput {
  const last = list.at(-1);
  if (!last) return DEFAULT_SCHEDULE;
  return { weekday: (last.weekday % 7) + 1, startsAt: last.startsAt, endsAt: last.endsAt };
}

/**
 * Create (no `gymClass`) or edit a Clase with its Horarios de clase. Give it a `key` that changes per opening
 * so its fields reset.
 */
export function ClassDialog({ gymClass, onClose }: { gymClass?: GymClass; onClose: () => void }) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();

  const [name, setName] = useState(gymClass?.name ?? '');
  const [instructor, setInstructor] = useState(gymClass?.instructor ?? '');
  const [description, setDescription] = useState(gymClass?.description ?? '');
  const [schedules, setSchedules] = useState<ScheduleInput[]>(() =>
    gymClass ? gymClass.schedules.map(toScheduleInput) : [DEFAULT_SCHEDULE],
  );
  const [touched, setTouched] = useState(false);

  const { values, errors } = validateClassForm({ name, instructor, description, schedules });

  const save = useMutation({
    mutationFn: (v: ClassValues) =>
      gymClass
        ? gqlRequest(SAVE_CLASS, { id: gymClass.id, set: v, ...scheduleChanges(gymClass.id, gymClass.schedules, schedules) })
        : gqlRequest(INSERT_CLASS, { object: { ...v, schedules: { data: newScheduleColumns(schedules) } } }),
    onSuccess: () => {
      notify.success(gymClass ? 'Clase guardada' : 'Clase creada');
      qc.invalidateQueries({ queryKey: ['classes'] });
      qc.invalidateQueries({ queryKey: ['class-occurrences'] });
      onClose();
    },
    onError: () => notify.error('No se pudo guardar la Clase'),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (values) save.mutate(values);
  };

  const update = (index: number, patch: Partial<ScheduleInput>) =>
    setSchedules((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} maxWidth="sm" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>{gymClass ? 'Editar Clase' : 'Nueva Clase'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Nombre"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={touched && !!errors?.name}
              helperText={touched && errors?.name ? errors.name : 'P. ej. Cardio dance, Spinning, Yoga'}
              autoFocus={!gymClass}
              required
              fullWidth
            />
            <TextField label="Instructor" value={instructor} onChange={(e) => setInstructor(e.target.value)} fullWidth />
            <TextField
              label="Descripción"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              multiline
              minRows={2}
              fullWidth
            />

            <Typography variant="subtitle2" sx={{ pt: 1 }}>
              Horarios
            </Typography>
            {schedules.map((schedule, index) => {
              const invalid = touched && scheduleError(schedule) !== null;
              return (
                <Stack key={schedule.id ?? `new-${index}`} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField
                    select
                    label="Día"
                    value={schedule.weekday}
                    onChange={(e) => update(index, { weekday: Number(e.target.value) })}
                    sx={{ flex: { sm: 1.2 }, minWidth: 0 }}
                  >
                    {WEEKDAYS.map((day) => (
                      <MenuItem key={day} value={day}>
                        {weekdayName(day)}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Stack direction="row" spacing={1} sx={{ flex: { sm: 2 }, alignItems: 'center' }}>
                    <TextField
                      label="Inicio"
                      type="time"
                      value={schedule.startsAt}
                      onChange={(e) => update(index, { startsAt: e.target.value })}
                      error={invalid}
                      slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 300 } }}
                      sx={{ flex: 1, minWidth: 0 }}
                    />
                    <TextField
                      label="Fin"
                      type="time"
                      value={schedule.endsAt}
                      onChange={(e) => update(index, { endsAt: e.target.value })}
                      error={invalid}
                      slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 300 } }}
                      sx={{ flex: 1, minWidth: 0 }}
                    />
                    <IconButton
                      aria-label="Quitar horario"
                      onClick={() => setSchedules((list) => list.filter((_, i) => i !== index))}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Stack>
                </Stack>
              );
            })}
            {touched && errors?.schedules && (
              <FormHelperText error sx={{ m: 0 }}>
                {errors.schedules}
              </FormHelperText>
            )}
            <Button
              startIcon={<AddIcon />}
              onClick={() => setSchedules((list) => [...list, nextSchedule(list)])}
              sx={{ alignSelf: 'flex-start' }}
            >
              Agregar horario
            </Button>
            {gymClass && (
              <FormHelperText sx={{ m: 0 }}>
                Quitar un horario o cambiarle el día borra las fechas que tenga canceladas a mano.
              </FormHelperText>
            )}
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
