# 0002 — Misma arquitectura y hosting gratuito que conkora-admin-system

## Estado
Aceptado — 2026-12-01

## Contexto
Se pidió usar exactamente las mismas tecnologías, arquitectura y flujo de despliegue que conkora-admin-system (su ADR-0001): Next.js + MUI, Hapi, PostgreSQL y Hasura, publicados gratis y sin tarjeta.

## Decisión
- Frontend: Next.js con `output: 'export'` (estático) + MUI, como PWA con service worker escrito a mano, en GitHub Pages con GitHub Actions.
- GraphQL: Hasura v2 en Hasura Cloud (plan gratuito); migraciones y metadata desplegadas por workflow.
- Base de datos: Neon Postgres (plan gratuito).
- Backend Hapi en Node 24 (login/JWT, Notificaciones y lógica que no va en Hasura): Render (plan gratuito).
- Mismo layout de repo, comandos, pruebas (vitest, integración contra docker compose) y convenciones que conkora-admin-system.

## Consecuencias
- El frontend no tiene funciones de servidor: todo va del navegador a Hasura o a Hapi.
- Render se duerme sin tráfico: el primer login tarda 30–60 s ("Despertando el servidor…"), y nada programado puede depender de que Hapi esté despierto (ver ADR-0003).
- GitHub Pages gratis exige que el repo sea público: nunca se suben secretos.
