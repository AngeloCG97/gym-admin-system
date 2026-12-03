'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { groupOccurrencesByDay } from '@/graphql/class-occurrences';
import { CUSTOMER_SCHEDULE_QUERY } from '@/graphql/customer-app';
import { groupSlotsByDay } from '@/graphql/opening-hours';
import { todayIso } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { ClassList } from '../ClassList';
import { dayHeading, dayHoursText, scheduleWindow, splitScheduleDays, type CustomerScheduleData } from '../cliente';

/** Horarios: Horario de atención of the next 7 days, Clases of the week and the next Horarios especiales (30 days). */
export default function CustomerSchedulePage() {
  const today = todayIso();
  const { from, weekTo, specialDaysTo } = scheduleWindow(today);
  const { data, isPending, isError } = useQuery({
    queryKey: ['customer-schedule', from],
    queryFn: () =>
      gqlRequest<CustomerScheduleData>(CUSTOMER_SCHEDULE_QUERY, { from, to: specialDaysTo, classesTo: weekTo }),
  });

  return (
    <>
      <PageHeader title="Horarios" />
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudieron cargar los horarios. Revisa tu conexión e intenta de nuevo.</Alert>
      ) : (
        <ScheduleContent data={data} today={today} weekTo={weekTo} />
      )}
    </>
  );
}

function ScheduleContent({ data, today, weekTo }: { data: CustomerScheduleData; today: string; weekTo: string }) {
  const { week, specialDays } = splitScheduleDays(groupSlotsByDay(data.opening_hours_between), weekTo);
  const classDays = groupOccurrencesByDay(data.class_occurrences);

  return (
    <Stack spacing={4}>
      <Box component="section">
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          Horario de atención
        </Typography>
        <Paper variant="outlined">
          <List disablePadding dense>
            {week.map((day, index) => (
              <ListItem key={day.day} divider={index < week.length - 1}>
                <ListItemText
                  primary={dayHeading(day.day, today)}
                  secondary={day.specialDayName ? `Horario especial: ${day.specialDayName}` : undefined}
                  slotProps={{ secondary: { color: 'warning.main' } }}
                  sx={{ flex: '1 1 40%' }}
                />
                <Typography
                  variant="body2"
                  sx={{ textAlign: 'right', color: day.isClosed ? 'text.secondary' : 'text.primary', flex: '1 1 60%' }}
                >
                  {dayHoursText(day)}
                </Typography>
              </ListItem>
            ))}
          </List>
        </Paper>
      </Box>

      <Box component="section">
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          Clases de la semana
        </Typography>
        {classDays.length === 0 ? (
          <Typography color="text.secondary">No hay Clases en los próximos 7 días.</Typography>
        ) : (
          <Stack spacing={2}>
            {classDays.map((day) => (
              <Box key={day.day}>
                <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
                  {dayHeading(day.day, today)}
                </Typography>
                <ClassList occurrences={day.occurrences} />
              </Box>
            ))}
          </Stack>
        )}
      </Box>

      <Box component="section">
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
          Próximos Horarios especiales
        </Typography>
        {specialDays.length === 0 ? (
          <Typography color="text.secondary">No hay Horarios especiales en los próximos 30 días.</Typography>
        ) : (
          <Paper variant="outlined">
            <List disablePadding dense>
              {specialDays.map((day, index) => (
                <ListItem key={day.day} divider={index < specialDays.length - 1}>
                  <ListItemText primary={`${dayHeading(day.day, today)} · ${day.specialDayName}`} secondary={dayHoursText(day)} />
                </ListItem>
              ))}
            </List>
          </Paper>
        )}
      </Box>
    </Stack>
  );
}
