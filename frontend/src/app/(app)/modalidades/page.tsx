'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useConfirm, useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { GraphQLRequestError, gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import { PlanDialog } from './PlanDialog';
import { DELETE_PLAN, PLANS_QUERY, formatDays, type Plan, type PlansData } from './plans';

export default function PlansPage() {
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  // `key` changes on every opening so the dialog starts with fresh fields.
  const [dialog, setDialog] = useState<{ key: number; plan?: Plan } | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ['plans'],
    queryFn: () => gqlRequest<PlansData>(PLANS_QUERY),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_PLAN, { id }),
    onSuccess: () => {
      notify.success('Modalidad eliminada');
      qc.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (error) =>
      notify.error(
        error instanceof GraphQLRequestError && error.code === 'constraint-violation'
          ? 'No se puede eliminar: la Modalidad tiene Pagos'
          : 'No se pudo eliminar la Modalidad',
      ),
  });

  const askDelete = async (plan: Plan) => {
    const ok = await confirm({
      title: `¿Eliminar la Modalidad ${plan.name}?`,
      message: 'Solo se puede eliminar si no tiene Pagos.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(plan.id);
  };

  return (
    <>
      <PageHeader
        title="Modalidades"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ key: Date.now() })}>
            Nueva
          </Button>
        }
      />

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar las Modalidades.</Alert>
      ) : data.plan.length === 0 ? (
        <Typography color="text.secondary">
          Todavía no hay Modalidades. Cree la primera con &quot;Nueva&quot; (p. ej. Mensual, 30 días).
        </Typography>
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {data.plan.map((plan, index) => (
              <ListItem
                key={plan.id}
                divider={index < data.plan.length - 1}
                secondaryAction={
                  <Stack direction="row" spacing={0.5}>
                    <IconButton aria-label={`Editar ${plan.name}`} onClick={() => setDialog({ key: Date.now(), plan })}>
                      <EditIcon />
                    </IconButton>
                    <IconButton aria-label={`Eliminar ${plan.name}`} onClick={() => askDelete(plan)} edge="end">
                      <DeleteIcon />
                    </IconButton>
                  </Stack>
                }
                sx={{ pr: 13 }}
              >
                <ListItemText
                  primary={plan.name}
                  secondary={`${formatDays(plan.days)} · ${formatColones(plan.price)}`}
                  slotProps={{ primary: { sx: { fontWeight: 600 } } }}
                />
              </ListItem>
            ))}
          </List>
        </Paper>
      )}

      {dialog && <PlanDialog key={dialog.key} open plan={dialog.plan} onClose={() => setDialog(null)} />}
    </>
  );
}
