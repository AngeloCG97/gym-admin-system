-- Pago (CONTEXT.md): dinero que un Cliente entrega por una Modalidad. Guarda copia de los días y el monto,
-- para que editar la Modalidad no cambie los Pagos ya hechos. No se edita: si se registró mal, se borra y se
-- registra de nuevo. Ningún rol tiene insert/update/delete: se escribe solo con register_payment y
-- remove_payment, que mantienen la cadena de Vencimientos de cada Cliente.
--
-- Regla del Vencimiento (docs/plan.md): los Pagos de un Cliente forman una cadena ordenada por
-- (paid_on, created_at, id). Para cada Pago, starts_on = greatest(paid_on, due_on del Pago anterior)
-- (el primero: starts_on = paid_on) y due_on = starts_on + days. `due_on` es el Vencimiento: el primer día
-- que ya no está cubierto. Registrar un Pago con Fecha de pago anterior a otros, o borrar uno, recalcula la
-- cadena completa del Cliente (recalculate_payment_chain).
CREATE TABLE public.payment (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid          NOT NULL REFERENCES public.customer (id) ON DELETE RESTRICT,
    plan_id     uuid          NOT NULL REFERENCES public.plan (id) ON DELETE RESTRICT,
    -- Fecha de pago (Costa Rica).
    paid_on     date          NOT NULL,
    -- Copia de plan.days al registrar.
    days        integer       NOT NULL CHECK (days > 0),
    -- Monto en colones: el precio de la Modalidad, ajustable en este Pago (descuento, promoción).
    amount      numeric(12,2) NOT NULL CHECK (amount >= 0),
    starts_on   date          NOT NULL,
    -- Vencimiento después de este Pago.
    due_on      date          NOT NULL,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT payment_starts_on_check CHECK (starts_on >= paid_on),
    CONSTRAINT payment_due_on_check CHECK (due_on = starts_on + days)
);

CREATE INDEX payment_customer_chain_idx ON public.payment (customer_id, paid_on, created_at, id);
CREATE INDEX payment_plan_id_idx ON public.payment (plan_id);
CREATE INDEX payment_paid_on_idx ON public.payment (paid_on);

COMMENT ON TABLE public.payment IS 'Pago de un Cliente por una Modalidad (se registra con register_payment).';

-- Bloqueo por Cliente: toda función que toque la cadena de Pagos de un Cliente lo toma primero.
CREATE FUNCTION public.lock_payment_chain(p_customer_id uuid) RETURNS void
LANGUAGE sql VOLATILE AS $$
    SELECT pg_advisory_xact_lock(hashtextextended('payment_chain:' || p_customer_id::text, 0));
$$;

-- Recalcula starts_on/due_on de todos los Pagos del Cliente en orden (paid_on, created_at, id).
-- Llamar con el bloqueo de la cadena tomado (lock_payment_chain).
CREATE FUNCTION public.recalculate_payment_chain(p_customer_id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    r         record;
    prev_due  date := NULL;
    new_start date;
BEGIN
    FOR r IN
        SELECT p.id, p.paid_on, p.days, p.starts_on, p.due_on
        FROM public.payment p
        WHERE p.customer_id = p_customer_id
        ORDER BY p.paid_on, p.created_at, p.id
    LOOP
        -- greatest() ignores NULL: the first Pago starts on its Fecha de pago.
        new_start := greatest(r.paid_on, prev_due);
        prev_due := new_start + r.days;
        IF r.starts_on IS DISTINCT FROM new_start OR r.due_on IS DISTINCT FROM prev_due THEN
            UPDATE public.payment SET starts_on = new_start, due_on = prev_due WHERE id = r.id;
        END IF;
    END LOOP;
END;
$$;

-- "Registrar Pago" (mutation de Hasura para `administrator`). `paid_on` NULL = hoy en Costa Rica;
-- `amount` NULL = precio actual de la Modalidad. Copia `days` de la Modalidad.
CREATE FUNCTION public.register_payment(
    customer_id uuid,
    plan_id     uuid,
    paid_on     date DEFAULT NULL,
    amount      numeric DEFAULT NULL
) RETURNS SETOF public.payment
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    v_today   date := (now() AT TIME ZONE 'America/Costa_Rica')::date;
    v_paid_on date := coalesce(register_payment.paid_on, v_today);
    v_plan    public.plan;
    v_amount  numeric;
    v_id      uuid;
BEGIN
    IF register_payment.customer_id IS NULL THEN
        RAISE EXCEPTION 'Elija el Cliente' USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF register_payment.plan_id IS NULL THEN
        RAISE EXCEPTION 'Elija la Modalidad' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    PERFORM public.lock_payment_chain(register_payment.customer_id);

    PERFORM 1 FROM public.customer c WHERE c.id = register_payment.customer_id FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El Cliente no existe' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    SELECT * INTO v_plan FROM public.plan pl WHERE pl.id = register_payment.plan_id FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La Modalidad no existe' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF v_paid_on > v_today THEN
        RAISE EXCEPTION 'La Fecha de pago no puede ser posterior a hoy' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_amount := coalesce(register_payment.amount, v_plan.price);
    IF v_amount < 0 OR v_amount <> round(v_amount, 2) OR v_amount >= 10000000000 THEN
        RAISE EXCEPTION 'El monto no es válido' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    -- clock_timestamp(): two Pagos registered in the same transaction with the same Fecha de pago keep
    -- their registration order in the chain.
    INSERT INTO public.payment (customer_id, plan_id, paid_on, days, amount, starts_on, due_on, created_at)
    VALUES (register_payment.customer_id, v_plan.id, v_paid_on, v_plan.days, v_amount,
            v_paid_on, v_paid_on + v_plan.days, clock_timestamp())
    RETURNING id INTO v_id;

    PERFORM public.recalculate_payment_chain(register_payment.customer_id);

    RETURN QUERY SELECT * FROM public.payment p WHERE p.id = v_id;
END;
$$;

-- Borrar un Pago (mutation de Hasura para `administrator`): recalcula el Vencimiento con los Pagos que
-- quedan. Devuelve el Pago borrado.
CREATE FUNCTION public.remove_payment(payment_id uuid) RETURNS SETOF public.payment
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    v_customer_id uuid;
    v_deleted     public.payment;
BEGIN
    SELECT p.customer_id INTO v_customer_id FROM public.payment p WHERE p.id = remove_payment.payment_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El Pago no existe' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    PERFORM public.lock_payment_chain(v_customer_id);

    DELETE FROM public.payment p WHERE p.id = remove_payment.payment_id RETURNING * INTO v_deleted;
    IF NOT FOUND THEN
        -- Deleted by someone else while this call waited for the lock.
        RAISE EXCEPTION 'El Pago no existe' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    PERFORM public.recalculate_payment_chain(v_customer_id);

    RETURN NEXT v_deleted;
END;
$$;
