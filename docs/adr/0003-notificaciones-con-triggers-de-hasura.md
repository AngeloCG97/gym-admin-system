# 0003 — Notificaciones push programadas con triggers de Hasura Cloud

## Estado
Aceptado — 2026-12-01. Comprobado el 2026-12-02 (T13): la página de precios de Hasura v2 (https://hasura.io/pricing/v2) lista "Event triggers & scheduled triggers" entre las funciones del plan Free, con límites de 3M requests/mes, 100 MB de data passthrough/mes y 60 s por request; no publica límites propios de los triggers.

## Contexto
Las Notificaciones salen a horas fijas (8:00 y 18:00, Costa Rica) y algunas en el momento. Hapi corre en Render gratis, que se duerme tras 15 minutos sin tráfico, así que no puede programarse a sí mismo. Alternativas: cron triggers de Hasura Cloud, un workflow programado de GitHub Actions o un servicio externo como cron-job.org.

## Decisión
- Hasura Cloud llama a Hapi: **cron triggers** a las 14:00 y 00:00 UTC (8:00 y 18:00 en Costa Rica) y **event triggers** al registrar una Clase cancelada o un Horario especial. Se versionan en `hasura/metadata` y los despliega el workflow existente.
- Hapi valida un secreto compartido (`CRON_SECRET`) en un header y responde con reintentos seguros: la primera llamada despierta a Render y los reintentos del trigger completan el envío.
- Web Push estándar con llaves VAPID y la librería `web-push` en Hapi. El service worker de la PWA maneja `push` y `notificationclick`.
- Cada Notificación se guarda en una tabla, que es a la vez el historial del Cliente y la garantía de que no se envía dos veces (única por Cliente, tipo y fecha de referencia).

## Consecuencias
- No se suma ningún proveedor. Los secretos nuevos son `CRON_SECRET` (Hasura Cloud y Render) y las llaves VAPID (la pública en el frontend y la privada en Render).
- GitHub Actions se descartó porque retrasa los `schedule` y los desactiva tras 60 días sin actividad en el repo.
- Si el plan gratuito de Hasura Cloud deja de incluir triggers, la alternativa es cron-job.org llamando al mismo endpoint de Hapi (`POST /jobs/notifications` con `X-Cron-Secret` y `{"slot":"morning"|"evening"}`; pasos en `docs/despliegue.md` → Problemas comunes). Sin event triggers, lo registrado después de las 18:00 para el día siguiente no saldría en el momento. Riesgo a vigilar: Hasura presenta los planes v2 como "legacy" (su producto nuevo es DDN), así que el plan gratuito v2 podría cambiar.
- En iPhone el push solo llega si el Cliente instaló la PWA en la pantalla de inicio (iOS 16.4+); el historial dentro de la app cubre a quien no la instale.
