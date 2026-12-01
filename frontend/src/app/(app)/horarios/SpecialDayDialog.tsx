'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { todayIso } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { RangesEditor } from './RangesEditor';
import { normalizeRanges, rangesError, toRangeInput, type RangeInput } from './ranges';

export interface SpecialDay {
  id: string;
  date: string;
  name: string;
  is_closed: boolean;
  ranges: { opens_at: string; closes_at: string }[];
}

export const SPECIAL_DAY_FIELDS = 'id date name is_closed ranges(order_by: { opens_at: asc }) { opens_at closes_at }';

const INSERT_SPECIAL_DAY = `mutation InsertSpecialDay($object: special_day_insert_input!) {
  insert_special_day_one(object: $object) { id }
}`;

/** Update + replace the ranges in one transaction (the "closed ⇔ no ranges" check runs at commit). */
const UPDATE_SPECIAL_DAY = `mutation UpdateSpecialDay($id: uuid!, $set: special_day_set_input!, $ranges: [special_day_range_insert_input!]!) {
  update_special_day_by_pk(pk_columns: { id: $id }, _set: $set) { id }
  delete_special_day_range(where: { special_day_id: { _eq: $id } }) { affected_rows }
  insert_special_day_range(objects: $ranges) { affected_rows }
}`;

const DELETE_SPECIAL_DAY = `mutation DeleteSpecialDay($id: uuid!) { delete_special_day_by_pk(id: $id) { id } }`;

/** Create (no `specialDay`) or edit/delete a Horario especial. Mount with a `key` to reset state. */
export function SpecialDayDialog({ specialDay, onClose }: { specialDay?: SpecialDay; onClose: () => void }) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();

  const [date, setDate] = useState(specialDay?.date ?? todayIso());
  const [name, setName] = useState(specialDay?.name ?? '');
  const [isClosed, setIsClosed] = useState(specialDay?.is_closed ?? true);
  const [ranges, setRanges] = useState<RangeInput[]>(() =>
    specialDay?.ranges.length
      ? specialDay.ranges.map((r) => toRangeInput(r.opens_at, r.closes_at))
      : [{ opensAt: '08:00', closesAt: '12:00' }],
  );
  const [touched, setTouched] = useState(false);

  const missingRanges = !isClosed && ranges.length === 0;
  const valid = date !== '' && name.trim() !== '' && (isClosed || (!missingRanges && rangesError(ranges) === null));

  const done = (message: string) => {
    notify.success(message);
    qc.invalidateQueries({ queryKey: ['special-days'] });
    qc.invalidateQueries({ queryKey: ['opening-hours-between'] });
    qc.invalidateQueries({ queryKey: ['class-occurrences'] });
    onClose();
  };

  const save = useMutation({
    mutationFn: () => {
      const fields = { date, name: name.trim(), is_closed: isClosed };
      const rangeRows = isClosed ? [] : normalizeRanges(ranges);
      return specialDay
        ? gqlRequest(UPDATE_SPECIAL_DAY, {
            id: specialDay.id,
            set: fields,
            ranges: rangeRows.map((r) => ({ ...r, special_day_id: specialDay.id })),
          })
        : gqlRequest(INSERT_SPECIAL_DAY, { object: { ...fields, ranges: { data: rangeRows } } });
    },
    onSuccess: () => done(specialDay ? 'Horario especial actualizado' : 'Horario especial creado'),
    onError: (e) => {
      if (e instanceof GraphQLRequestError && e.code === 'constraint-violation') {
        notify.error('Ya hay un Horario especial en esa fecha');
      } else if (e instanceof GraphQLRequestError && e.code === 'data-exception') {
        notify.error(e.message);
      } else {
        notify.error('No se pudo guardar el Horario especial');
      }
    },
  });

  const remove = useMutation({
    mutationFn: () => gqlRequest(DELETE_SPECIAL_DAY, { id: specialDay!.id }),
    onSuccess: () => done('Horario especial eliminado'),
    onError: () => notify.error('No se pudo eliminar el Horario especial'),
  });

  const submit = () => {
    setTouched(true);
    if (valid) save.mutate();
  };

  const onDelete = async () => {
    if (await confirm({ title: '¿Eliminar el Horario especial?', message: 'Ese día vuelve al Horario de atención.', confirmText: 'Eliminar', danger: true })) {
      remove.mutate();
    }
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle>{specialDay ? 'Editar Horario especial' : 'Nuevo Horario especial'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Fecha"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={touched && date === ''}
            helperText={touched && date === '' ? 'Requerida' : undefined}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="Nombre"
            placeholder="Feriado – Día de la Independencia"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={touched && name.trim() === ''}
            helperText={touched && name.trim() === '' ? 'Requerido' : 'Se muestra a los Clientes como motivo'}
          />
          <FormControlLabel
            control={<Switch checked={isClosed} onChange={(e) => setIsClosed(e.target.checked)} />}
            label="Cerrado todo el día"
          />
          {!isClosed && (
            <>
              <RangesEditor ranges={ranges} onChange={setRanges} touched={touched} />
              {touched && missingRanges && (
                <FormHelperText error sx={{ m: 0 }}>
                  Agrega al menos un rango o marca el día como cerrado
                </FormHelperText>
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        {specialDay && (
          <Button onClick={onDelete} color="error" sx={{ mr: 'auto' }} disabled={remove.isPending}>
            Eliminar
          </Button>
        )}
        <Button onClick={onClose} color="inherit">
          Cancelar
        </Button>
        <Button onClick={submit} variant="contained" disabled={save.isPending}>
          Guardar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
