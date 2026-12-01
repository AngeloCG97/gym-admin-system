'use client';

import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import Button from '@mui/material/Button';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { RoutineEditor } from '../RoutineEditor';

/** Editor of a Plantilla de rutina: /rutinas/detalle/?id=<uuid>. */
function TemplateRoute() {
  const id = useSearchParams().get('id');
  return (
    <>
      <PageHeader title="Plantilla de rutina" />
      <Button component={Link} href="/rutinas/" startIcon={<ArrowBackIcon />} sx={{ mb: 2, mt: -2 }}>
        Rutinas
      </Button>
      {id ? <RoutineEditor routineId={id} /> : null}
    </>
  );
}

export default function RoutineTemplatePage() {
  return (
    <Suspense fallback={<Loading />}>
      <TemplateRoute />
    </Suspense>
  );
}
