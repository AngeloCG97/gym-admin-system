# gym-admin-system

## Agent skills

### Issue tracker

Los issues se gestionan en GitHub Issues (AngeloCG97/gym-admin-system) con el CLI `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Se usan los nombres por defecto: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Un solo contexto: `CONTEXT.md` y `docs/adr/` en la raíz. See `docs/agents/domain.md`.

### Plan

Las tareas (T01…T14), sus dependencias y las reglas comunes están en `docs/plan.md`.

### Code conventions

Layout, commands (`npm run check`, `npm test`) and how to add tables, Hasura permissions (roles `administrator` and `customer`; never `admin`), SQL views and functions, endpoints and pages: `docs/agents/conventions.md`.
