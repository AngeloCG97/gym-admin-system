-- Modalidad habitual del Cliente: se preselecciona al registrar sus Pagos (T05). Opcional; si se borra la
-- Modalidad, el Cliente queda sin Modalidad habitual.
ALTER TABLE public.customer
    ADD COLUMN usual_plan_id uuid REFERENCES public.plan (id) ON DELETE SET NULL;

CREATE INDEX customer_usual_plan_id_idx ON public.customer (usual_plan_id);
