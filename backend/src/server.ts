import Hapi from '@hapi/hapi';
import type { AccountStore } from './auth/accounts.ts';
import type { Config } from './config.ts';
import type { CustomerStore } from './customers/store.ts';
import type { GymContactStore } from './gym/contact.ts';
import type { GymProfileStore } from './gym/profile.ts';
import type { NotificationJobs } from './notifications/jobs.ts';
import type { PushSubscriptionStore } from './notifications/subscriptions.ts';
import { authRoutes } from './routes/auth.ts';
import { customerRoutes } from './routes/customers.ts';
import { healthRoutes } from './routes/health.ts';
import { jobRoutes } from './routes/jobs.ts';
import { publicRoutes } from './routes/public.ts';
import { pushRoutes } from './routes/push.ts';

export interface ServerDeps {
  config: Pick<Config, 'port' | 'host' | 'corsOrigins' | 'jwt' | 'cronSecret'>;
  customers: CustomerStore;
  /** Login and password change of both roles (Administrador and Cliente). */
  accounts: AccountStore;
  /** The Gimnasio's WhatsApp for the public login page. */
  gymContact: GymContactStore;
  /** Public profile of the Gimnasio (contact, hours, Clases, Modalidades) for /perfil/. */
  gymProfile: GymProfileStore;
  /** Web Push subscriptions of the Clientes' devices. */
  pushSubscriptions: PushSubscriptionStore;
  /** Scheduled / immediate Notificaciones (Hasura cron and event triggers, T13). */
  notificationJobs: NotificationJobs;
  /** Clock of the event triggers' "send now?" rule (tests fix it). */
  now?: () => Date;
}

/**
 * Builds the Hapi server without starting it, so tests can use `server.inject()`.
 * Add new route modules here (each exports a function returning ServerRoute[]).
 */
export function createServer({
  config,
  customers,
  accounts,
  gymContact,
  gymProfile,
  pushSubscriptions,
  notificationJobs,
  now,
}: ServerDeps): Hapi.Server {
  const server = Hapi.server({
    port: config.port,
    host: config.host,
    routes: {
      cors: { origin: config.corsOrigins },
    },
  });

  server.route([
    ...healthRoutes,
    ...authRoutes({ accounts, jwt: config.jwt }),
    ...publicRoutes({ gymContact, gymProfile, now }),
    ...customerRoutes({ customers, jwt: config.jwt }),
    ...pushRoutes({ pushSubscriptions, jwt: config.jwt }),
    ...jobRoutes({ jobs: notificationJobs, cronSecret: config.cronSecret, now }),
  ]);

  return server;
}
