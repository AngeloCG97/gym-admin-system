# 0001 — Una instalación por Gimnasio

## Estado
Aceptado — 2026-12-01

## Contexto
El sistema puede ofrecerse a más de un gimnasio. Las alternativas eran: un despliegue independiente por gimnasio, un gimnasio con varias sedes, o una sola instalación multi-gimnasio (cada tabla con `gym_id` y permisos de Hasura filtrados por él).

## Decisión
Cada instalación atiende a un solo Gimnasio, sin sedes. Si otro gimnasio quiere el sistema, se le hace un despliegue propio (su repo o fork, su base de datos, su Hasura y su Hapi), igual que conkora-admin-system.

## Consecuencias
- Las tablas no llevan `gym_id` y los permisos no filtran por gimnasio: todos los administradores ven todo.
- Cada gimnasio nuevo implica repetir la guía de despliegue (cuentas y secretos propios en cada proveedor).
- Pasar a multi-gimnasio después exige una migración en todas las tablas y en todos los permisos.
