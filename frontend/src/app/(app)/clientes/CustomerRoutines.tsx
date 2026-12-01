'use client';

import AddIcon from '@mui/icons-material/Add';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { gqlRequest } from '@/lib/graphql';
import { AssignRoutineDialog } from '../rutinas/AssignRoutineDialog';
import { RoutineEditor } from '../rutinas/RoutineEditor';
import { CUSTOMER_ROUTINES_QUERY, formatTimestampDate, type RoutineSummary } from '../rutinas/routines';

/**
 * Section "Rutinas" of the Cliente's ficha: the active Rutina (editable), "Asignar Rutina" and the historial
 * (previous Rutinas, read-only, loaded when expanded).
 */
export function CustomerRoutines({ customerId }: { customerId: string }) {
  const [assigning, setAssigning] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ['customer-routines', customerId],
    queryFn: () => gqlRequest<{ routine: RoutineSummary[] }>(CUSTOMER_ROUTINES_QUERY, { customerId }),
  });
  const active = data?.routine.find((r) => r.archived_at === null);
  const history = data?.routine.filter((r) => r.archived_at !== null) ?? [];

  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
        <Typography variant="h6" component="h2" sx={{ flexGrow: 1 }}>
          Rutinas
        </Typography>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setAssigning(Date.now())} disabled={isPending}>
          Asignar Rutina
        </Button>
      </Box>

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar las Rutinas.</Alert>
      ) : (
        <>
          {active ? (
            <RoutineEditor routineId={active.id} subtitle={`Activa desde ${formatTimestampDate(active.created_at)}`} />
          ) : (
            <Typography color="text.secondary">
              No tiene una Rutina activa. Asígnele una desde una Plantilla o vacía.
            </Typography>
          )}

          {history.length > 0 && (
            <>
              <Typography variant="subtitle1" component="h3" sx={{ mt: 3, mb: 1, fontWeight: 600 }}>
                Historial
              </Typography>
              {history.map((routine) => (
                <Accordion
                  key={routine.id}
                  variant="outlined"
                  disableGutters
                  expanded={expanded === routine.id}
                  onChange={(_, isExpanded) => setExpanded(isExpanded ? routine.id : null)}
                >
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{routine.name}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {formatTimestampDate(routine.created_at)} – {formatTimestampDate(routine.archived_at!)}
                      </Typography>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails>
                    {expanded === routine.id && <RoutineEditor routineId={routine.id} readOnly />}
                  </AccordionDetails>
                </Accordion>
              ))}
            </>
          )}
        </>
      )}

      {assigning !== null && (
        <AssignRoutineDialog key={assigning} customerId={customerId} hasActive={!!active} onClose={() => setAssigning(null)} />
      )}
    </Box>
  );
}
