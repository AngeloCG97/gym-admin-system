'use client';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { ASSIGN_ROUTINE, TEMPLATES_QUERY, formatDayCount, textOrNull, type RoutineTemplate } from './routines';

/**
 * "Asignar Rutina": new active Rutina for the Cliente, copied from a Plantilla de rutina or empty
 * (`assign_routine`; the current active Rutina goes to the historial). Give it a `key` per opening.
 */
export function AssignRoutineDialog({
  customerId,
  hasActive,
  onClose,
}: {
  customerId: string;
  hasActive: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const qc = useQueryClient();
  const notify = useNotify();
  const [templateId, setTemplateId] = useState('');
  const [name, setName] = useState('');

  const templates = useQuery({
    queryKey: ['routine-templates'],
    queryFn: () => gqlRequest<{ routine: RoutineTemplate[] }>(TEMPLATES_QUERY),
  });
  const template = templates.data?.routine.find((t) => t.id === templateId);

  const assign = useMutation({
    mutationFn: () => gqlRequest(ASSIGN_ROUTINE, { customerId, templateId: templateId || null, name: textOrNull(name) }),
    onSuccess: () => {
      notify.success('Rutina asignada');
      qc.invalidateQueries({ queryKey: ['customer-routines', customerId] });
      onClose();
    },
    onError: (error) =>
      notify.error(
        error instanceof GraphQLRequestError && error.code === 'data-exception' ? error.message : 'No se pudo asignar la Rutina',
      ),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    assign.mutate();
  };

  return (
    <Dialog open onClose={onClose} fullScreen={fullScreen} maxWidth="xs" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>Asignar Rutina</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {hasActive && <Alert severity="info">La Rutina activa pasará al historial.</Alert>}
            <TextField
              select
              label="Plantilla de rutina"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              helperText={templates.isError ? 'No se pudieron cargar las Plantillas' : 'Se copia para este Cliente; luego se puede ajustar.'}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              fullWidth
            >
              <MenuItem value="">Rutina vacía</MenuItem>
              {templates.data?.routine.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  {t.name} ({formatDayCount(t.days_aggregate.aggregate.count)})
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Nombre"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={template?.name ?? 'Rutina'}
              helperText="Opcional: si se deja vacío, toma el de la Plantilla."
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} color="inherit">
            Cancelar
          </Button>
          <Button type="submit" variant="contained" loading={assign.isPending}>
            Asignar
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
