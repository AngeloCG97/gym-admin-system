'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Button from '@mui/material/Button';
import FormHelperText from '@mui/material/FormHelperText';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { rangeError, rangesError, type RangeInput } from './ranges';

/**
 * Editable list of opening ranges (time inputs). Shows errors only after `touched`.
 * A `00:00` closing means midnight.
 */
export function RangesEditor({
  ranges,
  onChange,
  touched,
  emptyText,
}: {
  ranges: RangeInput[];
  onChange: (ranges: RangeInput[]) => void;
  touched: boolean;
  /** Text shown when there are no ranges (e.g. "Cerrado"). */
  emptyText?: string;
}) {
  const update = (index: number, patch: Partial<RangeInput>) =>
    onChange(ranges.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const listError = touched ? rangesError(ranges) : null;

  return (
    <Stack spacing={2}>
      {ranges.length === 0 && emptyText && <FormHelperText sx={{ m: 0 }}>{emptyText}</FormHelperText>}
      {ranges.map((range, index) => {
        const invalid = touched && rangeError(range) !== null;
        return (
          <Stack key={index} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <TextField
              label="Abre"
              type="time"
              value={range.opensAt}
              onChange={(e) => update(index, { opensAt: e.target.value })}
              error={invalid}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 300 } }}
              sx={{ flex: 1 }}
            />
            <TextField
              label="Cierra"
              type="time"
              value={range.closesAt}
              onChange={(e) => update(index, { closesAt: e.target.value })}
              error={invalid}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 300 } }}
              sx={{ flex: 1 }}
            />
            <IconButton aria-label="Quitar rango" onClick={() => onChange(ranges.filter((_, i) => i !== index))}>
              <DeleteIcon />
            </IconButton>
          </Stack>
        );
      })}
      {listError && <FormHelperText error sx={{ m: 0 }}>{listError}</FormHelperText>}
      <Button
        startIcon={<AddIcon />}
        onClick={() => onChange([...ranges, nextRange(ranges)])}
        sx={{ alignSelf: 'flex-start' }}
      >
        Agregar rango
      </Button>
    </Stack>
  );
}

/** Suggests the next range: after the last one, or the morning when there is none. */
function nextRange(ranges: RangeInput[]): RangeInput {
  const last = ranges.at(-1);
  if (!last || !last.closesAt || last.closesAt >= '22:00' || last.closesAt === '00:00') return { opensAt: '05:00', closesAt: '12:00' };
  const [h] = last.closesAt.split(':').map(Number);
  const pad = (n: number) => `${String(n).padStart(2, '0')}:00`;
  return { opensAt: pad(h! + 1), closesAt: pad(Math.min(h! + 5, 23)) };
}
