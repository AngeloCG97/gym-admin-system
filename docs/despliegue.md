# Guía de despliegue

Cómo publicar el sistema gratis según el [ADR-0002](adr/0002-hosting-gratuito-mixto.md):

| Pieza | Servicio | URL final (ejemplo) |
| --- | --- | --- |
| Frontend (sitio estático) | GitHub Pages | `https://angelocg97.github.io/gym-admin-system/` |
| GraphQL | Hasura Cloud | `https://<tu-proyecto>.hasura.app/v1/graphql` |
| Base de datos | Neon (Postgres) | `postgresql://…neon.tech/neondb?sslmode=require` |
| API (Hapi) | Render | `https://xtreme-api.onrender.com` |

Sigue los pasos **en orden**. Ninguno pide tarjeta de crédito. Ten a mano un archivo de notas
**privado** (no dentro del repo) para ir guardando los valores que copies; al final hay una
[tabla de qué secreto va en qué servicio](#qué-secreto-va-en-qué-servicio).

> Todo lo que diga `<algo>` es un valor tuyo: reemplázalo completo, sin los signos `<` `>`.

---

## 0. Prerrequisitos

Haz esto en una terminal dentro de la carpeta del repo.

1. **Todo el trabajo debe estar en `main`.** Render, GitHub Pages y el workflow de Hasura despliegan
   la rama `main`. Antes de empezar, fusiona los PRs pendientes (incluido el que agrega este archivo).

2. **Darle permiso de workflows al CLI de GitHub.** Los archivos de `.github/workflows/` solo se pueden
   subir con un token que tenga el permiso `workflow`:

   ```bash
   gh auth refresh -s workflow
   ```

   Se abre el navegador (o te da un código para pegar en `https://github.com/login/device`); acepta.
   Después de esto, quien coordina el repo sube los tres workflows (`ci.yml`, `deploy-pages.yml`,
   `hasura-deploy.yml`) en un commit aparte y los fusiona a `main`. Comprueba que existan en
   GitHub → pestaña **Actions** antes de seguir al paso 4.

3. **Revisar que no haya secretos en el repo.** Al hacerlo público, todo su historial queda visible.

   ```bash
   git grep -n -i -E "secret|password|api_key|neon\.tech|hasura\.app|onrender" -- ':!docs/despliegue.md'
   git log --all -p | grep -i -E "neon\.tech|hasura\.app" | head
   ```

   Lo único que debe aparecer son los valores de **desarrollo local** (`xtreme-dev-admin-secret`,
   `xtreme-dev-jwt-secret-change-me-…`, `xtreme-dev-cron-secret`, `xtreme-dev` y el par de llaves VAPID de desarrollo de
   `docker-compose.yml`), que no se usan en producción. Si aparece
   cualquier otra contraseña o URL real, avisa antes de seguir. Nunca subas un archivo `.env`.

4. **Hacer el repo público** (GitHub Pages gratis lo exige):

   ```bash
   gh repo edit AngeloCG97/gym-admin-system --visibility public --accept-visibility-change-consequences
   ```

   (Por la web: repo → **Settings** → **General** → al final, **Danger Zone** → **Change repository
   visibility** → **Change to public**.)

5. **Generar los secretos fuertes.** Ejecuta este comando **tres veces** y guarda cada resultado en tus
   notas (64 caracteres hexadecimales cada uno):

   ```bash
   openssl rand -hex 32
   ```

   - El primero será **`JWT_SECRET`** (lo comparten Hapi y Hasura; deben ser idénticos).
   - El segundo será **`HASURA_ADMIN_SECRET`** (la llave maestra de Hasura).
   - El tercero será **`CRON_SECRET`**: Hasura Cloud lo manda en el header `X-Cron-Secret` cuando llama a
     Hapi para enviar las Notificaciones (cron y event triggers, ADR-0003); deben ser idénticos en ambos.

   Elige también la **contraseña del Administrador** de la app (`ADMIN_PASSWORD`): puedes usar
   `openssl rand -base64 18` o una frase larga que recuerdes. El usuario (`ADMIN_USERNAME`) puede ser
   `admin` u otro nombre.

6. **Generar las llaves de las notificaciones push (VAPID).** Una sola vez:

   ```bash
   npx web-push generate-vapid-keys
   ```

   Imprime una **Public Key** y una **Private Key**. Guárdalas como **`VAPID_PUBLIC_KEY`** y
   **`VAPID_PRIVATE_KEY`**. La pública va en Render y en GitHub (es pública: viaja al navegador); la
   privada **solo** en Render. Define también **`VAPID_SUBJECT`**: un contacto para los servicios de push,
   `mailto:<tu-correo>` o la URL del sitio (`https://angelocg97.github.io/gym-admin-system/`). No vuelvas a
   generarlas: con llaves nuevas, los dispositivos ya suscritos dejan de recibir notificaciones hasta que
   el Cliente las active de nuevo.

---

## 1. Neon (base de datos Postgres)

1. Entra a `https://neon.tech` → **Sign up** (puedes usar **Continue with GitHub**).
2. Al crear el primer proyecto (o **New Project** en el panel):
   - **Project name**: `xtreme`
   - **Postgres version**: 17
   - **Region**: **AWS US East 1 (N. Virginia)** (la misma zona que Render en el paso 3).
   - **Create project**.
3. En el panel del proyecto pulsa **Connect** (arriba a la derecha). En la ventana:
   - **Branch**: `main`, **Database**: `neondb`, **Role**: `neondb_owner`.
   - **Desactiva** el interruptor **Connection pooling**. Hasura necesita la conexión **directa**
     (sin pooler): ya tiene su propio pool, y las migraciones no funcionan bien a través de PgBouncer.
     La URL directa **no** contiene `-pooler` en el host.
   - Copia la cadena que empieza con `postgresql://` (botón **Copy snippet**; si muestra la
     contraseña oculta, pulsa **Show password** antes). Debe terminar en `?sslmode=require`
     (puede traer también `&channel_binding=require`; está bien).
4. Guárdala en tus notas como **`PG_DATABASE_URL`**.

---

## 2. Hasura Cloud (GraphQL)

1. Entra a `https://cloud.hasura.io` → **Sign up** (puedes usar GitHub).
2. **New Project** → plan **Free** → elige región **AWS – US East** (o la más cercana a Virginia
   que ofrezca) → **Create Project**. Si te pregunta la versión del motor, elige **v2**.
3. En la página del proyecto (ícono de engranaje / **Settings**) anota:
   - **GraphQL API**: algo como `https://<tu-proyecto>.hasura.app/v1/graphql`. Guárdalo en tus notas
     como **`HASURA_GRAPHQL_URL`**. La misma URL **sin** `/v1/graphql` es **`HASURA_ENDPOINT`**.
4. Abre la pestaña **Env vars** y, con **+ New Env Var**, crea (o edita si ya existe) cada una de
   estas variables. En **Key** escribe el nombre exacto; en **Value** pega el valor:

   | Key | Value |
   | --- | --- |
   | `PG_DATABASE_URL` | la cadena **directa** de Neon del paso 1 |
   | `HASURA_GRAPHQL_ADMIN_SECRET` | tu `HASURA_ADMIN_SECRET` (reemplaza el que Hasura generó) |
   | `HASURA_GRAPHQL_JWT_SECRET` | `{"type":"HS256","key":"<JWT_SECRET>"}` |
   | `HASURA_GRAPHQL_CORS_DOMAIN` | `https://angelocg97.github.io` |
   | `HASURA_GRAPHQL_DEV_MODE` | `false` |
   | `HASURA_GRAPHQL_ENABLE_CONSOLE` | `false` |
   | `CRON_SECRET` | tu `CRON_SECRET` del paso 0.5 (el **mismo** que irá en Render) |
   | `HAPI_URL` | la URL de Render, p. ej. `https://xtreme-api.onrender.com` (sin `/` final) |

   Detalles importantes:
   - `PG_DATABASE_URL` es el nombre que usa la metadata del repo
     (`hasura/metadata/databases/databases.yaml` → `from_env: PG_DATABASE_URL`). **No** conectes la
     base a mano desde la pestaña **Data** de la consola: el workflow del paso 4 la registra solo.
   - En `HASURA_GRAPHQL_JWT_SECRET` copia el JSON tal cual, con las comillas dobles, reemplazando solo
     `<JWT_SECRET>`. Ejemplo con un secreto inventado:
     `{"type":"HS256","key":"3f9a…c41e"}` (sin espacios extra ni saltos de línea).
   - `HASURA_GRAPHQL_CORS_DOMAIN` es el **origen** de GitHub Pages: sin la ruta
     `/gym-admin-system` y sin `/` al final.
   - `HAPI_URL` y `CRON_SECRET` los usan los **cron triggers** (8:00 y 18:00 de Costa Rica) y los
     **event triggers** (Horario especial / Clase cancelada) de `hasura/metadata`, que llaman a
     `HAPI_URL/jobs/notifications` y `HAPI_URL/events/notifications`. Deben existir **antes** del paso 4.4:
     si una falta, el `metadata apply` falla. Aún no conoces la URL de Render: pon
     `https://xtreme-api.onrender.com` y, si en el paso 3.7 Render te da otra, corrígela aquí.
   - `DEV_MODE=false` evita que los errores muestren detalles internos. En Hasura Cloud la consola se
     abre desde **Launch Console** con el admin secret; `ENABLE_CONSOLE=false` solo apaga la consola
     servida por el propio motor.
5. Pulsa **Save** / aplica los cambios; el proyecto se reinicia en unos segundos.

Todavía no hay tablas: se crean en el paso 4 con el workflow `hasura-deploy`.

---

## 3. Render (API Hapi)

El archivo [`render.yaml`](../render.yaml) del repo describe el servicio (plan gratis, Node 24,
health check en `/health`, carpeta `backend/`, se redespliega con cada commit en `main` que toque
`backend/`).

1. Entra a `https://render.com` → **Get Started** → **GitHub** (así Render puede leer el repo).
2. En el panel: **+ New** → **Blueprint**.
3. **Connect a repository**: elige `AngeloCG97/gym-admin-system` (si no aparece, pulsa
   **Configure account** / **Configure GitHub** y dale acceso a ese repo) → **Connect**.
4. **Blueprint Name**: `xtreme`. **Branch**: `main`. Render lee `render.yaml` y muestra el servicio
   `xtreme-api`.
5. Te pide los valores de las variables marcadas como secretas. Llena cada campo así:

   | Variable | Valor |
   | --- | --- |
   | `JWT_SECRET` | tu `JWT_SECRET` (el **mismo** que pusiste dentro del JSON de Hasura) |
   | `HASURA_ADMIN_SECRET` | tu `HASURA_ADMIN_SECRET` |
   | `HASURA_GRAPHQL_URL` | `https://<tu-proyecto>.hasura.app/v1/graphql` (con `/v1/graphql`) |
   | `ADMIN_USERNAME` | el usuario del admin, p. ej. `admin` |
   | `ADMIN_PASSWORD` | la contraseña del admin |
   | `CORS_ORIGIN` | `https://angelocg97.github.io` (sin ruta ni `/` final) |
   | `JWT_EXPIRES_IN_SECONDS` | `43200` (la sesión dura 12 h) |
   | `VAPID_PUBLIC_KEY` | la **Public Key** del paso 0.6 |
   | `VAPID_PRIVATE_KEY` | la **Private Key** del paso 0.6 |
   | `VAPID_SUBJECT` | `mailto:<tu-correo>` o `https://angelocg97.github.io/gym-admin-system/` |
   | `CRON_SECRET` | tu `CRON_SECRET` (el **mismo** que en Hasura Cloud) |

   Sin las tres `VAPID_*` la app funciona igual, pero no envía notificaciones push (solo quedan en el
   historial del Cliente) y los Logs dicen `Push deshabilitado…`.

   Sin `CRON_SECRET`, `/jobs/notifications` y `/events/notifications` responden 503 (no salen las
   Notificaciones programadas) y los Logs dicen `Notificaciones programadas deshabilitadas…`.

   `NODE_VERSION`, `NODE_ENV` y `PORT` ya vienen dados; no los toques.
6. **Deploy Blueprint** (o **Apply**). Render instala dependencias y arranca.
7. Abre el servicio `xtreme-api` y copia su URL (arriba, debajo del nombre), p. ej.
   `https://xtreme-api.onrender.com`. Guárdala como **`NEXT_PUBLIC_API_URL`** (sin `/` final). Si no es
   la que pusiste en `HAPI_URL` de Hasura Cloud (paso 2.4), corrígela allá.

> El admin inicial se crea **una sola vez**, cuando Hapi arranca y no hay ningún admin. Cambiar
> `ADMIN_PASSWORD` después no cambia la contraseña de un admin que ya existe.

> Si este primer despliegue falla con un error sobre `admin_user` o termina en *Deploy failed*, es
> normal: las tablas aún no existen. Se arregla en el paso 4.5.

---

## 4. GitHub (secretos, variables, Pages y workflows)

Ve al repo en GitHub → **Settings** → **Secrets and variables** → **Actions**.

1. Pestaña **Secrets** → **New repository secret** (uno por fila):

   | Name | Secret |
   | --- | --- |
   | `HASURA_ENDPOINT` | `https://<tu-proyecto>.hasura.app` (**sin** `/v1/graphql`) |
   | `HASURA_ADMIN_SECRET` | tu `HASURA_ADMIN_SECRET` |

2. Pestaña **Variables** → **New repository variable**:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_HASURA_GRAPHQL_URL` | `https://<tu-proyecto>.hasura.app/v1/graphql` |
   | `NEXT_PUBLIC_API_URL` | `https://xtreme-api.onrender.com` (tu URL de Render, sin `/` final) |
   | `NEXT_PUBLIC_BASE_PATH` | `/gym-admin-system` (opcional: si no existe se usa la ruta que da Pages) |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | la **Public Key** del paso 0.6 (la misma `VAPID_PUBLIC_KEY` de Render) |

   Las variables `NEXT_PUBLIC_*` quedan visibles en el sitio publicado: ahí **nunca** va un secreto.

   **Alternativa por terminal** (hace lo mismo que 1 y 2; `gh secret set` sin `--body` te pide el
   valor sin mostrarlo):

   ```bash
   gh secret set HASURA_ENDPOINT --body "https://<tu-proyecto>.hasura.app"
   gh secret set HASURA_ADMIN_SECRET
   gh variable set NEXT_PUBLIC_HASURA_GRAPHQL_URL --body "https://<tu-proyecto>.hasura.app/v1/graphql"
   gh variable set NEXT_PUBLIC_API_URL --body "https://xtreme-api.onrender.com"
   gh variable set NEXT_PUBLIC_BASE_PATH --body "/gym-admin-system"
   gh variable set NEXT_PUBLIC_VAPID_PUBLIC_KEY --body "<VAPID_PUBLIC_KEY>"
   ```

3. **Activar Pages**: **Settings** → **Pages** → **Build and deployment** → **Source**:
   **GitHub Actions**. (Por terminal:
   `gh api -X POST repos/AngeloCG97/gym-admin-system/pages -f build_type=workflow`.)

4. **Crear las tablas en Hasura Cloud**: pestaña **Actions** → workflow
   **Deploy Hasura migrations and metadata** → **Run workflow** → rama `main` → **Run workflow**.
   Debe terminar en verde. (Terminal: `gh workflow run hasura-deploy.yml --ref main` y luego
   `gh run watch`.)

   En la primera corrida el primer `metadata apply` avisa de inconsistencias (las tablas aún no
   existen): es esperado. El último paso falla solo si algo quedó inconsistente al final.

5. **Redesplegar Hapi** si falló en el paso 3: en Render → `xtreme-api` → **Manual Deploy** →
   **Deploy latest commit**. En **Logs** debe aparecer `Created initial admin "<usuario>"` y
   `API listening on …`.

6. **Publicar el frontend**: **Actions** → **Deploy frontend to GitHub Pages** → **Run workflow** →
   `main`. (Terminal: `gh workflow run deploy-pages.yml --ref main`.) Al terminar, el job `deploy`
   muestra la URL `https://angelocg97.github.io/gym-admin-system/`.

De aquí en adelante todo es automático (ver paso 6).

---

## 5. Verificación de punta a punta

1. **Hapi vivo**: abre `https://xtreme-api.onrender.com/health` → debe responder `{"status":"ok"}`
   (la primera vez puede tardar hasta un minuto si estaba dormido).
2. **Hasura con permisos**: en `https://cloud.hasura.io` → tu proyecto → **Launch Console** → **Data**:
   deben aparecer las tablas (`admin_user`, `customer`, `plan`, `payment`, `routine`, `gym_class`,
   `opening_hours`, `special_day`, `notification`…) sin avisos de inconsistencia.
3. **Login**: abre `https://angelocg97.github.io/gym-admin-system/`. Debe verse el logo y el
   formulario. Entra con `ADMIN_USERNAME` / `ADMIN_PASSWORD` → llegas a **Inicio** con el menú del
   Administrador.
4. **Datos**: crea un Cliente de prueba, recarga la página (F5) y comprueba que sigue ahí; luego
   bórralo (solo se puede mientras no tenga Pagos).
5. **Notificaciones programadas**: en **Launch Console** → **Events** → **Cron Triggers** deben aparecer
   `notifications_morning` (`0 14 * * *`) y `notifications_evening` (`0 0 * * *`), y en **Event Triggers**
   `special_day_notification` y `class_cancellation_notification`. Para probar sin esperar a la hora, en
   `notifications_evening` → **Scheduled Events** → crea uno para dentro de un minuto (o desde una terminal:
   `curl -X POST https://xtreme-api.onrender.com/jobs/notifications -H "X-Cron-Secret: <CRON_SECRET>"
   -H 'content-type: application/json' -d '{"slot":"evening"}'`): la respuesta trae los conteos
   (`sent`, `alreadySent`, `errors`) y en **Processed Events** debe verse un `200`. Ojo: envía de verdad lo
   que toque (Horario especial o Clases canceladas de mañana); repetirlo no duplica nada.
6. **Arranque en frío**: espera unos 20 minutos sin usar la app (Render duerme el servicio tras 15 min
   sin tráfico), cierra sesión y vuelve a entrar. Debe aparecer el aviso
   **"Despertando el servidor…"** con una barra de progreso y, en menos de un minuto, entrar normal,
   sin mensaje de error.

### Primeros pasos en la app (una sola vez)

Con todo verificado, el Administrador deja el Gimnasio listo antes de ingresar Clientes:

1. **Cambiar contraseña** (menú): reemplaza la de `ADMIN_PASSWORD` por una propia.
2. **Gimnasio**: número de WhatsApp (lo usa "¿Olvidaste tu contraseña?" del login) y dirección.
3. **Modalidades**: Mensual, Quincenal, Semanal, Diario… con sus días y precio.
4. **Horarios**: el Horario de atención de cada día y los próximos Horarios especiales (feriados).
5. **Clases**: Cardio dance y las demás, con sus horarios.
6. **Rutinas**: las Plantillas de rutina que se van a asignar.
7. **Clientes**: ingresar cada Cliente (con su Modalidad habitual) y entregarle su Contraseña temporal con
   el botón "Enviar por WhatsApp". Al entrar por primera vez, la app le pide cambiarla y le ofrece
   **Activar notificaciones** (en iPhone, primero debe agregar la app a la pantalla de inicio).

---

## 6. Cómo redesplegar y solución de problemas

### Redesplegar

Todo se redespliega solo al fusionar a `main`:

| Cambia… | Se redespliega con… |
| --- | --- |
| `frontend/**` | workflow **Deploy frontend to GitHub Pages** |
| `hasura/**` (migraciones o metadata) | workflow **Deploy Hasura migrations and metadata** |
| `backend/**` | Render (autodeploy por commit) |

A mano: **Actions** → el workflow → **Run workflow**, o en Render **Manual Deploy**. Si cambias una
variable `NEXT_PUBLIC_*`, vuelve a correr **Deploy frontend to GitHub Pages** (se incrustan al
compilar). Si cambias un valor en Render o Hasura Cloud, ellos se reinician solos al guardar.

**Rotar `JWT_SECRET`**: cámbialo a la vez en Render (`JWT_SECRET`) y en Hasura Cloud (dentro del JSON
de `HASURA_GRAPHQL_JWT_SECRET`). Las sesiones abiertas se cierran y hay que volver a entrar.
**Rotar `HASURA_ADMIN_SECRET`**: Hasura Cloud (`HASURA_GRAPHQL_ADMIN_SECRET`), Render
(`HASURA_ADMIN_SECRET`) y el secreto del repo (`HASURA_ADMIN_SECRET`).
**Rotar `CRON_SECRET`**: cámbialo a la vez en Hasura Cloud y en Render (`CRON_SECRET` en ambos).

### Problemas comunes

- **El login dice "El servidor no respondió" o la consola del navegador (F12) muestra un error de
  CORS hacia `onrender.com`**: revisa en Render que `CORS_ORIGIN` sea exactamente
  `https://angelocg97.github.io` (sin ruta, sin `/` final, con `https`). Si el servicio está caído,
  mira **Logs** en Render: un `Missing required environment variable …` indica cuál falta, y
  `JWT_SECRET must be at least 32 characters` que el secreto es muy corto.
- **Error de CORS hacia `hasura.app`**: revisa `HASURA_GRAPHQL_CORS_DOMAIN` en Hasura Cloud (mismo
  valor que arriba).
- **Entra pero de inmediato vuelve al login, o Hasura responde `invalid-jwt` /
  `JWTInvalidSignature`**: el `JWT_SECRET` de Render y el `key` dentro de `HASURA_GRAPHQL_JWT_SECRET`
  no son idénticos, o el JSON está mal escrito (comillas tipográficas, espacios, falta `"type":"HS256"`).
  Corrígelo, espera el reinicio y entra de nuevo.
- **"Usuario o contraseña incorrectos" con los datos correctos**: el admin se creó en un arranque
  anterior con otra contraseña. Puedes borrar la fila de `admin_user` desde la consola de Hasura
  (**Data** → `admin_user`) y redesplegar Hapi para que lo cree de nuevo con los valores actuales.
- **El primer login tarda mucho**: es Render dormido (plan gratis). La app reintenta hasta 90 s
  mostrando "Despertando el servidor…". Si se agota, espera unos segundos y vuelve a intentar.
- **GitHub Pages muestra 404, o la página sale sin estilos ni logo**: casi siempre es el `basePath`.
  - La URL correcta lleva la ruta del repo y `/` final: `https://angelocg97.github.io/gym-admin-system/`.
  - Si definiste `NEXT_PUBLIC_BASE_PATH`, debe ser `/gym-admin-system` (con `/` inicial, sin `/`
    final, mismo nombre exacto del repo). Corrige y vuelve a correr el workflow de Pages.
  - **Settings** → **Pages** → **Source** debe ser **GitHub Actions** (no "Deploy from a branch").
- **El workflow de Pages falla con "Missing repository variable"**: falta
  `NEXT_PUBLIC_HASURA_GRAPHQL_URL`, `NEXT_PUBLIC_API_URL` o `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (paso 4.2).
- **El Cliente no ve "Activar notificaciones"** o al activarlas falla: revisa que
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (GitHub) y `VAPID_PUBLIC_KEY` (Render) sean **la misma** llave y que
  Render tenga las tres `VAPID_*`. En iPhone el botón solo aparece con la app agregada a la pantalla de
  inicio (iOS 16.4+) y abierta desde ese ícono.
- **El job `deploy` de Pages falla con "Branch … is not allowed to deploy to github-pages"**: solo se
  publica desde `main`; corre el workflow sobre `main`.
- **El workflow de Hasura falla**:
  - `Missing secrets HASURA_ENDPOINT / HASURA_ADMIN_SECRET` → paso 4.1.
  - `invalid x-hasura-admin-secret` / `access-denied` → el secreto del repo no coincide con
    `HASURA_GRAPHQL_ADMIN_SECRET` de Hasura Cloud.
  - Error de conexión a la base / `PG_DATABASE_URL` → revisa la variable en Hasura Cloud (paso 2.4) y
    que sea la cadena **directa** de Neon.
  - `inconsistent` en el último paso → abre **Launch Console** → **Settings** → **Metadata Status**
    para ver qué objeto falla.
- **No llegan las Notificaciones de las 8:00 o de las 18:00**: en **Launch Console** → **Events** →
  **Cron Triggers** → el trigger → **Processed Events** / **Invocation Logs**:
  - `401` → `CRON_SECRET` de Hasura Cloud y de Render no son idénticos. `503` → falta `CRON_SECRET` en Render.
  - Timeout o error de conexión en el primer intento → Render estaba dormido; los reintentos (3, cada 60 s)
    lo completan. Si todos fallan, revisa `HAPI_URL` (la URL de Render, `https`, sin `/` final).
  - `500` con `errors` > 0 → falló para algunos Clientes (mira los Logs de Render); el siguiente reintento
    solo envía los que faltaron (cada Notificación se guarda una vez en `notification`).
  - Ni siquiera hay eventos → el `metadata apply` no corrió o falta `HAPI_URL`/`CRON_SECRET` en Hasura Cloud
    (**Settings** → **Metadata Status** muestra el error).
  - Los Clientes sin "Activar notificaciones" solo las ven en el historial de la app.
- **Si Hasura Cloud deja de ofrecer cron triggers en el plan gratis** (hoy los incluye, ver ADR-0003): crea
  en `https://cron-job.org` (gratis) dos trabajos `POST` a `https://xtreme-api.onrender.com/jobs/notifications`
  con el header `X-Cron-Secret: <CRON_SECRET>`, `Content-Type: application/json`, zona horaria
  `America/Costa_Rica`, a las 8:00 con cuerpo `{"slot":"morning"}` y a las 18:00 con `{"slot":"evening"}`, y
  un tiempo de espera alto (Render tarda en despertar; activa los reintentos o un segundo trabajo 5 minutos
  después: los envíos repetidos no se duplican). Sin event triggers, lo registrado después de las 18:00 para
  el día siguiente no sale en el momento.
- **Neon "suspende" la base**: en el plan gratis la base se pausa sin uso y despierta sola en la
  primera consulta (tarda menos de un segundo); no hay que hacer nada.

---

## Qué secreto va en qué servicio

| Valor | Hasura Cloud (Env vars) | Render (`xtreme-api`) | GitHub (Actions) |
| --- | --- | --- | --- |
| Cadena directa de Neon | `PG_DATABASE_URL` | — | — |
| `HASURA_ADMIN_SECRET` (`openssl rand -hex 32`) | `HASURA_GRAPHQL_ADMIN_SECRET` | `HASURA_ADMIN_SECRET` | secreto `HASURA_ADMIN_SECRET` |
| `JWT_SECRET` (`openssl rand -hex 32`) | dentro de `HASURA_GRAPHQL_JWT_SECRET`: `{"type":"HS256","key":"<JWT_SECRET>"}` | `JWT_SECRET` | — |
| Origen de Pages `https://angelocg97.github.io` | `HASURA_GRAPHQL_CORS_DOMAIN` | `CORS_ORIGIN` | — |
| `https://<proyecto>.hasura.app` | — | — | secreto `HASURA_ENDPOINT` |
| `https://<proyecto>.hasura.app/v1/graphql` | — | `HASURA_GRAPHQL_URL` | variable `NEXT_PUBLIC_HASURA_GRAPHQL_URL` |
| URL de Render | `HAPI_URL` | — | variable `NEXT_PUBLIC_API_URL` |
| `/gym-admin-system` | — | — | variable `NEXT_PUBLIC_BASE_PATH` (opcional) |
| Usuario y contraseña del admin | — | `ADMIN_USERNAME`, `ADMIN_PASSWORD` | — |
| Duración de la sesión (`43200`) | — | `JWT_EXPIRES_IN_SECONDS` | — |
| Public Key VAPID (`npx web-push generate-vapid-keys`) | — | `VAPID_PUBLIC_KEY` | variable `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
| Private Key VAPID | — | `VAPID_PRIVATE_KEY` | — |
| Contacto VAPID (`mailto:…` o URL del sitio) | — | `VAPID_SUBJECT` | — |
| `CRON_SECRET` (`openssl rand -hex 32`) | `CRON_SECRET` | `CRON_SECRET` | — |
| `false` | `HASURA_GRAPHQL_DEV_MODE`, `HASURA_GRAPHQL_ENABLE_CONSOLE` | — | — |
