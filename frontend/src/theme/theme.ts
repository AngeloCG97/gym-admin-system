'use client';

import { alpha, createTheme } from '@mui/material/styles';
import { brand } from './brand';

// Components use theme tokens (e.g. `color="primary"`, `bgcolor: 'background.paper'`), never raw hex.
// Dark theme only. The yellow is never used as a text color on a light background nor as the color of
// an Estado de pago (use success/warning/error for those).

/** Texto: Inter (cuerpo y detalles). Display: Space Grotesk (titulares). Loaded in app/layout.tsx. */
const textFontFamily = 'var(--font-text), system-ui, sans-serif';
const displayFontFamily = 'var(--font-display), var(--font-text), system-ui, sans-serif';

const border = alpha(brand.gris, 0.4);

export const theme = createTheme({
  cssVariables: true,
  palette: {
    mode: 'dark',
    primary: { main: brand.amarillo, contrastText: brand.tinta },
    secondary: { main: brand.gris, contrastText: brand.blanco },
    text: { primary: brand.blanco, secondary: alpha(brand.blanco, 0.65) },
    background: { default: brand.negro, paper: brand.superficie },
    divider: border,
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: textFontFamily,
    h1: { fontFamily: displayFontFamily, fontWeight: 700 },
    h2: { fontFamily: displayFontFamily, fontWeight: 700 },
    h3: { fontFamily: displayFontFamily, fontWeight: 700 },
    h4: { fontFamily: displayFontFamily, fontWeight: 700 },
    h5: { fontFamily: displayFontFamily, fontWeight: 700 },
    h6: { fontFamily: displayFontFamily, fontWeight: 700 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiAppBar: { defaultProps: { elevation: 0, color: 'inherit' } },
    // MUI's dark mode lightens elevated paper with a white overlay; keep surfaces flat.
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' }, outlined: { borderColor: border } } },
    MuiTextField: { defaultProps: { fullWidth: true } },
  },
});
