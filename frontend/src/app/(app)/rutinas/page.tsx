'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { gqlRequest } from '@/lib/graphql';
import { RoutineDialog } from './RoutineDialog';
import { DELETE_ROUTINE, TEMPLATES_QUERY, formatDayCount, type RoutineTemplate } from './routines';

/** Plantillas de rutina: list, create (then edit it in /rutinas/detalle/), delete. */
export default function RoutineTemplatesPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const [creating, setCreating] = useState<number | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ['routine-templates'],
    queryFn: () => gqlRequest<{ routine: RoutineTemplate[] }>(TEMPLATES_QUERY),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_ROUTINE, { id }),
    onSuccess: () => {
      notify.success('Plantilla de rutina eliminada');
      qc.invalidateQueries({ queryKey: ['routine-templates'] });
    },
    onError: () => notify.error('No se pudo eliminar la Plantilla de rutina'),
  });

  const askDelete = async (template: RoutineTemplate) => {
    const ok = await confirm({
      title: `¿Eliminar la Plantilla ${template.name}?`,
      message: 'Las Rutinas ya asignadas a Clientes no cambian.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(template.id);
  };

  return (
    <>
      <PageHeader
        title="Rutinas"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(Date.now())}>
            Nueva Plantilla
          </Button>
        }
      />
      <Typography color="text.secondary" sx={{ mb: 2, mt: -1 }}>
        Plantillas de rutina para reutilizar. Cada Cliente recibe una copia desde su ficha (&quot;Asignar Rutina&quot;),
        que luego se ajusta solo para él.
      </Typography>

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar las Plantillas de rutina.</Alert>
      ) : data.routine.length === 0 ? (
        <Typography color="text.secondary">
          Todavía no hay Plantillas. Cree la primera con &quot;Nueva Plantilla&quot; (p. ej. Hipertrofia principiante).
        </Typography>
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {data.routine.map((template, index) => (
              <ListItem
                key={template.id}
                disablePadding
                divider={index < data.routine.length - 1}
                secondaryAction={
                  <IconButton edge="end" aria-label={`Eliminar ${template.name}`} onClick={() => askDelete(template)}>
                    <DeleteIcon />
                  </IconButton>
                }
              >
                <ListItemButton component={Link} href={`/rutinas/detalle/?id=${template.id}`} sx={{ pr: 7 }}>
                  <ListItemText
                    primary={template.name}
                    secondary={[formatDayCount(template.days_aggregate.aggregate.count), template.notes].filter(Boolean).join(' · ')}
                    slotProps={{
                      primary: { sx: { fontWeight: 600, overflowWrap: 'anywhere' } },
                      secondary: { sx: { overflowWrap: 'anywhere' } },
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Paper>
      )}

      {creating !== null && (
        <RoutineDialog
          key={creating}
          onClose={() => setCreating(null)}
          onCreated={(id) => router.push(`/rutinas/detalle/?id=${id}`)}
        />
      )}
    </>
  );
}
