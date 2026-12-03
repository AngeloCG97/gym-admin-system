'use client';

import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import type { ClassOccurrence } from '@/graphql/class-occurrences';
import { formatDate } from '@/lib/dates';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { formatTimeRange, weekdayName } from '@/lib/hours';
import { CANCEL_OCCURRENCE } from './classes';

/** "Cancelar esta fecha": cancels one date of a Clase by hand, with an optional reason the Clientes will see. */
export function CancelOccurrenceDialog({ occurrence, onClose }: { occurrence: ClassOccurrence; onClose: () => void }) {
  const qc = useQueryClient();
  const notify = useNotify();
  const [reason, setReason] = useState('');

  const cancel = useMutation({
    mutationFn: () =>
      gqlRequest(CANCEL_OCCURRENCE, {
        scheduleId: occurrence.class_schedule_id,
        date: occurrence.day,
        reason: reason.trim() || null,
      }),
    onSuccess: () => {
      notify.success('Clase cancelada');
      qc.invalidateQueries({ queryKey: ['class-occurrences'] });
      onClose();
    },
    onError: (e) =>
      notify.error(
        e instanceof GraphQLRequestError && e.code === 'constraint-violation'
          ? 'Esa fecha ya estaba cancelada'
          : e instanceof GraphQLRequestError && e.code === 'data-exception'
            ? e.message
            : 'No se pudo cancelar la Clase',
      ),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    cancel.mutate();
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>Cancelar esta fecha</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography>
              {occurrence.name}, {weekdayName(occurrence.weekday).toLowerCase()} {formatDate(occurrence.day)},{' '}
              {formatTimeRange(occurrence.starts_at, occurrence.ends_at)}.
            </Typography>
            <TextField
              label="Motivo (opcional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              helperText="Lo ven los Clientes, p. ej. Instructora enferma"
              autoFocus
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} color="inherit">
            Volver
          </Button>
          <Button type="submit" variant="contained" color="error" loading={cancel.isPending}>
            Cancelar la Clase
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
