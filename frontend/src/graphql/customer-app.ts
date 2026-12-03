/**
 * GraphQL documents of the Cliente's app (`/cliente/…`, role `customer`). They take no Cliente id: Hasura's
 * `customer` permissions (X-Hasura-User-Id) limit every table to the logged-in Cliente, so the same text can't
 * read another Cliente's data. tests/hasura/customer-app.test.ts runs these exact documents with JWTs of two
 * Clientes, so this file has no imports (the integration tests import it outside Next's `@/` alias).
 * Result types and pure helpers: `src/app/cliente/cliente.ts`.
 */

/** Inicio: Estado de pago, Modalidad habitual, Hoy en el Gimnasio (Horario and Clases of `$today`), Rutina activa. */
export const CUSTOMER_HOME_QUERY = `query CustomerHome($today: date!) {
  customer {
    id name
    usual_plan { id name days price }
    payment_status { due_on days_left status }
  }
  opening_hours_on(args: { day: $today }, order_by: [{ opens_at: asc }]) {
    day weekday opens_at closes_at special_day_id special_day_name is_closed
  }
  class_occurrences(args: { from_day: $today, to_day: $today }, order_by: [{ starts_at: asc }, { name: asc }]) {
    day weekday class_id class_schedule_id name instructor starts_at ends_at status cancellation reason outside_opening_hours
  }
  routine(where: { archived_at: { _is_null: true } }) { id name }
}`;

/** Mi Rutina: the visible Rutinas (active + 2 previous), newest first, with Días and Ejercicios. */
export const CUSTOMER_ROUTINES_QUERY = `query CustomerVisibleRoutines {
  routine(order_by: { customer_visible: { rank: asc } }) {
    id name notes archived_at created_at
    days(order_by: [{ position: asc }]) {
      id position name
      exercises(order_by: [{ position: asc }]) { id position name sets reps load rest notes }
    }
  }
}`;

/**
 * Horarios: Horario of each date from `$from` to `$to` (the week + the next Horarios especiales) and the Clases
 * from `$from` to `$classesTo`.
 */
export const CUSTOMER_SCHEDULE_QUERY = `query CustomerSchedule($from: date!, $to: date!, $classesTo: date!) {
  opening_hours_between(args: { from_day: $from, to_day: $to }, order_by: [{ day: asc }, { opens_at: asc }]) {
    day weekday opens_at closes_at special_day_id special_day_name is_closed
  }
  class_occurrences(args: { from_day: $from, to_day: $classesTo }, order_by: [{ day: asc }, { starts_at: asc }, { name: asc }]) {
    day weekday class_id class_schedule_id name instructor starts_at ends_at status cancellation reason outside_opening_hours
  }
}`;

/** Mis Pagos: newest first (same Fecha de pago → the later one in the Vencimiento chain first). */
export const CUSTOMER_PAYMENTS_QUERY = `query CustomerOwnPayments {
  payment(order_by: [{ paid_on: desc }, { due_on: desc }]) {
    id paid_on days amount starts_on due_on plan { name }
  }
}`;
