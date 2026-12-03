# Conventions (read this before implementing a task)

Architecture is fixed by ADR-0001/0002/0003 and the task list in `docs/plan.md` (same stack and layout as
conkora-admin-system). This file says *where things go* and *how to add them*. Keep it accurate when you
change or add a pattern.

## Layout

```
render.yaml               Render Blueprint for Hapi (`xtreme-api`, production); deploy guide: docs/despliegue.md
.github/workflows/        ci.yml (check + test), deploy-pages.yml (frontend → Pages), hasura-deploy.yml (→ Hasura Cloud)
docker-compose.yml        project `xtreme`: Postgres 17 (db `xtreme`) + Hasura v2.51 (cli-migrations image) + Hapi (backend/Dockerfile)
package.json              Orchestration scripts only (no workspaces; each folder has its own lockfile)
scripts/test-integration.sh
hasura/
  migrations/default/<ms-timestamp>_<name>/{up,down}.sql
  metadata/databases/default/tables/{tables.yaml, public_<table>.yaml}
  metadata/databases/default/functions/functions.yaml
backend/src/              Hapi on Node 24, TypeScript run directly by node (type stripping, no build)
  index.ts                boot: wait for Hasura, ensure initial Administrador, start
  server.ts               createServer(deps): registers route modules (tests use server.inject)
  routes/*.ts             one module per feature, exports ServerRoute[] (health, auth, public, customers, push, jobs)
  auth/                   tokens (roles, JWT claims, requireRole), passwords (bcrypt), accounts (AccountStore: login and
                          password change of both roles), admin-user store, initial admin
  customers/              phone (normalizePhone: 8 digits), temporary-password, store (CustomerStore)
  gym/                    contact (GymContactStore: the Gimnasio's WhatsApp for the public login page)
  hasura.ts               createHasuraAdminClient (admin secret; only Hapi has it), waitForHasura
backend/test/*.test.ts    unit tests (vitest, server.inject); fakes.ts: buildTestServer(deps), memoryAccounts
frontend/src/
  app/login/page.tsx      public
  app/(app)/layout.tsx    AuthGuard roles=['administrator'] + AppShell: the Administrador's pages
  app/cliente/layout.tsx  AuthGuard roles=['customer'] + AppShell: the Cliente's pages, all under /cliente/
                          (Inicio, rutina/, horarios/, pagos/, cambiar-contrasena/; helpers in cliente.ts)
  components/account/     ChangePasswordForm, ChangePasswordPage (menu of both roles), ForcedPasswordChange
  app/(app)/<seccion>/page.tsx
  components/feedback/    FeedbackProvider (useNotify, useConfirm), Loading
  components/layout/      AppShell, AuthGuard (+ useSession), navigation.ts (menu per role), PageHeader, Logo, ComingSoon
  components/pwa/         PwaUpdater (registers sw.js, "Hay una versión nueva"), OfflineBanner
  components/payments/    RegisterPaymentDialog ("Registrar Pago"), PaymentStatusChip (Estado de pago)
  graphql/                GraphQL documents shared by several pages (payments.ts)
  lib/                    config, session (JWT + role in localStorage), auth (login), graphql (gqlRequest),
                          wake (cold start), connectivity, dates, money (formatColones, parseColones),
                          api (apiPost: protected Hapi endpoints), phone (normalizePhone, formatPhone, whatsappUrl),
                          hours (12 h a. m./p. m., weekdays)
  graphql/                GraphQL documents + types shared by several pages (opening-hours, gym-settings)
                          password (passwordErrors, changePassword), gym-contact (fetchGymWhatsapp, forgotPasswordUrl)
                          payments (Estado de pago texts/colors, Vencimiento preview)
  graphql/                GraphQL documents + types shared by several pages (opening-hours, gym-settings, class-occurrences)
  theme/                  brand.ts (the only hex values), theme.ts (MUI theme, dark only), ThemeRegistry
frontend/pwa/             manifest.mjs, sw-policy.mjs (+ test), sw.template.js
frontend/scripts/         build-pwa.mjs (postbuild: out/sw.js + manifest), generate-icons.mjs (`npm run icons`)
tests/                    integration tests against the running stack
  helpers/env.ts          URLs/secrets (defaults = docker-compose defaults)
  helpers/hasura.ts       graphql(), asAdmin() (role administrator), asCustomer(id), asRoot() (admin secret, setup/cleanup only),
                          signTestJwt({ role, userId }), rootFieldNames(), typeNames()
  helpers/db.ts           withRollback(fn) — pg client inside a rolled-back transaction
  helpers/fixtures.ts     insertAdminUser, insertCustomer … (one builder per table, added by each task)
  hasura/permissions.test.ts   role permissions, one `describe` per table
  hasura/customer-app.test.ts  the Cliente's app documents (frontend/src/graphql/customer-app.ts) with two Clientes' JWTs
  api/*.test.ts           Hapi endpoints end to end
  db/*.test.ts            SQL tables, views and functions
```

## Commands (always `source ~/.nvm/nvm.sh && nvm use 24` first; `.nvmrc` = 24)

| What | Command |
| --- | --- |
| Install deps | `npm run setup` |
| Start / stop stack | `npm run stack:up` / `npm run stack:down` |
| Wipe DB and restart | `npm run stack:reset` |
| Frontend dev server | `npm run dev` (http://localhost:3000, login `admin` / `xtreme-dev`) |
| Lint + typecheck + static build | `npm run check` |
| All tests | `npm test` (= `test:unit` + `test:integration`; the latter runs `docker compose up -d --build --wait` first and leaves the stack running) |
| One integration file | `scripts/test-integration.sh hasura/permissions.test.ts` |
| PWA icons | `npm run icons --prefix frontend` |

Both `npm run check` and `npm test` must pass before a task is done. The stack uses ports 5432/8080/4000
(conkora's stack uses the same ones: stop it with `docker compose -p conkora stop` first).

## Deployment (ADR-0002, `docs/despliegue.md`)

- Frontend → GitHub Pages under `NEXT_PUBLIC_BASE_PATH` (`/gym-admin-system`). Never hard-code URLs or
  paths: Hasura/Hapi URLs come from `config` (`src/lib/config.ts`, `NEXT_PUBLIC_*` repo variables), files in
  `public/` go through `assetPath()`, `Link`/`router` paths are written without basePath (Next adds it), and
  `window.location` must prefix `config.basePath` (see `redirectToLogin`).
- Hapi → Render (`render.yaml`, service `xtreme-api`, free plan sleeps). Calls to Hapi that a user waits on go
  through `fetchWhileWaking` (`src/lib/wake.ts`): retries network/502–504 errors for up to 90 s while the UI says
  "Despertando el servidor…". New backend env var: also add it to `render.yaml` (`sync: false` if secret) and
  to the guide's table.
- Hasura Cloud gets migrations + metadata only from `hasura-deploy.yml` on push to `main` (`hasura/**`);
  the database URL is the env var `PG_DATABASE_URL` (`databases.yaml`). Production CORS origin is
  `https://angelocg97.github.io` (no path) in both `CORS_ORIGIN` (Hapi) and `HASURA_GRAPHQL_CORS_DOMAIN`.

## Naming

- DB/GraphQL/code identifiers in English, singular snake_case tables (`plan.md` → "Modelo"): `admin_user`,
  `customer`, `plan` (= Modalidad), `payment` (= Pago), `opening_hours`, `special_day`, `gym_settings`,
  `gym_class`, `class_schedule`, `class_cancellation`, `routine` (Rutina; Plantilla de rutina when
  `customer_id` is null), `routine_day`, `routine_exercise`, `customer_visible_routine` (view), `push_subscription`, `notification`. Code names don't follow the UI terms; the UI does.
- UI text and routes in Spanish using `CONTEXT.md` terms (Cliente, Modalidad, Pago, Vencimiento, Estado de pago,
  Rutina, Clase, Horario de atención, Horario especial…), respecting its `_Evitar_` lists. Routes of the
  Administrador: `/clientes/`, `/pagos/`, `/modalidades/`, `/rutinas/`, `/clases/`, `/horarios/`,
  `/ingresos/`, `/gimnasio/`. The person who manages everything is "Administrador" in the UI, never "admin".

## Roles and authentication

- Hapi issues one JWT per login (`POST /auth/login { username, password }` →
  `{ token, expiresAt, role, mustChangePassword }`) with exactly one Hasura role (`backend/src/auth/tokens.ts` → `ROLES`).
  `username` is the Administrador's username or, if no Administrador has it, a Cliente's phone in any format
  `normalizePhone` accepts. Same message ("Usuario o contraseña incorrectos") and one bcrypt comparison in every case.
  - `administrator`: the Administrador (`admin_user.id` as `X-Hasura-User-Id`). Full CRUD on everything it needs.
  - `customer`: a Cliente (`customer.id` as `X-Hasura-User-Id`). Only their own rows, plus the
    public schedule (horarios, Clases).
- **Never use the role `admin`.** It is Hasura's built-in superuser role: a JWT with it skips every permission
  (it would read `admin_user` and the password hashes). `backend/test/auth.test.ts` and
  `tests/hasura/permissions.test.ts` guard this.
- Each role has its own layout, menu (`NAV_ITEMS_BY_ROLE`) and start page (`HOME_BY_ROLE` in `lib/session.ts`):
  the Administrador's pages are in `src/app/(app)/` (`/`, `/clientes/`…), the Cliente's in `src/app/cliente/`
  (`/cliente/`, `/cliente/cambiar-contrasena/`; T11 adds its sections there and to `CUSTOMER_NAV_ITEMS`).
  `AuthGuard` sends a session of another role to its own start page, so neither role renders the other's routes.
- `POST /auth/change-password { currentPassword, newPassword }` (both roles; new ≥ 6 characters, nothing else) →
  `{ mustChangePassword: false }`; a wrong current password is 400 (not 401, which would log the user out). For a
  Cliente it also sets `must_change_password = false`. While the session has `mustChangePassword`, `AuthGuard`
  renders only `ForcedPasswordChange` (no menu) and updates the stored session when it succeeds.
- Public (no JWT) `GET /public/gym-contact` → `{ whatsapp }` (`gym_settings.whatsapp_phone`, or `null` when not set): the login's "¿Olvidaste tu contraseña?" WhatsApp link, hidden when `null`.
- Protected Hapi endpoints are `auth: false` in Hapi and call
  `await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, [ADMIN_ROLE])` first
  (401 without/invalid token, 403 for another role). Never trust ids from the payload over the token's `id`.
  Validate the payload/params with Joi *inside* the handler, after `requireRole` (Hapi's `validate` option runs
  before the handler, so a request without a token would get 400 instead of 401): see `routes/customers.ts`.
- `admin_user` and `customer.password_hash` are never exposed to any role: no permission on
  `admin_user`; when `customer` gets permissions, list columns explicitly and leave out `password_hash`.

## Adding a table (migration + metadata + permissions)

1. Create `hasura/migrations/default/<Date.now()>_<snake_name>/up.sql` and `down.sql` (timestamp must be
   greater than the previous one). Never edit a migration that is already on `main`; add a new one.
   Schema rules: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` for entities;
   money **`numeric(12,2)` in colones (₡)**, one currency only, with CHECKs (`>= 0`, `> 0`);
   dates of the business (`paid_on`, `due_on`, `date`) are `date`, not `timestamptz`;
   `created_at timestamptz NOT NULL DEFAULT now()`; FKs `ON DELETE RESTRICT` when the child is history that
   must block deletion (Cliente → Pagos: "se borra solo sin Pagos") or `CASCADE` for owned children
   (Rutina → Días → Ejercicios). Fixed value lists are Hasura enum tables: `value text PRIMARY KEY, comment text`
   (`comment` = Spanish label), seeded in the migration, `is_enum: true` in metadata.
2. Add `hasura/metadata/databases/default/tables/public_<table>.yaml` and include it in `tables.yaml`
   (keep alphabetical). Entity with full CRUD for `administrator`:

   ```yaml
   table: { name: plan, schema: public }
   select_permissions:
     - role: administrator
       permission: { columns: [id, name, days, price, created_at], filter: {}, allow_aggregations: true }
     - role: customer
       permission: { columns: [id, name, days, price], filter: {} }
   insert_permissions:
     - role: administrator
       permission: { check: {}, columns: [name, days, price] }
   update_permissions:
     - role: administrator
       permission: { filter: {}, check: {}, columns: [name, days, price] }
   delete_permissions:
     - role: administrator
       permission: { filter: {} }
   ```
   Rows of a Cliente for `customer`: `filter: { customer_id: { _eq: X-Hasura-User-Id } }` (on `customer` itself:
   `{ id: { _eq: X-Hasura-User-Id } }`), select only, explicit columns. Views and enum tables get **only**
   `select_permissions`. `admin_user` gets none — never add any.
3. Apply: `docker compose restart hasura` (the image applies pending migrations + metadata on start).
   If you changed an already-applied migration locally, use `npm run stack:reset`.
4. Test in `tests/hasura/permissions.test.ts` (one `describe` per table): `asAdmin` can
   insert/select/update/delete (clean up with `asRoot` in `afterAll`); for views/enum tables the
   `insert_*`/`update_*` root fields are absent (`rootFieldNames(token, 'mutationType')`); for `customer`,
   `asCustomer(id)` sees only its rows and no forbidden columns.

Hasura returns numerics as JSON numbers (`HASURA_GRAPHQL_STRINGIFY_NUMERIC_TYPES` is off).
Hasura answers auth/permission errors with HTTP 200 + `errors[].extensions.code`
(CHECK constraint failures come back as `permission-error` with message "Check constraint violation...", not `constraint-violation`;
`invalid-headers` = no JWT, `invalid-jwt` = expired/bad signature, `validation-failed` = field not in role schema,
`constraint-violation` = FK/unique/check failed).

## Dates and money

- Every date and time is Costa Rica's (`America/Costa_Rica`, UTC-6, no DST). "Today" in SQL is always
  `(now() AT TIME ZONE 'America/Costa_Rica')::date` — never `current_date` or `now()::date` (the server runs
  in UTC, so after 18:00 in Costa Rica they already say tomorrow). Views/functions that depend on today
  (Estado de pago, Próximos Vencimientos, Clases de hoy) compute it like that; functions that take a date
  (e.g. `register_payment(..., paid_on)`) receive it from the caller.
- Frontend: `src/lib/dates.ts` (`formatDate`, `formatDateRange`, `todayIso`), never `new Date(iso)` for a
  `date` column. `todayIso()` is the browser's local date (the Administrador is in Costa Rica).
- Money: `numeric(12,2)` in colones, no multi-currency, no conversions. Round in SQL (`round(x, 2)`) and use
  `COALESCE(sum(...), 0)` so empty aggregates are `0`, never null. Display only with
  `formatColones(amount)` from `src/lib/money.ts` (+ `money.test.ts`); never format inline. Costa Rica's format:
  `₡`, thousands separated by a non-breaking space (U+00A0), decimal comma, no decimals when they are ,00
  (`₡20 000`, `₡1 500,50`, `-₡2 500`). Tests comparing formatted text must use ` `, not a plain space.
  Amount inputs (Precio, monto del Pago): `parseColones(text)` from the same file accepts `20000`, `20 000`,
  `20.000`, `₡1 500,50`, `1500.5` and returns `null` for anything else (negative, >2 decimals).

## Adding a multi-step write (Hasura-tracked mutation function)

When one user action must change several rows atomically (e.g. "Registrar Pago" computing the Vencimiento chain,
"asignar Rutina" copying a Plantilla), write a Postgres function instead of a Hapi endpoint: Hasura runs each
mutation in one transaction, so the function is all-or-nothing and needs no backend deploy.

1. `CREATE FUNCTION ... RETURNS SETOF public.<tracked table> LANGUAGE plpgsql VOLATILE` in a new migration (`down.sql`:
   `DROP FUNCTION` with its argument types). Qualify parameters that share a column name (`register_payment.amount`).
2. Track it in `hasura/metadata/databases/default/functions/functions.yaml` with `configuration: { exposed_as: mutation }`
   and `permissions: [{ role: administrator }]`:

   ```yaml
   - function: { name: register_payment, schema: public }
     configuration: { exposed_as: mutation }
     permissions:
       - role: administrator
   ```
   GraphQL: `register_payment(args: { customer_id, plan_id, paid_on, amount }) { id }`.
3. User-facing errors: `RAISE EXCEPTION '<Spanish message>' USING ERRCODE = 'invalid_parameter_value'` (22023). Hasura
   returns it as `extensions.code = 'data-exception'` **with the message**; plain `RAISE EXCEPTION` (P0001) comes back as
   `unexpected` / "database query error" and the message is lost for non-admin-secret roles.
4. Concurrency: lock what you read (`SELECT ... FOR UPDATE`, e.g. the `customer` row before reading its last Pago) and,
   when the function may *create* a row others could also create, take
   `pg_advisory_xact_lock(hashtextextended('<function>:<key>', 0))` before looking for it (READ COMMITTED: the next
   statement sees what the lock holder committed). Functions that touch the same chain must share the key.
5. Relationships selected on the returned rows are read in the same statement snapshot, so they do **not** see rows the
   function inserted: return the id and refetch (invalidate the query keys).
6. Tests: `tests/db/<name>.test.ts` (logic, `withRollback`; concurrency with two `pg.Client`s on committed rows cleaned up in
   `afterAll`) and a case in `tests/hasura/permissions.test.ts` (administrator can call it, error code/message, no JWT rejected,
   `customer` cannot see it).
7. Naming: Hasura reserves `insert_/update_/delete_<table>` as root fields even when no role can use them, so a function
   named `delete_payment` makes the metadata inconsistent. Use another verb (`remove_payment`).

### Pagos (T05)

- `payment` has **no** insert/update/delete permission for any role. Write only through `register_payment(customer_id,
  plan_id, paid_on?, amount?)` (NULL `paid_on` = today in Costa Rica, NULL `amount` = the Modalidad's price; copies
  `days`) and `remove_payment(payment_id)`. Both take `lock_payment_chain(customer_id)` (advisory lock per Cliente) and
  call `recalculate_payment_chain(customer_id)`, which recomputes `starts_on`/`due_on` of **all** the Cliente's Pagos
  in order `(paid_on, created_at, id)`. So a Pago with an earlier Fecha de pago is inserted in its place in the chain and
  the later ones move. Any new function that writes `payment` must do the same.
- Estado de pago: view `customer_payment_status` (`customer_id`, `due_on`, `days_left`, `status`) = `payment_status_on(customer_id,
  today)` with today in Costa Rica; tests call `payment_status_on` with fixed dates. Relationship `customer.payment_status`;
  filter Clientes with `{ payment_status: { status: { _eq: "overdue" } } }`.
- Frontend: `src/lib/payments.ts` (pure: `previewRegistration`/`computeChain` replicate the rule for the preview,
  `paymentStatusText`/`paymentStatusColor`, `PAYMENT_STATUSES` with the `/clientes/?estado=<slug>` slugs),
  `src/graphql/payments.ts` (documents + `PAYMENT_QUERY_KEYS` to invalidate after a Pago changes), and the reusable
  `components/payments/RegisterPaymentDialog` (with or without a fixed `customer`) and `PaymentStatusChip`.

### Ingreso del mes (T07)

- Views (select only, `administrator` only; `customer` has no permission): `monthly_income` (`month` = first day of
  the month of `paid_on`, `payment_count`, `total`) and `monthly_income_by_plan` (`month`, `plan_id`, `plan_name`,
  `payment_count`, `total`; relationship `plan`). They sum `payment.amount` (what was charged), grouped by the month of
  the Fecha de pago. A month without Pagos has **no row**: read it as ₡0 / 0 Pagos (`incomeOf` in
  `app/(app)/ingresos/income.ts`). Filter with `where: { month: { _eq: "2026-11-01" } }`.
- Frontend: `src/graphql/income.ts` (`MONTH_INCOME_QUERY`, `incomeQueryKey(month)` = `['payments', 'income', month]`,
  refreshed by `PAYMENT_QUERY_KEYS`), pure month logic in `app/(app)/ingresos/income.ts` (`currentMonth()` = Costa
  Rica's, `addMonths`, `monthRange`, `monthLabel` → `Noviembre de 2026`, `compareIncome`, `formatPercent`). Page
  `/ingresos/?mes=2026-11` (no `?mes` = current month; future months fall back to the current one).
### Panel del Administrador (T06)

- Inicio (`src/app/(app)/page.tsx`) with its document and pure helpers in `src/app/(app)/dashboard.ts` (+ test). Próximos
  Vencimientos / Vencidos recientes filter `customer_payment_status` by **`days_left`** (`0..6` / `-30..-1`, computed in SQL
  with today in Costa Rica), never by comparing `due_on` with the browser's date. Counts per Estado = aliased
  `customer_payment_status_aggregate(where: { status })`. Query key `['customers', 'dashboard']` (refreshed by
  `PAYMENT_QUERY_KEYS`); Hoy en el Gimnasio reuses the keys `['opening-hours-between', today, today]` and
  `['class-occurrences', today, today]` so /horarios/ and /clases/ invalidate it. Integration test: `tests/hasura/dashboard.test.ts`.

## Adding a SQL view

1. `CREATE VIEW` in a new migration (`down.sql`: `DROP VIEW`). Expose the columns frontends filter on (e.g.
   `customer_id`, `status`, `due_on`) so the same `where` works on the table and on the view's `_aggregate`.
2. Track it with a `public_<view>.yaml` (**only** `select_permissions`, `allow_aggregations: true` for `administrator`)
   and add relationships from the tables (`manual_configuration` with `remote_table` + `column_mapping`), e.g.
   `customer.payment_status` → `customer_payment_status`. Add a case to `tests/hasura/permissions.test.ts`: it can be
   read, and no `insert_/update_/delete_<view>` mutation exists.
3. Test the logic in `tests/db/<view>.test.ts` straight against Postgres (the **SQL test harness**):
   `withRollback` gives a pg client inside a transaction that is always rolled back, so tests insert
   fixtures freely, never leave data behind and can run in any order. NUMERIC comes back as JS `number`.
   Build fixtures with `tests/helpers/fixtures.ts` (add a builder per table: `insertCustomer`, `insertPlan`,
   `insertPayment`, …). Logic that depends on "today" must be testable with fixed dates: either take the date as a
   parameter (function) or insert data relative to `(now() AT TIME ZONE 'America/Costa_Rica')::date` in the test.

   ```ts
   import { withRollback } from '../helpers/db.ts';
   import { insertAdminUser } from '../helpers/fixtures.ts';
   it('rechaza usuarios repetidos', () => withRollback(async (db) => {
     await insertAdminUser(db, { username: 'dup' });
     await expect(insertAdminUser(db, { username: 'dup' })).rejects.toThrow(/admin_user_username_key/);
   }));
   ```
   Inside one `withRollback`, a failing statement aborts the transaction: put each expected error in its own test.
4. Run: `scripts/test-integration.sh db/<view>.test.ts` locally (starts the stack, applies migrations);
   CI runs the whole suite with `npm test`. After adding a migration to a running stack, `docker compose restart hasura`.

## Schedule: Horario de atención, Horario especial, Gimnasio (T08)

- Tables: `opening_hours` (`weekday` ISO 1 = lunes … 7 = domingo, `opens_at`/`closes_at` `time`, several rows per
  day, none = closed), `special_day` (`date` unique, `name`, `is_closed`) + `special_day_range` (owned, cascade),
  `gym_settings` (single row `id = true` seeded by its migration; `whatsapp_phone` 8 digits or null, `address`).
  `closes_at` may be `24:00` (midnight); ranges never cross midnight. Overlaps on the same day are rejected by a
  trigger with a Spanish `data-exception`; touching ranges (12:00–14:00 after 5:00–12:00) are fine.
- "Closed ⇔ no ranges" on `special_day` is a **deferred constraint trigger** (checked at COMMIT), so write it in
  one GraphQL request: nested insert `ranges: { data: [...] }`, or `update_special_day_by_pk` +
  `delete_special_day_range` + `insert_special_day_range` in one mutation. A failure there comes back as
  `postgres-error` (message not exposed), so validate in the UI first. SQL tests fire it with
  `SET CONSTRAINTS ALL IMMEDIATE` (then `DEFERRED` again).
- **Horario de una fecha**: never recompute it in the frontend; use `opening_hours_on(day date)` or
  `opening_hours_between(from_day date, to_day date)` (≤ 367 dates). Both `administrator` and `customer`.
  One row per range of an open date; exactly one row with null times and `is_closed = true` for a closed date;
  `special_day_id`/`special_day_name` on every row of a date with a Horario especial (the motive to show). In SQL
  (e.g. `class_occurrences`): open at a time ⇔ `EXISTS (SELECT 1 FROM opening_hours_on(d) WHERE opens_at <= t1 AND
  closes_at >= t2)`. Frontend: `src/graphql/opening-hours.ts` (`OPENING_HOURS_ON`, `OPENING_HOURS_BETWEEN`,
  `groupSlotsByDay`). Show times with `formatTime`/`formatTimeRange` (`src/lib/hours.ts`), never inline.
- A tracked function that returns a custom row shape uses an always-empty view as its type
  (`opening_hours_slot`: `SELECT NULL::date AS day, … WHERE false`), with select permissions for the roles that call it.
- Gimnasio: `GYM_SETTINGS_QUERY` (`src/graphql/gym-settings.ts`); WhatsApp links with `whatsappUrl(phone, text?)`
  (`src/lib/phone.ts`); hide the link when `whatsapp_phone` is null.

## Clases (T09)

- Tables: `gym_class` (`name`, `instructor`/`description` optional) → `class_schedule` (Horario de clase: `weekday`
  ISO, `starts_at < ends_at`, `ends_at` may be `24:00`; cascade) → `class_cancellation` (manual Clase cancelada:
  `date` + optional `reason`, unique per (schedule, date), the date must fall on the schedule's weekday — trigger,
  `data-exception` "La fecha no cae en lunes …"; cascade). Changing a schedule's `weekday` deletes its cancellations.
  `customer` reads `gym_class`/`class_schedule` (relationships `schedules`, `gym_class`) but **not** `class_cancellation`.
- **Clases por fecha**: never recompute them in the frontend; use `class_occurrences(from_day date, to_day date)`
  (≤ 93 dates; `administrator` and `customer`), one row per date and Horario de clase ordered by day and time:
  `day, weekday, class_id, class_schedule_id, name, instructor, starts_at, ends_at, status ('scheduled' | 'cancelled'),
  cancellation ('automatic' | 'manual' | null), reason, outside_opening_hours`.
  Automatic = that date has a Horario especial and the Gimnasio is closed or no single range contains the whole Clase
  (`reason` = its name); manual = a `class_cancellation` row (`reason` may be null). When both apply the automatic one is
  returned (the manual row stays and applies again if the Horario especial goes away). Without a Horario especial a
  Clase outside the weekly Horario de atención stays `scheduled` with `outside_opening_hours = true`: a configuration
  error the Administrador's screens warn about and the Cliente's ignore.
- Frontend: `src/graphql/class-occurrences.ts` (`CLASS_OCCURRENCES` with `$from`/`$to`, `ClassOccurrence`,
  `groupOccurrencesByDay`, `cancellationText` → `Cancelada: <motivo>`), query key `['class-occurrences', from, to]`.
  Anything that changes Clases, cancellations, Horarios especiales or the Horario de atención invalidates the
  `['class-occurrences']` prefix. Date windows with `addDays(iso, n)` (`src/lib/dates.ts`).
- "Cancelar esta fecha" = `insert_class_cancellation_one`; "Deshacer cancelación" =
  `delete_class_cancellation(where: { class_schedule_id, date })` (only for `cancellation = 'manual'`).
  Inserting a `class_cancellation` / `special_day` fires T13's event triggers (see "Notificaciones programadas").

## App del Cliente (T11)

- Pages under `src/app/cliente/` (menu `CUSTOMER_NAV_ITEMS`): Inicio `/cliente/` (Estado de pago card, Modalidad habitual,
  Hoy en el Gimnasio, link to Mi Rutina), `/cliente/rutina/` (active Rutina + "Rutinas anteriores" collapsed),
  `/cliente/horarios/` (next 7 days of Horario, Clases of those days, Horarios especiales of the next 30 days),
  `/cliente/pagos/` (Mis Pagos). UI text addresses the Cliente with "tú" ("Aún no tienes pagos registrados").
- GraphQL: `src/graphql/customer-app.ts` (`CUSTOMER_HOME_QUERY`, `CUSTOMER_ROUTINES_QUERY`, `CUSTOMER_SCHEDULE_QUERY`,
  `CUSTOMER_PAYMENTS_QUERY`). They take **no Cliente id**: the `customer` permissions limit every row to
  X-Hasura-User-Id. The file has **no imports** because `tests/hasura/customer-app.test.ts` imports it and runs the exact
  documents with two Clientes' JWTs; a new Cliente query goes there and gets a case in that test.
- Pure helpers (`src/app/cliente/cliente.ts` + test): `paymentStatusCard` ("Faltan N días" / "Vence el jueves 9 de abril",
  "Vence mañana", "Vence hoy", "Vencido hace N días" / "Venció el …", "Aún no tienes pagos registrados"),
  `splitRoutines`, `scheduleWindow`, `splitScheduleDays`, `dayHeading` ("Hoy", "Mañana", "Jueves 9 de abril"),
  `dayHoursText`, `paymentCoverageText` ("Cubre hasta el <Vencimiento − 1>"). Long dates: `formatLongDate(iso, today)`
  and `capitalize` in `src/lib/dates.ts` (Costa Rica's "setiembre"; the year only when it is not the current one).
- Query keys: `['customer-home', today]`, `['customer-routines']`, `['customer-schedule', from]`, `['customer-payments']`.
- T12 puts "Activar notificaciones" on the Inicio where `{/* T12: ActivarNotificaciones */}` is.

## Backend (Hapi)

- New endpoint: `backend/src/routes/<feature>.ts` exporting `xxxRoutes(deps): ServerRoute[]`, registered in
  `server.ts`; validate payloads with Joi; errors with `@hapi/boom`; user-facing messages in Spanish; protected
  endpoints start with `requireRole` (see "Roles and authentication").
- Persistence goes through a small store interface (like `AdminUserStore` in `auth/admin-users.ts`) implemented with
  the Hasura admin client, so unit tests swap it for an in-memory fake.
- Node runs `.ts` directly: relative imports must end in `.ts`, `import type` for types, no enums /
  namespaces / constructor parameter properties (`erasableSyntaxOnly`).
- Hapi talks to Hasura with the admin secret via `createHasuraAdminClient` (`src/hasura.ts`); the browser never does.
- Passwords: bcrypt via `auth/passwords.ts`; compare against `DUMMY_PASSWORD_HASH` when the user does not exist
  (same timing), and answer the same generic message for unknown user and wrong password.
- Clientes and passwords: a Cliente is only created through Hapi (`POST /customers` → 201 `{ id, temporaryPassword }`;
  `administrator` has no insert permission on `customer`), and `password_hash`/`must_change_password` only change
  through Hapi (`POST /customers/{id}/reset-access` → `{ temporaryPassword }`; `POST /auth/change-password`). The Contraseña
  temporal (`customers/temporary-password.ts`: 6 chars from `23456789abcdefghjkmnpqrstuvwxyz`) is returned once and
  only its hash is stored. Phones are normalized with `customers/phone.ts` (`normalizePhone` → 8 digits or `null`,
  accepts dashes/spaces/`+506`); the frontend has the same rules in `src/lib/phone.ts`. A taken phone is 409
  "Ya existe un Cliente con el teléfono 8888-8888" (`on_conflict` with no update columns returns `null`).
- New env var: add to `src/config.ts`, `docker-compose.yml` (with a `xtreme-dev-…` dev default), `.env.example`,
  `render.yaml`, the table in `docs/despliegue.md`, and `tests/helpers/env.ts` if tests need it.
- Unit test with `buildTestServer({ ...fakes }).inject(...)` (`backend/test/fakes.ts`: harmless defaults for every
  dependency, so a new dependency of `createServer` only needs a default there) in `backend/test/`.

## Frontend

- Static export only: no server components that fetch, no route handlers, no Server Actions, no dynamic
  `[id]` routes. Pages that use hooks start with `'use client'`.
- New section page: `src/app/(app)/<seccion>/page.tsx`; replace its `<ComingSoon>`; keep `ADMIN_NAV_ITEMS`
  in `components/layout/navigation.ts` in sync. Start pages with `<PageHeader title=... actions=... />`.
- The session (`useSession()` inside `AuthGuard`) has `role`; menus come from `NAV_ITEMS_BY_ROLE[role]`.
- Detail pages use a query param, e.g. `src/app/(app)/clientes/detalle/page.tsx` at `/clientes/detalle/?id=<uuid>`.
  `useSearchParams()` must be inside a component wrapped in `<Suspense fallback={<Loading />}>`
  (the build fails otherwise). Link with `<Link href={`/clientes/detalle/?id=${id}`}>` (paths without
  basePath; always keep the trailing slash before `?`).
- Data: TanStack Query + `gqlRequest` (adds the JWT; on `invalid-jwt`/`invalid-headers` it clears the
  session and redirects to `/login/`):

  ```tsx
  const { data, isPending } = useQuery({ queryKey: ['plans'], queryFn: () => gqlRequest<PlansData>(PLANS_QUERY) });
  const qc = useQueryClient(); const notify = useNotify(); const confirm = useConfirm();
  const remove = useMutation({
    mutationFn: (id: string) => gqlRequest(DELETE_PLAN, { id }),
    onSuccess: () => { notify.success('Modalidad eliminada'); qc.invalidateQueries({ queryKey: ['plans'] }); },
    onError: (e) => notify.error(e instanceof GraphQLRequestError && e.code === 'constraint-violation'
      ? 'No se puede eliminar: la Modalidad tiene Pagos' : 'No se pudo eliminar'),
  });
  // if (await confirm({ title: '¿Eliminar la Modalidad?', confirmText: 'Eliminar', danger: true })) remove.mutate(id);
  ```
  Put GraphQL documents as `const` strings next to the page (or `src/graphql/<entity>.ts` when shared)
  with hand-written TypeScript result types. Show `<Loading />` while `isPending`.
- Protected Hapi endpoints from the browser: `apiPost<T>(path, body, { onWaking })` (`src/lib/api.ts`) sends the JWT,
  retries while Render wakes up (show "Despertando el servidor…" from `onWaking`), redirects to `/login/` on 401 and
  throws `ApiError` with Hapi's Spanish message for other 4xx (show it with `notify.error(e.message)`).
- Phones: `src/lib/phone.ts` — `normalizePhone` before saving, `formatPhone` (`8888-8888`) to show,
  `whatsappUrl(phone, text?)` for `wa.me/506…` links. The Contraseña temporal is shown with
  `clientes/TemporaryPasswordDialog.tsx` (Copiar + Enviar por WhatsApp).
- Forms: a `Dialog` component per entity next to its page (`<Entity>Dialog.tsx`): local `useState` fields,
  `touched` flag for validation messages, `useMutation` + `qc.invalidateQueries`, `key` on the dialog to reset state,
  `fullScreen` on `xs`. A shared create/edit dialog is used from the list (create) and the detail page (edit).
- Filtered lists: filters in `useState`, turned into a Hasura `where` by a pure, unit-tested helper next to the page
  (e.g. `clientes/customers.ts` → `customerWhere`); query key `['customers', where]` with
  `placeholderData: (prev) => prev` so the list doesn't flash while typing; mutations invalidate the prefix.
  Text search = `_or` of `_ilike` with `%`/`_` escaped. Enum columns are GraphQL enums: pass the value as a string variable.
- Rutinas: one editor for Plantillas and Rutinas, `rutinas/RoutineEditor.tsx` (`routineId`, `readOnly`; query key
  `['routine', id]`); GraphQL documents and helpers (`moveUpdates` for the up/down arrows via `update_<table>_many`,
  `formatExerciseSummary`, `formatTimestampDate`, which live in `src/lib/routines.ts` and are re-exported) in `rutinas/routines.ts`. A Cliente's Rutinas are created only by `assign_routine`; a
  Cliente (`customer`) reads `routine`/`routine_day`/`routine_exercise` filtered by `customer_visible_routine`
  (active + 2 previous, `rank` 1..3: order with `order_by: { customer_visible: { rank: asc } }`).
- MUI 9 `Stack` has no system props: put `justifyContent`/`alignItems` inside `sx`.
- PWA: hand-written service worker, no plugin. `frontend/pwa/` holds the manifest builder (`manifest.mjs`, colors
  from `brand.ts`), the tested caching policy (`sw-policy.mjs`, `routeRequest` → `'cache' | 'network-only'`) and
  `sw.template.js`; the `postbuild` script `scripts/build-pwa.mjs` writes `out/manifest.webmanifest` and `out/sw.js`
  (policy inlined, precache list and cache name `xtreme-<hash of out/>`, all prefixed with `NEXT_PUBLIC_BASE_PATH`).
  Only same-origin GETs under the basePath without `Authorization` are cached; Hasura/Hapi are never cached.
  `components/pwa/PwaUpdater` registers the worker (production only) and shows "Hay una versión nueva" →
  `SKIP_WAITING` + reload; `OfflineBanner` + `lib/connectivity.ts` show "Sin conexión…" (login refuses to start the
  "Despertando el servidor…" retries while `navigator.onLine` is false). T12 adds `push` and `notificationclick`
  handlers to `sw.template.js`. Changing the policy: edit `pwa/sw-policy.mjs` + its test.
  Icons: `npm run icons` (in `frontend/`) crops `docs/marca/logo-original.png` (logo on yellow) around the logo
  (sharp `trim`) into `public/icons/*.png` (any, maskable with the logo inside the 80% safe zone, apple-touch, favicons);
  rerun it and commit the PNGs when the source changes. The top bar/menu/login logo is `public/logo-sin-fondo.png`
  (copy of `docs/marca/logo-sin-fondo.png`, `components/layout/Logo.tsx`).
- Theme: **dark only** (`palette.mode: 'dark'`). Background `#111111`, primary yellow `#F8F200` with black
  `contrastText`, gray `#747476` as secondary; the hex values live only in `src/theme/brand.ts`, components use
  palette tokens (`color="primary"`, `bgcolor: 'background.paper'`, `color: 'text.secondary'`). The yellow is never a
  text color on a light background nor the color of an Estado de pago (use `success` / `warning` / `error` /
  `text.secondary` for Al día / Por vencer / Vencido / Sin pagos). Mobile first: test at 390px wide; prefer
  cards/stacked layouts on `xs` over wide tables.
- Unit tests for pure logic go in `src/**/*.test.ts` (vitest, node env, no DOM). No E2E tests.

## Notificaciones and Web Push (T12, ADR-0003)

- Tables: `push_subscription` (one per device: `endpoint` unique, `p256dh`, `auth`, `user_agent`, `last_success_at`;
  **no Hasura permissions for any role**, only Hapi) and `notification` (`customer_id`, `kind` → enum
  `notification_kind`: `due_soon`, `due_today`, `special_day`, `class_cancelled`; `reference_date`, `reference_id` (nullable),
  `title`, `body`, `url` = route inside the app without basePath, `sent_count`). Unique constraint
  `notification_once_key` = (`customer_id`, `kind`, `reference_date`, `reference_id`) `NULLS NOT DISTINCT`: it is both the
  history and the send-once guard. `customer` selects only its own rows (not `customer_id`/`sent_count`); the
  Administrador has no access. Both cascade with the Cliente.
- Hapi: `POST /push/subscribe` (body = `subscription.toJSON()`) / `POST /push/unsubscribe { endpoint }`, role `customer`
  (`routes/push.ts`). Sending lives in `backend/src/notifications/`: `createHasuraNotifier(hasura, config.vapid)` →
  `notifyCustomer(customerId, { kind, referenceDate, referenceId?, title, body, url })` → `{ status: 'sent', delivered, failed,
  removed } | { status: 'already_sent' }` (inserts the `notification` first; a repeat never pushes again), and
  `notifyAllCustomers(input)` → `{ sent, alreadySent, errors }` (Horario especial, Clase cancelada). It pushes to every
  device with `web-push` (`sender.ts`, TTL 12 h), deletes subscriptions answering 404/410 and logs other failures.
  Without the three `VAPID_*` env vars `config.vapid` is `null`: Notificaciones go only to the history (logged no-op).
  Unit tests: `createNotifier({ notifications, subscriptions, sender })` with `memoryNotifications`,
  `memoryPushSubscriptions`, `fakePushSender` from `backend/test/fakes.ts` (never a real push service).
- Service worker: `pwa/sw-push.mjs` (pure, tested, inlined like the policy) builds the notification from Hapi's JSON
  `{ title, body, url, tag }` and the click target (`basePath + url`, focusing an open window of the app first).
- Frontend: `config.vapidPublicKey` (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`; unset → docker-compose's dev key, empty → push
  hidden); pure helpers in `src/lib/push.ts` (`urlBase64ToUint8Array`, `isIos`, `pushSupport`, `pushCardState`);
  `<EnableNotifications />` (`src/components/notifications/`) is the "Activar notificaciones" card (iPhone without the app
  installed → "Agrega la app a tu pantalla de inicio…"; permission denied → how to allow it). Page
  `/cliente/notificaciones/` = card + history; T11 can also render `<EnableNotifications />` on the Cliente's Inicio.

## Notificaciones programadas (T13, ADR-0003)

- Hasura calls Hapi with header `X-Cron-Secret` = `CRON_SECRET` (constant-time check; 401 wrong/missing, 503 when
  Hapi has no `CRON_SECRET`). Hasura env: `HAPI_URL` (compose: `http://api:4000`) and `CRON_SECRET`.
  - Cron triggers (`hasura/metadata/cron_triggers.yaml`): `notifications_morning` `0 14 * * *` and
    `notifications_evening` `0 0 * * *` (8:00 / 18:00 Costa Rica) → `POST /jobs/notifications`, payload `{ slot }`;
    3 retries × 60 s, timeout 60 s (Render's cold start), tolerance 1 h.
  - Event triggers `special_day_notification` (INSERT, and UPDATE of `date`/`is_closed`) and
    `class_cancellation_notification` (INSERT) → `POST /events/notifications`, same retries.
- `POST /jobs/notifications` (`routes/jobs.ts`): slot from body `slot`, Hasura's `payload.slot` or `?slot=`; `today`
  = body `today` (tests) or the Costa Rica date of Hasura's `scheduled_time` or of now. Morning: each Cliente with
  `days_left` 2 → `due_soon`, 0 → `due_today` (`referenceDate` = Vencimiento, url `/cliente/`), read with
  `customer_payment_status_on(p_today)` (SETOF `customer_payment_status`, no role permissions). Evening: tomorrow's
  Horario especial → `special_day` to every Cliente (`referenceId` = `special_day.id`; its automatic Clases canceladas
  are listed in the body, not notified one by one) and each **manual** Clase cancelada → `class_cancelled`
  (`referenceId` = `class_schedule_id`), url `/cliente/horarios/`. Answer `{ slot, today, notifications: [{ kind,
  referenceDate, referenceId, sent, alreadySent, errors }], sent, alreadySent, errors }`; **500** when `errors > 0` so
  Hasura retries (already stored ones answer `already_sent`).
- `POST /events/notifications`: sends right away only when the row's date is today, or tomorrow from 18:00 Costa Rica
  (`shouldNotifyNow`); otherwise `{ action: 'skipped' }` (the evening job covers it). A cancellation that is automatic
  that day is skipped (the Horario especial's Notificación covers it). Changing a Horario especial's closed flag or
  ranges on the same date is **not** re-notified (same key → `already_sent`); moving it to another date is.
- Code: `notifications/messages.ts` (pure texts/dates, Costa Rica clock: "Mañana: Gimnasio cerrado – X",
  "Mañana abrimos de 6:00 a. m. a 12:00 p. m. – X", "Mañana no hay Spinning (motivo)", "Tu pago vence en 2 días"),
  `notifications/jobs.ts` (`createNotificationJobs({ notifier, data })`, `hasuraNotificationDataSource`).
  Unit tests: `buildTestServer({ notificationJobs, now }, { cronSecret })` with `memoryNotificationData`.
