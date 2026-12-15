import { hasuraAccountStore } from './auth/accounts.ts';
import { hasuraAdminUserStore } from './auth/admin-users.ts';
import { ensureInitialAdmin } from './auth/initial-admin.ts';
import { loadConfig } from './config.ts';
import { hasuraCustomerStore } from './customers/store.ts';
import { hasuraGymContactStore } from './gym/contact.ts';
import { hasuraGymProfileStore } from './gym/profile.ts';
import { createHasuraAdminClient, waitForHasura } from './hasura.ts';
import { createNotificationJobs, hasuraNotificationDataSource } from './notifications/jobs.ts';
import { createHasuraNotifier } from './notifications/notify.ts';
import { hasuraPushSubscriptionStore } from './notifications/subscriptions.ts';
import { createServer } from './server.ts';

async function main(): Promise<void> {
  const config = loadConfig();
  const hasura = createHasuraAdminClient(config.hasura);
  const adminUsers = hasuraAdminUserStore(hasura);
  const customers = hasuraCustomerStore(hasura);

  await waitForHasura(config.hasura.graphqlUrl);
  await ensureInitialAdmin(adminUsers, config.initialAdmin, console.log);
  if (!config.vapid) console.warn('Push deshabilitado: faltan VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT');
  if (!config.cronSecret) console.warn('Notificaciones programadas deshabilitadas: falta CRON_SECRET');

  const server = createServer({
    config,
    customers,
    accounts: hasuraAccountStore(hasura),
    gymContact: hasuraGymContactStore(hasura),
    gymProfile: hasuraGymProfileStore(hasura),
    pushSubscriptions: hasuraPushSubscriptionStore(hasura),
    notificationJobs: createNotificationJobs({
      notifier: createHasuraNotifier(hasura, config.vapid),
      data: hasuraNotificationDataSource(hasura),
    }),
  });
  await server.start();
  console.log(`API listening on ${server.info.uri}`);

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.stop({ timeout: 5000 }).then(() => process.exit(0));
    });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
