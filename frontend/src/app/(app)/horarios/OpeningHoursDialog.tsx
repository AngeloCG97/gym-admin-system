'use client';

import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { WEEKDAYS, weekdayName } from '@/lib/hours';
import { RangesEditor } from './RangesEditor';
import { normalizeRanges, rangesError, toRangeInput } from './ranges';

export interface OpeningHoursRow {
  id: string;
  weekday: number;
  opens_at: string;
  closes_at: string;
}

/** Replaces the ranges of the chosen weekdays in one transaction (no ranges = closed). */
const SAVE_WEEKDAYS = `mutation SaveOpeningHours($weekdays: [smallint!]!, $objects: [opening_hours_insert_input!]!) {
  delete_opening_hours(where: { weekday: { _in: $weekdays } }) { affected_rows }
  insert_opening_hours(objects: $objects) { affected_rows }
}`;

/**
 * Edits the Horario de atención of one weekday; "Aplicar también a" copies the same ranges to other days.
 * Mount with a `key` to reset state.
 */
export function OpeningHoursDialog({
  weekday,
  rows,
  onClose,
}: {
  weekday: number;
  /** Current ranges of `weekday`. */
  rows: OpeningHoursRow[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();

  const [ranges, setRanges] = useState(() => rows.map((r) => toRangeInput(r.opens_at, r.closes_at)));
  const [alsoFor, setAlsoFor] = useState<number[]>([]);
  const [touched, setTouched] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const weekdays = [weekday, ...alsoFor];
      const normalized = normalizeRanges(ranges);
      const objects = weekdays.flatMap((day) => normalized.map((r) => ({ ...r, weekday: day })));
      return gqlRequest(SAVE_WEEKDAYS, { weekdays, objects });
    },
    onSuccess: () => {
      notify.success('Horario de atención guardado');
      qc.invalidateQueries({ queryKey: ['opening-hours'] });
      qc.invalidateQueries({ queryKey: ['opening-hours-between'] });
      qc.invalidateQueries({ queryKey: ['class-occurrences'] });
      onClose();
    },
    onError: (e) =>
      notify.error(e instanceof GraphQLRequestError && e.code === 'data-exception' ? e.message : 'No se pudo guardar el horario'),
  });

  const submit = () => {
    setTouched(true);
    if (rangesError(ranges) === null) save.mutate();
  };

  const toggle = (day: number) => setAlsoFor((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} fullWidth maxWidth="sm">
      <DialogTitle>Horario de atención: {weekdayName(weekday).toLowerCase()}</DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ pt: 1 }}>
          <RangesEditor
            ranges={ranges}
            onChange={setRanges}
            touched={touched}
            emptyText="Sin rangos: el Gimnasio está cerrado este día."
          />
          <Stack spacing={1}>
            <Typography variant="body2" color="text.secondary">
              Aplicar también a
            </Typography>
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
              {WEEKDAYS.filter((d) => d !== weekday).map((day) => (
                <Chip
                  key={day}
                  label={weekdayName(day)}
                  color={alsoFor.includes(day) ? 'primary' : 'default'}
                  variant={alsoFor.includes(day) ? 'filled' : 'outlined'}
                  onClick={() => toggle(day)}
                />
              ))}
            </Stack>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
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
