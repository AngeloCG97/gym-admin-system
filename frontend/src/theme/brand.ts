/**
 * Xtreme Center brand palette: the only place with raw hex values.
 * Kept apart from theme.ts, which is a client module, so server code (layout metadata) and the
 * PWA build scripts (pwa/manifest.mjs) can import it.
 */
export const brand = {
  /** Main background of the app (dark theme only). */
  negro: '#111111',
  /** Primary: buttons, selected menu item, highlights. Always with black text on top (`contrastText`). */
  amarillo: '#F8F200',
  /** Secondary text, borders and inactive elements. */
  gris: '#747476',
  /** Cards and dialogs, one step above the background. */
  superficie: '#1C1C1C',
  blanco: '#FFFFFF',
  /** Text on top of the yellow. */
  tinta: '#000000',
} as const;
