'use client';

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { CUSTOMER_ROUTINES_QUERY } from '@/graphql/customer-app';
import { gqlRequest } from '@/lib/graphql';
import { formatTimestampDate } from '@/lib/routines';
import { splitRoutines, type CustomerRoutinesData } from '../cliente';
import { RoutineDays } from '../RoutineDays';

/** Mi Rutina: the active Rutina with its Días and Ejercicios, and the 2 previous ones (collapsed). */
export default function CustomerRoutinePage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['customer-routines'],
    queryFn: () => gqlRequest<CustomerRoutinesData>(CUSTOMER_ROUTINES_QUERY),
  });

  return (
    <>
      <PageHeader title="Mi Rutina" />
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudo cargar tu Rutina. Revisa tu conexión e intenta de nuevo.</Alert>
      ) : (
        <RoutineContent data={data} />
      )}
    </>
  );
}

function RoutineContent({ data }: { data: CustomerRoutinesData }) {
  const { active, previous } = splitRoutines(data.routine);

  return (
    <Stack spacing={3}>
      {active ? (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="h5" component="h2">
              {active.name}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Desde el {formatTimestampDate(active.created_at)}
            </Typography>
            <RoutineDays routine={active} />
          </CardContent>
        </Card>
      ) : (
        <Typography color="text.secondary">
          Todavía no tienes una Rutina asignada. Pídele una al Administrador del Gimnasio.
        </Typography>
      )}

      {previous.length > 0 && (
        <Box component="section">
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Rutinas anteriores
          </Typography>
          {previous.map((routine) => (
            <Accordion key={routine.id} variant="outlined" disableGutters>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Box>
                  <Typography>{routine.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {formatTimestampDate(routine.created_at)} – {formatTimestampDate(routine.archived_at!)}
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <RoutineDays routine={routine} />
              </AccordionDetails>
            </Accordion>
          ))}
        </Box>
      )}
    </Stack>
  );
}
