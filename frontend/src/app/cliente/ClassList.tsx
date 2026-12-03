import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { cancellationText, type ClassOccurrence } from '@/graphql/class-occurrences';
import { formatTimeRange } from '@/lib/hours';

/**
 * The Clases of one date for the Cliente: hour and name, instructor; a Clase cancelada is struck through with its
 * motivo ("Cancelada: Feriado"). `outside_opening_hours` is the Administrador's warning, not shown here.
 */
export function ClassList({ occurrences }: { occurrences: ClassOccurrence[] }) {
  return (
    <Paper variant="outlined">
      <List disablePadding dense>
        {occurrences.map((o, index) => {
          const cancelled = cancellationText(o);
          return (
            <ListItem key={`${o.class_schedule_id}-${o.day}`} divider={index < occurrences.length - 1}>
              <ListItemText
                primary={`${formatTimeRange(o.starts_at, o.ends_at)} · ${o.name}`}
                secondary={
                  <>
                    {o.instructor && <span>{o.instructor}</span>}
                    {cancelled && (
                      <Typography component="span" variant="body2" color="error" sx={{ display: 'block' }}>
                        {cancelled}
                      </Typography>
                    )}
                  </>
                }
                slotProps={{
                  primary: { sx: cancelled ? { textDecoration: 'line-through', color: 'text.secondary' } : undefined },
                }}
              />
            </ListItem>
          );
        })}
      </List>
    </Paper>
  );
}
