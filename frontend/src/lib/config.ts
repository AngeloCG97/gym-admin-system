/** Dev-only key pair of docker-compose.yml (VAPID_PUBLIC_KEY); production sets its own. */
const DEV_VAPID_PUBLIC_KEY = 'BI-aJb_60pzg6ztSqWBiy_V3WSRNgUR7WSjNawGs6OGaqHrAyLFmDTo9askwvW8kcyCplCQkS4FtXDXwk-g9zbs';

/** Public runtime configuration, inlined at build time (static export). */
export const config = {
  hasuraUrl: process.env.NEXT_PUBLIC_HASURA_GRAPHQL_URL || 'http://localhost:8080/v1/graphql',
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',
  /**
   * Web Push public key (pair of Hapi's VAPID_PRIVATE_KEY). Unset → docker-compose's dev key; set to an
   * empty string → push disabled (the "Activar notificaciones" card is hidden).
   */
  vapidPublicKey: (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? DEV_VAPID_PUBLIC_KEY).trim(),
};

/** Prefixes a file in `public/` with the basePath (needed on GitHub Pages). */
export function assetPath(path: string): string {
  return `${config.basePath}${path}`;
}
