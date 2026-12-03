'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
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
import {
  CLASS_OCCURRENCES,
  cancellationText,
  groupOccurrencesByDay,
  type ClassOccurrence,
  type ClassOccurrencesData,
} from '@/graphql/class-occurrences';
import { addDays, formatDate, todayIso } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatTimeRange, weekdayName } from '@/lib/hours';
import { CancelOccurrenceDialog } from './CancelOccurrenceDialog';
import { ClassDialog } from './ClassDialog';
import { CLASSES_QUERY, DELETE_CLASS, UNDO_CANCELLATION, formatSchedules, type ClassesData, type GymClass } from './classes';

/** Days shown in "Próximas fechas", today included. */
const UPCOMING_DAYS = 14;

export default function ClassesPage() {
  // `key` changes on every opening so the dialog starts with fresh fields.
  const [dialog, setDialog] = useState<{ key: number; gymClass?: GymClass } | null>(null);

  return (
    <>
      <PageHeader
        title="Clases"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ key: Date.now() })}>
            Nueva Clase
          </Button>
        }
      />
      <Stack spacing={4}>
        <ClassList onEdit={(gymClass) => setDialog({ key: Date.now(), gymClass })} />
        <UpcomingDates />
      </Stack>
      {dialog && <ClassDialog key={dialog.key} gymClass={dialog.gymClass} onClose={() => setDialog(null)} />}
    </>
  );
}

/** The Clases with their Horarios de clase. */
function ClassList({ onEdit }: { onEdit: (gymClass: GymClass) => void }) {
  const qc = useQueryClient();
  const notify = useNotify();
  const confirm = useConfirm();
  const { data, isPending, isError } = useQuery({
    queryKey: ['classes'],
    queryFn: () => gqlRequest<ClassesData>(CLASSES_QUERY),
  });

  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_CLASS, { id }),
    onSuccess: () => {
      notify.success('Clase eliminada');
      qc.invalidateQueries({ queryKey: ['classes'] });
      qc.invalidateQueries({ queryKey: ['class-occurrences'] });
    },
    onError: () => notify.error('No se pudo eliminar la Clase'),
  });

  const askDelete = async (gymClass: GymClass) => {
    const ok = await confirm({
      title: `¿Eliminar la Clase ${gymClass.name}?`,
      message: 'Se borran también sus horarios y sus fechas canceladas. Los Clientes dejan de verla.',
      confirmText: 'Eliminar',
      danger: true,
    });
    if (ok) remove.mutate(gymClass.id);
  };

  if (isPending) return <Loading />;
  if (isError) return <Alert severity="error">No se pudieron cargar las Clases.</Alert>;
  if (data.gym_class.length === 0) {
    return (
      <Typography color="text.secondary">
        Todavía no hay Clases. Cree la primera con &quot;Nueva Clase&quot; (p. ej. Cardio dance, lunes y miércoles 6:00 p. m.).
      </Typography>
    );
  }

  return (
    <Paper variant="outlined">
      <List disablePadding>
        {data.gym_class.map((gymClass, index) => (
          <ListItem
            key={gymClass.id}
            divider={index < data.gym_class.length - 1}
            secondaryAction={
              <Stack direction="row" spacing={0.5}>
                <IconButton aria-label={`Editar ${gymClass.name}`} onClick={() => onEdit(gymClass)}>
                  <EditIcon />
                </IconButton>
                <IconButton aria-label={`Eliminar ${gymClass.name}`} onClick={() => askDelete(gymClass)} edge="end">
                  <DeleteIcon />
                </IconButton>
              </Stack>
            }
            sx={{ pr: 13, alignItems: 'flex-start' }}
          >
            <ListItemText
              primary={gymClass.instructor ? `${gymClass.name} · ${gymClass.instructor}` : gymClass.name}
              secondary={
                <>
                  {formatSchedules(gymClass.schedules).map((line) => (
                    <Box component="span" key={line} sx={{ display: 'block', color: 'text.primary' }}>
                      {line}
                    </Box>
                  ))}
                  {gymClass.schedules.length === 0 && (
                    <Box component="span" sx={{ display: 'block' }}>
                      Sin horarios
                    </Box>
                  )}
                  {gymClass.description && (
                    <Box component="span" sx={{ display: 'block', mt: 0.5 }}>
                      {gymClass.description}
                    </Box>
                  )}
                </>
              }
              slotProps={{ primary: { sx: { fontWeight: 600 } } }}
            />
          </ListItem>
        ))}
      </List>
    </Paper>
  );
}

/** "Próximas fechas": the next two weeks from class_occurrences, with "Cancelar esta fecha" / "Deshacer cancelación". */
function UpcomingDates() {
  const qc = useQueryClient();
  const notify = useNotify();
  const [cancelling, setCancelling] = useState<ClassOccurrence | null>(null);
  const today = todayIso();
  const to = addDays(today, UPCOMING_DAYS - 1);
  const { data, isPending, isError } = useQuery({
    queryKey: ['class-occurrences', today, to],
    queryFn: () => gqlRequest<ClassOccurrencesData>(CLASS_OCCURRENCES, { from: today, to }),
  });

  const undo = useMutation({
    mutationFn: (o: ClassOccurrence) => gqlRequest(UNDO_CANCELLATION, { scheduleId: o.class_schedule_id, date: o.day }),
    onSuccess: () => {
      notify.success('Cancelación deshecha');
      qc.invalidateQueries({ queryKey: ['class-occurrences'] });
    },
    onError: () => notify.error('No se pudo deshacer la cancelación'),
  });

  const days = data ? groupOccurrencesByDay(data.class_occurrences) : [];
  const outside = data?.class_occurrences.some((o) => o.status === 'scheduled' && o.outside_opening_hours) ?? false;

  return (
    <section>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Próximas fechas
      </Typography>
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar las próximas fechas.</Alert>
      ) : days.length === 0 ? (
        <Typography color="text.secondary">No hay Clases en las próximas dos semanas.</Typography>
      ) : (
        <Stack spacing={2}>
          {outside && (
            <Alert severity="warning">
              Hay Clases fuera del Horario de atención. No se cancelan solas: revise el horario de la Clase o el Horario de
              atención en Horarios.
            </Alert>
          )}
          {days.map((day) => (
            <Box key={day.day}>
              <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
                {day.day === today ? 'Hoy, ' : ''}
                {weekdayName(day.weekday)} {formatDate(day.day)}
              </Typography>
              <Paper variant="outlined">
                <List disablePadding>
                  {day.occurrences.map((o, index) => (
                    <ListItem
                      key={o.class_schedule_id}
                      divider={index < day.occurrences.length - 1}
                      sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}
                    >
                      <ListItemText
                        primary={`${formatTimeRange(o.starts_at, o.ends_at)} · ${o.name}`}
                        secondary={o.instructor}
                        slotProps={{
                          primary: {
                            sx: o.status === 'cancelled' ? { textDecoration: 'line-through', color: 'text.secondary' } : undefined,
                          },
                        }}
                        sx={{ flex: '1 1 220px', my: 0 }}
                      />
                      <OccurrenceActions
                        occurrence={o}
                        onCancel={() => setCancelling(o)}
                        onUndo={() => undo.mutate(o)}
                        undoing={undo.isPending}
                      />
                    </ListItem>
                  ))}
                </List>
              </Paper>
            </Box>
          ))}
        </Stack>
      )}
      {cancelling && (
        <CancelOccurrenceDialog
          key={`${cancelling.class_schedule_id}-${cancelling.day}`}
          occurrence={cancelling}
          onClose={() => setCancelling(null)}
        />
      )}
    </section>
  );
}

/**
 * Scheduled → "Cancelar esta fecha" (and a warning when it is outside the Horario de atención);
 * manual → its reason + "Deshacer cancelación"; automatic → the Horario especial's name, nothing to undo.
 */
function OccurrenceActions({
  occurrence,
  onCancel,
  onUndo,
  undoing,
}: {
  occurrence: ClassOccurrence;
  onCancel: () => void;
  onUndo: () => void;
  undoing: boolean;
}) {
  if (occurrence.status === 'scheduled') {
    return (
      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {occurrence.outside_opening_hours && (
          <Chip
            icon={<WarningAmberIcon />}
            label="Fuera del Horario de atención"
            color="warning"
            size="small"
            variant="outlined"
          />
        )}
        <Button size="small" color="inherit" onClick={onCancel}>
          Cancelar esta fecha
        </Button>
      </Stack>
    );
  }
  return (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Chip label={cancellationText(occurrence)} color="error" size="small" variant="outlined" />
      {occurrence.cancellation === 'automatic' ? (
        <Typography variant="caption" color="text.secondary">
          Por Horario especial
        </Typography>
      ) : (
        <Button size="small" onClick={onUndo} disabled={undoing}>
          Deshacer cancelación
        </Button>
      )}
    </Stack>
  );
}
