# Plan de implementación — Xtreme Center

Glosario: [`CONTEXT.md`](../CONTEXT.md). Decisiones: [`docs/adr/`](adr/). Logo: [`docs/marca/`](marca/).
Proyecto de referencia (arquitectura, convenciones, despliegue): `/home/angelocg/conkora-admin-system`
— en especial `docs/agents/conventions.md`, `docs/despliegue.md`, `render.yaml`, `docker-compose.yml`,
`.github/workflows/`, `backend/src/`, `frontend/src/`, `frontend/pwa/`, `tests/`.

## Reglas para todas las tareas

- Misma pila, layout, comandos, estilo y pruebas que conkora-admin-system (ADR-0002). Código, tablas y
  GraphQL en inglés; interfaz, rutas, mensajes y docs en español con los términos de `CONTEXT.md`.
- Repo `AngeloCG97/gym-admin-system`; basePath de Pages `/gym-admin-system`; secretos de desarrollo con
  prefijo `xtreme-dev-…`.
- Hasura: roles `administrator` (todo) y `customer` (solo lo suyo: filas con `customer_id = X-Hasura-User-Id`,
  más horarios y Clases, que son públicos para cualquier Cliente). `admin_user` y los hashes de
  contraseña nunca se exponen a ningún rol. **Nunca usar el rol `admin`**: en Hasura es el superusuario
  integrado y un JWT con ese rol se salta todos los permisos (lo descubrió T01); el Administrador usa
  `administrator`.
- Fechas en `America/Costa_Rica`; "hoy" en SQL = `(now() AT TIME ZONE 'America/Costa_Rica')::date`.
  Montos `numeric(12,2)` en colones (₡), sin multimoneda.
- Tema **solo oscuro**: fondo `#111111`, primario amarillo `#F8F200` con texto negro, gris `#747476`
  para secundario. El amarillo nunca como texto sobre fondo claro ni como color de Estado de pago.
- Cada tarea termina con `npm run check` y `npm test` en verde, y actualiza
  `docs/agents/conventions.md` cuando agrega un patrón nuevo.

## Modelo (resumen, ver CONTEXT.md)

| Concepto | Tabla(s) | Notas |
| --- | --- | --- |
| Administrador | `admin_user` | Uno solo, creado al arrancar Hapi (`ADMIN_USERNAME`/`ADMIN_PASSWORD`). |
| Cliente | `customer` | `phone` 8 dígitos único, `password_hash`, `must_change_password`, cédula, nacimiento, contacto de emergencia, notas (solo admin), `usual_plan_id`. Se borra solo sin Pagos. |
| Modalidad | `plan` | `name`, `days > 0`, `price >= 0`. Editable. |
| Pago | `payment` | `customer_id`, `plan_id`, `paid_on` (Fecha de pago), copia de `days` y `amount` (ajustable), `starts_on`, `due_on`. Sin UPDATE; DELETE recalcula la cadena. |
| Vencimiento / Estado de pago | vista `customer_payment_status` | `due_on` del último Pago; estados `up_to_date`, `due_soon` (≤ 2 días, hoy incluido), `overdue`, `no_payments`; `days_left`. |
| Ingreso del mes | vista(s) | Σ `amount` por mes de `paid_on`, desglose por Modalidad. |
| Horario de atención | `opening_hours` | día de semana + rangos. |
| Horario especial | `special_day` | fecha, nombre, cerrado o rangos propios. |
| Gimnasio | `gym_settings` | una fila: WhatsApp, dirección. |
| Clase | `gym_class`, `class_schedule`, `class_cancellation` | ocurrencias por fecha en una vista/función con cancelación automática y manual. |
| Rutinas | `routine_template`, `routine`, `routine_day`, `routine_exercise` | copia de plantilla; una activa por Cliente. |
| Notificación | `push_subscription`, `notification` | `notification` única por (Cliente, tipo, fecha de referencia). |

**Regla del Vencimiento:** `starts_on = greatest(paid_on, due_on del Pago anterior)`,
`due_on = starts_on + days`. Primer Pago: `starts_on = paid_on`. Se registra con una función SQL
(`register_payment`, patrón "multi-step write" de conkora, con bloqueo por Cliente). Borrar un Pago
recalcula `starts_on`/`due_on` de los Pagos posteriores del mismo Cliente.

## Tareas y dependencias

```
T01 ─┬─ T02 ─┬─ T03 ─┬─ T11 ──┐
     │       │       └─ T12 ──┼─ T13 ── T14
     │       ├─ T05 ─┬─ T06   │
     │       │       └─ T07   │
     │       └─ T10 ── T11    │
     ├─ T04 ── T05            │
     └─ T08 ── T09 ─┬─ T06    │
                    └─ T11 ───┘
```

Oleadas: **1** T01 · **2** T02, T04, T08 · **3** T03, T05, T09, T10 · **4** T06, T07, T11, T12 · **5** T13 · **6** T14.

### T01 — Base del repo
Copiar la infraestructura de conkora sin su dominio: `package.json` raíz, `.nvmrc`, `.gitignore`,
`docker-compose.yml` (proyecto `xtreme`, BD `xtreme`), `render.yaml` (`xtreme-api`), workflows (CI, Pages,
Hasura), `scripts/`, `backend/` (salud, login admin, admin inicial, `hasura.ts`, `wake`; sin uploads ni
pedidos públicos), `frontend/` (login, AuthGuard, AppShell, feedback, PWA con su service worker, config,
session, graphql, dates; sin Viajes/Ventas/etc.), `tests/` (helpers y pruebas de auth/permisos base).
Migración inicial: `admin_user`. Rol JWT del admin: `administrator` (no `admin`, ver Reglas). Tema oscuro con los colores de la marca;
íconos PWA desde `docs/marca/logo-original.png` (fondo amarillo, también maskable) y logo de barra/login
desde `docs/marca/logo-sin-fondo.png`; nombre de la app "Xtreme Center". Menú con secciones vacías
(`ComingSoon`): Inicio, Clientes, Pagos, Modalidades, Rutinas, Clases, Horarios, Ingresos, Gimnasio.
README, `CLAUDE.md`, `docs/agents/*` y `docs/despliegue.md` adaptados. `npm run check` y `npm test` en verde.

### T02 — Clientes (admin)
Tabla `customer` + permisos `administrator`. Hapi `POST /customers` (crea con Contraseña temporal generada,
legible, p. ej. 6 caracteres sin ambiguos; la devuelve una sola vez) y
`POST /customers/{id}/reset-access` (nueva Contraseña temporal + `must_change_password = true`), ambos
solo con JWT de rol `administrator`. Teléfono normalizado a 8 dígitos (acepta guiones/espacios), único con mensaje
claro. UI: lista con búsqueda (nombre, teléfono, cédula), detalle, crear/editar (sin contraseña), diálogo
que muestra la Contraseña temporal con botón "Copiar" y "Enviar por WhatsApp" (`wa.me/506<tel>`),
"Restablecer acceso", borrar (solo sin Pagos: `constraint-violation`). `usual_plan_id` puede quedar
para T04/T05 si aún no existe `plan`.

### T03 — Acceso del Cliente
`POST /auth/login` acepta Administrador (usuario) o Cliente (teléfono normalizado); JWT con rol `administrator`
o `customer` y `must_change_password` en la respuesta. `POST /auth/change-password` (ambos roles; mínimo
6 caracteres, sin más reglas). Frontend: si `must_change_password`, pantalla obligatoria antes de todo;
"Cambiar contraseña" en el menú de ambos roles; "¿Olvidaste tu contraseña?" abre WhatsApp al número de
`gym_settings` (si T08 no está, oculto) con mensaje prellenado. Layout separado por rol: el Cliente nunca
ve rutas de admin (guardia por rol). Permisos `customer` sobre `customer` (solo su fila, sin `notes`).

### T04 — Modalidades
Tabla `plan`, CRUD `administrator`, select para `customer` (nombre, días, precio). Página `/modalidades/`.
Borrar solo sin Pagos.

### T05 — Pagos y Vencimiento
Tabla `payment`, función `register_payment(customer_id, plan_id, paid_on, amount)` con la regla del
Vencimiento y bloqueo por Cliente; función/trigger de borrado que recalcula la cadena. Vista
`customer_payment_status` (relación `customer.payment_status`). Pruebas SQL de la tabla de escenarios de
`CONTEXT.md` (tarde, mismo día, antes, dos adelantados, borrar intermedio). UI: "Registrar Pago" en la
ficha del Cliente (Modalidad preseleccionada = habitual, monto = precio editable, Fecha de pago = hoy) con
vista previa del nuevo Vencimiento; historial de Pagos con borrar; chip de Estado de pago en lista y
ficha; filtro por Estado en Clientes; página `/pagos/` con los Pagos recientes.

### T06 — Panel del Administrador
Inicio: cifras por Estado de pago; Próximos Vencimientos (7 días) con "Registrar Pago"; Vencidos
recientes (≤ 30 días) con "Ver todos" → Clientes filtrado; Hoy en el Gimnasio (horario + Clases de hoy
con Canceladas).

### T07 — Ingreso del mes
Vistas de Ingreso por mes y por Modalidad. Página `/ingresos/`: mes actual (total + cantidad), desglose
por Modalidad, mes anterior como comparación, selector de mes y lista de Pagos del mes.

### T08 — Horarios y Gimnasio
Tablas `opening_hours`, `special_day` (+ rangos), `gym_settings` (fila única: WhatsApp, dirección).
Función/vista "horario de una fecha" (Horario especial reemplaza al semanal). Páginas `/horarios/`
(semanal + Horarios especiales) y `/gimnasio/`. Lectura para `customer`.

### T09 — Clases
Tablas `gym_class`, `class_schedule`, `class_cancellation`. Función `class_occurrences(from, to)` con
estado `scheduled | cancelled` y motivo: cancelada automáticamente si ese día hay Horario especial
cerrado o la Clase queda fuera de sus rangos; manual con motivo opcional. Página `/clases/` (CRUD +
"Cancelar esta fecha" / deshacer). Lectura para `customer`.

### T10 — Rutinas (admin)
Tablas de plantilla y rutina (Días y Ejercicios ordenados). Función `assign_routine(customer_id,
template_id | null, name)` que copia la plantilla, activa la nueva y archiva la anterior. Páginas
`/rutinas/` (plantillas) y sección Rutinas en la ficha del Cliente (activa editable + historial).
`customer` lee su Rutina activa y las 2 anteriores (vista con `rank`).

### T11 — App del Cliente
Inicio (tarjeta de Estado de pago con los textos de CONTEXT.md, Modalidad habitual y precio; Hoy en el
Gimnasio; acceso a Mi Rutina), Mi Rutina (activa + 2 anteriores), Horarios (semana + Clases + próximos
Horarios especiales), Mis Pagos. Mobile first a 390 px. Pruebas de permisos: un Cliente no ve datos de otro.

### T12 — Push y Notificaciones (infraestructura)
VAPID (`web-push` en Hapi; pública en `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, privada en Render). Tablas
`push_subscription` (por dispositivo) y `notification` (historial + único por Cliente/tipo/fecha).
Hapi: suscribir/desuscribir (JWT `customer`), `sendToCustomer` que borra suscripciones 404/410. Service
worker: `push` + `notificationclick`. UI Cliente: botón "Activar notificaciones" (con instrucciones
para iPhone sin instalar) y página Notificaciones (historial).

### T13 — Envío de Notificaciones
Primero comprobar que el plan gratis de Hasura Cloud permite cron y event triggers (ADR-0003); si no,
documentar cron-job.org. Hapi `POST /jobs/notifications?slot=morning|evening` con `CRON_SECRET`:
mañana → Por vencer y Vence hoy; tarde → Horario especial y Clase cancelada de mañana. Event triggers en
`special_day` y `class_cancellation` → envío inmediato si se registra después de las 18:00 del día
anterior. Idempotente vía `notification`. Cron triggers en `hasura/metadata/cron_triggers.yaml` (14:00 y
00:00 UTC) con reintentos para el arranque en frío de Render.

### T14 — Despliegue
Actualizar `docs/despliegue.md` (secretos nuevos: `CRON_SECRET`, VAPID; webhooks de Hasura hacia
Render), `render.yaml`, `.env.example` y la tabla de secretos. El despliegue real lo hace el dueño del repo.
