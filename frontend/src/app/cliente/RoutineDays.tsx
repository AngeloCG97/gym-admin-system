import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { formatExerciseSummary } from '@/lib/routines';
import type { CustomerRoutine } from './cliente';

/** Read-only Días de rutina and their Ejercicios ("Press de banca — 4 × 10-12 · 20 kg · Descanso 90 s"). */
export function RoutineDays({ routine }: { routine: CustomerRoutine }) {
  return (
    <Stack spacing={2}>
      {routine.notes && (
        <Typography color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>
          {routine.notes}
        </Typography>
      )}
      {routine.days.length === 0 ? (
        <Typography color="text.secondary">Esta Rutina todavía no tiene Días.</Typography>
      ) : (
        routine.days.map((day) => (
          <section key={day.id}>
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600, mb: 0.5 }}>
              {day.name}
            </Typography>
            {day.exercises.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                Sin Ejercicios.
              </Typography>
            ) : (
              <Paper variant="outlined">
                <List disablePadding dense>
                  {day.exercises.map((exercise, index) => {
                    const summary = formatExerciseSummary(exercise);
                    return (
                      <ListItem key={exercise.id} divider={index < day.exercises.length - 1}>
                        <ListItemText
                          primary={exercise.name}
                          secondary={
                            summary || exercise.notes ? (
                              <>
                                {summary && <span style={{ display: 'block' }}>{summary}</span>}
                                {exercise.notes && <span style={{ display: 'block' }}>{exercise.notes}</span>}
                              </>
                            ) : undefined
                          }
                        />
                      </ListItem>
                    );
                  })}
                </List>
              </Paper>
            )}
          </section>
        ))
      )}
    </Stack>
  );
}
