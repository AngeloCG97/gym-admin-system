-- Ingreso del mes (CONTEXT.md): suma de los montos de los Pagos cuya Fecha de pago cae en ese mes calendario,
-- lo que entró a caja, aunque el Pago cubra días del mes siguiente. Suma `payment.amount` (el monto realmente
-- cobrado, con descuentos), no el precio actual de la Modalidad. Un mes sin Pagos no tiene fila (la UI muestra ₡0).
-- Solo lectura para el Administrador; el Cliente no ve ninguna de las dos vistas.

-- Ingreso por mes: month = primer día del mes de paid_on.
CREATE VIEW public.monthly_income AS
SELECT date_trunc('month', p.paid_on)::date                  AS month,
       count(*)::integer                                     AS payment_count,
       round(COALESCE(sum(p.amount), 0), 2)::numeric(12, 2)  AS total
FROM public.payment p
GROUP BY 1;

COMMENT ON VIEW public.monthly_income IS 'Ingreso del mes: Pagos por mes de su Fecha de pago (month = primer día).';

-- Ingreso por mes y Modalidad (plan_name = nombre actual de la Modalidad).
CREATE VIEW public.monthly_income_by_plan AS
SELECT date_trunc('month', p.paid_on)::date                  AS month,
       p.plan_id,
       pl.name                                               AS plan_name,
       count(*)::integer                                     AS payment_count,
       round(COALESCE(sum(p.amount), 0), 2)::numeric(12, 2)  AS total
FROM public.payment p
JOIN public.plan pl ON pl.id = p.plan_id
GROUP BY 1, p.plan_id, pl.name;

COMMENT ON VIEW public.monthly_income_by_plan IS 'Ingreso del mes por Modalidad (month = primer día).';
