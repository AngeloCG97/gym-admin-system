# Xtreme Center · Sistema del gimnasio

Sistema del gimnasio Xtreme Center (Cairo, Siquirres): Clientes, Modalidades, Pagos y Vencimientos,
Rutinas, Clases y horarios. Lo usan el Administrador y, desde su teléfono, cada Cliente.
Glosario en [`CONTEXT.md`](CONTEXT.md), decisiones en [`docs/adr/`](docs/adr/), plan de tareas en
[`docs/plan.md`](docs/plan.md), convenciones de código en [`docs/agents/conventions.md`](docs/agents/conventions.md).

| Carpeta     | Qué es                                                                 |
| ----------- | ---------------------------------------------------------------------- |
| `frontend/` | Next.js 16 + MUI 9, exportado como sitio estático y PWA (ADR-0002)     |
| `backend/`  | Hapi 21 en Node 24: login (JWT) y salud                                |
| `hasura/`   | Migraciones SQL y metadata de Hasura v2 (fuente de verdad del esquema) |
| `tests/`    | Pruebas de integración contra el stack real (Postgres, Hasura y Hapi)  |

## Requisitos

- Node 24 (`nvm use` lee `.nvmrc`)
- Docker con docker compose v2

## Correr en local

```bash
nvm use
npm run setup          # instala dependencias de backend, frontend y tests
npm run stack:up       # Postgres + Hasura (aplica migraciones y metadata) + Hapi
npm run dev            # frontend en http://localhost:3000
```

Entra con el Administrador inicial: usuario `admin`, contraseña `xtreme-dev`
(se crea al arrancar Hapi si no hay ningún Administrador).

| Servicio        | URL                                     |
| --------------- | --------------------------------------- |
| Frontend        | http://localhost:3000                   |
| Hapi (API)      | http://localhost:4000 (`GET /health`)   |
| Hasura console  | http://localhost:8080 (admin secret `xtreme-dev-admin-secret`) |
| Postgres        | `postgres://postgres:postgres@localhost:5432/xtreme` |

Todas las variables tienen valores por defecto para desarrollo. Para cambiarlas, copia
`.env.example` a `.env` (stack) o `frontend/.env.example` a `frontend/.env.local` (frontend).

Otros comandos:

```bash
npm run stack:down     # detiene los contenedores (conserva los datos)
npm run stack:reset    # borra la base de datos y vuelve a levantar todo
npm run icons --prefix frontend   # regenera los íconos de la PWA desde docs/marca/logo-original.png
```

## Desplegar

GitHub Pages + Hasura Cloud + Neon + Render ([ADR-0002](docs/adr/0002-hosting-gratuito-mixto.md)):
guía paso a paso en [`docs/despliegue.md`](docs/despliegue.md).

## Verificar

```bash
npm run check          # lint + typecheck de todo y build estático del frontend
npm test               # pruebas unitarias + de integración (levanta el stack si hace falta)
```
