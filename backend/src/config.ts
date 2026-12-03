export interface Config {
  port: number;
  host: string;
  /** Allowed browser origins (the static frontend). */
  corsOrigins: string[];
  hasura: {
    /** e.g. http://hasura:8080/v1/graphql */
    graphqlUrl: string;
    adminSecret: string;
  };
  jwt: {
    /** HS256 key shared with Hasura (HASURA_GRAPHQL_JWT_SECRET). */
    secret: string;
    expiresInSeconds: number;
  };
  initialAdmin: {
    username: string;
    password: string;
  };
  /** Web Push keys (`npx web-push generate-vapid-keys`); `null` when not configured → push disabled. */
  vapid: VapidConfig | null;
  /** Shared secret of Hasura's cron/event triggers (header X-Cron-Secret); `null` → the endpoints answer 503. */
  cronSecret: string | null;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** `mailto:` or `https:` contact for the push services. */
  subject: string;
}

const MIN_JWT_SECRET_LENGTH = 32;

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return value;
}

/**
 * VAPID keys: all three or none. With none (or any of them empty), push is disabled: subscriptions are still
 * stored, but sending is a logged no-op. A subject that is not `mailto:`/`https:` is a configuration error.
 */
function vapid(env: NodeJS.ProcessEnv): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) {
    throw new Error('VAPID_SUBJECT must start with "mailto:" or "https://"');
  }
  return { publicKey, privateKey, subject };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const secret = required(env, 'JWT_SECRET');
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }

  return {
    port: positiveInt(env, 'PORT', 4000),
    host: env.HOST || '0.0.0.0',
    corsOrigins: required(env, 'CORS_ORIGIN')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    hasura: {
      graphqlUrl: required(env, 'HASURA_GRAPHQL_URL'),
      adminSecret: required(env, 'HASURA_ADMIN_SECRET'),
    },
    jwt: {
      secret,
      expiresInSeconds: positiveInt(env, 'JWT_EXPIRES_IN_SECONDS', 12 * 60 * 60),
    },
    initialAdmin: {
      username: required(env, 'ADMIN_USERNAME'),
      password: required(env, 'ADMIN_PASSWORD'),
    },
    vapid: vapid(env),
    cronSecret: env.CRON_SECRET?.trim() || null,
  };
}
