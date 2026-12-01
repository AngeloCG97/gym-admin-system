import Box from '@mui/material/Box';
import { assetPath } from '@/lib/config';

/**
 * Xtreme Center logo without background (public/logo-sin-fondo.png, copied from docs/marca/), for the
 * dark top bar, menu and login. PWA icons come from docs/marca/logo-original.png (`npm run icons`).
 */
export function Logo({ height = 40 }: { height?: number }) {
  return (
    <Box
      component="img"
      src={assetPath('/logo-sin-fondo.png')}
      alt="Xtreme Center"
      sx={{ height, width: 'auto', maxWidth: '100%', objectFit: 'contain', display: 'block' }}
    />
  );
}
