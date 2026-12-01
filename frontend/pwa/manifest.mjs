// Node 24 strips the types of brand.ts, so the hex values keep living only there.
import { brand } from '../src/theme/brand.ts';

/** Web app manifest. `basePath` is "" locally and "/gym-admin-system" on GitHub Pages. */
export function buildManifest(basePath) {
  const base = `${basePath}/`;
  const icon = (file, sizes, purpose) => ({
    src: `${basePath}/icons/${file}`,
    sizes,
    type: 'image/png',
    ...(purpose ? { purpose } : {}),
  });
  return {
    id: base,
    name: 'Xtreme Center',
    short_name: 'Xtreme',
    description: 'Sistema del gimnasio Xtreme Center',
    lang: 'es',
    start_url: base,
    scope: base,
    display: 'standalone',
    theme_color: brand.negro,
    background_color: brand.negro,
    icons: [
      icon('icon-192.png', '192x192', 'any'),
      icon('icon-512.png', '512x512', 'any'),
      icon('icon-maskable-512.png', '512x512', 'maskable'),
    ],
  };
}
