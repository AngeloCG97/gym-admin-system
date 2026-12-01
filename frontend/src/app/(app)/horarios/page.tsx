'use client';

import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { formatDate, todayIso } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { WEEKDAYS, formatTimeRange, isoWeekday, weekdayName } from '@/lib/hours';
import { OpeningHoursDialog, type OpeningHoursRow } from './OpeningHoursDialog';
import { SPECIAL_DAY_FIELDS, SpecialDayDialog, type SpecialDay } from './SpecialDayDialog';

const OPENING_HOURS_QUERY = `query OpeningHours {
  opening_hours(order_by: [{ weekday: asc }, { opens_at: asc }]) { id weekday opens_at closes_at }
}`;
interface OpeningHoursData {
  opening_hours: OpeningHoursRow[];
}

const UPCOMING_QUERY = `query UpcomingSpecialDays($today: date!) {
  special_day(where: { date: { _gte: $today } }, order_by: { date: asc }) { ${SPECIAL_DAY_FIELDS} }
}`;
const PAST_QUERY = `query PastSpecialDays($today: date!) {
  special_day(where: { date: { _lt: $today } }, order_by: { date: desc }, limit: 100) { ${SPECIAL_DAY_FIELDS} }
}`;
interface SpecialDaysData {
  special_day: SpecialDay[];
}

type Period = 'upcoming' | 'past';

function rangesText(ranges: { opens_at: string; closes_at: string }[]) {
  return ranges.map((r) => formatTimeRange(r.opens_at, r.closes_at)).join(' · ');
}

export default function OpeningHoursPage() {
  return (
    <>
      <PageHeader title="Horarios" />
      <Stack spacing={4}>
        <WeeklyHours />
        <SpecialDays />
      </Stack>
    </>
  );
}

/** Horario de atención: the 7 weekdays with their ranges, or "Cerrado". */
function WeeklyHours() {
  const [editing, setEditing] = useState<number | null>(null);
  const { data, isPending, isError } = useQuery({
    queryKey: ['opening-hours'],
    queryFn: () => gqlRequest<OpeningHoursData>(OPENING_HOURS_QUERY),
  });
  const rowsOf = (weekday: number) => data?.opening_hours.filter((r) => r.weekday === weekday) ?? [];

  return (
    <section>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Horario de atención
      </Typography>
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Typography color="error">No se pudo cargar el Horario de atención.</Typography>
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {WEEKDAYS.map((weekday) => {
              const rows = rowsOf(weekday);
              return (
                <ListItem
                  key={weekday}
                  divider={weekday !== 7}
                  disablePadding
                  secondaryAction={
                    <IconButton edge="end" aria-label={`Editar ${weekdayName(weekday)}`} onClick={() => setEditing(weekday)}>
                      <EditIcon />
                    </IconButton>
                  }
                >
                  <ListItemButton onClick={() => setEditing(weekday)}>
                    <ListItemText
                      primary={weekdayName(weekday)}
                      secondary={rows.length ? rangesText(rows) : 'Cerrado'}
                      slotProps={{ secondary: { color: rows.length ? 'text.primary' : 'text.secondary' } }}
                    />
                  </ListItemButton>
                </ListItem>
              );
            })}
          </List>
        </Paper>
      )}
      {editing !== null && (
        <OpeningHoursDialog key={editing} weekday={editing} rows={rowsOf(editing)} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

/** Horarios especiales: upcoming first (ascending), past ones in their own tab (most recent first). */
function SpecialDays() {
  const [period, setPeriod] = useState<Period>('upcoming');
  const [dialog, setDialog] = useState<{ key: number; specialDay?: SpecialDay } | null>(null);
  const today = todayIso();
  const { data, isPending, isError } = useQuery({
    queryKey: ['special-days', period, today],
    queryFn: () => gqlRequest<SpecialDaysData>(period === 'upcoming' ? UPCOMING_QUERY : PAST_QUERY, { today }),
  });

  return (
    <section>
      <Stack direction="row" sx={{ alignItems: 'center', mb: 1, gap: 2, flexWrap: 'wrap' }}>
        <Typography variant="h6" component="h2" sx={{ flexGrow: 1 }}>
          Horarios especiales
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ key: Date.now() })}>
          Nuevo Horario especial
        </Button>
      </Stack>
      <Tabs value={period} onChange={(_e, value: Period) => setPeriod(value)} sx={{ mb: 1 }}>
        <Tab value="upcoming" label="Próximos" />
        <Tab value="past" label="Pasados" />
      </Tabs>
      {isPending ? (
        <Loading />
      ) : isError ? (
        <Typography color="error">No se pudieron cargar los Horarios especiales.</Typography>
      ) : data.special_day.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography color="text.secondary">
            {period === 'upcoming' ? 'No hay Horarios especiales próximos.' : 'No hay Horarios especiales pasados.'}
          </Typography>
        </Paper>
      ) : (
        <Paper variant="outlined">
          <List disablePadding>
            {data.special_day.map((day, index) => (
              <ListItem key={day.id} divider={index < data.special_day.length - 1} disablePadding>
                <ListItemButton onClick={() => setDialog({ key: Date.now(), specialDay: day })}>
                  <ListItemText
                    primary={
                      <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <span>{day.name}</span>
                        {day.is_closed && <Chip label="Cerrado" size="small" variant="outlined" />}
                      </Stack>
                    }
                    secondary={`${weekdayName(isoWeekday(day.date))} ${formatDate(day.date)}${
                      day.is_closed ? '' : ` · ${rangesText(day.ranges)}`
                    }`}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Paper>
      )}
      {dialog && <SpecialDayDialog key={dialog.key} specialDay={dialog.specialDay} onClose={() => setDialog(null)} />}
    </section>
  );
}
