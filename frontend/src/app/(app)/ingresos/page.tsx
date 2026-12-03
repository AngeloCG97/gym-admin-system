'use client';

import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { incomeQueryKey, MONTH_INCOME_QUERY, type MonthIncomeData } from '@/graphql/income';
import { formatDate } from '@/lib/dates';
import { gqlRequest } from '@/lib/graphql';
import { formatColones } from '@/lib/money';
import {
  addMonths,
  compareIncome,
  currentMonth,
  formatPercent,
  incomeOf,
  monthFromParam,
  monthLabel,
  monthParam,
  monthRange,
  paymentCountText,
} from './income';

export default function IncomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Income />
    </Suspense>
  );
}

function Income() {
  const router = useRouter();
  const current = currentMonth();
  const month = monthFromParam(useSearchParams().get('mes'), current);
  const previous = addMonths(month, -1);

  const { data, isPending, isError, isPlaceholderData } = useQuery({
    queryKey: incomeQueryKey(month),
    queryFn: () =>
      gqlRequest<MonthIncomeData>(MONTH_INCOME_QUERY, { month, previous, ...monthRange(month) }),
    placeholderData: keepPreviousData,
  });

  const goTo = (target: string) =>
    router.replace(target === current ? '/ingresos/' : `/ingresos/?mes=${monthParam(target)}`, { scroll: false });

  return (
    <>
      <PageHeader title="Ingresos" />

      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <IconButton aria-label="Mes anterior" onClick={() => goTo(previous)}>
          <ChevronLeftIcon />
        </IconButton>
        <Typography variant="h6" component="h2" sx={{ textAlign: 'center' }}>
          {monthLabel(month)}
        </Typography>
        <IconButton aria-label="Mes siguiente" disabled={month >= current} onClick={() => goTo(addMonths(month, 1))}>
          <ChevronRightIcon />
        </IconButton>
      </Stack>

      {isPending ? (
        <Loading />
      ) : isError ? (
        <Alert severity="error">No se pudo cargar el Ingreso del mes.</Alert>
      ) : (
        <Stack spacing={3} sx={{ opacity: isPlaceholderData ? 0.6 : 1, transition: 'opacity 0.2s' }}>
          <MonthSummary data={data} month={month} previous={previous} />
          <PlanBreakdown rows={data.monthly_income_by_plan} total={incomeOf(data.monthly_income, month).total} />
          <MonthPayments payments={data.payment} />
        </Stack>
      )}
    </>
  );
}

function MonthSummary({ data, month, previous }: { data: MonthIncomeData; month: string; previous: string }) {
  const income = incomeOf(data.monthly_income, month);
  const before = incomeOf(data.monthly_income, previous);
  const comparison = compareIncome(income.total, before.total);
  const color = comparison.trend === 'up' ? 'success.main' : comparison.trend === 'down' ? 'error.main' : 'text.secondary';
  const sign = comparison.difference > 0 ? '+' : '';

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="body2" color="text.secondary">
          Ingreso del mes
        </Typography>
        <Typography component="p" sx={{ fontWeight: 700, fontSize: { xs: '2.4rem', sm: '3rem' }, lineHeight: 1.2 }}>
          {formatColones(income.total)}
        </Typography>
        <Typography color="text.secondary">{paymentCountText(income.payment_count)}</Typography>

        <Box sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: 'divider' }}>
          <Typography variant="body2" color="text.secondary">
            {monthLabel(previous)}: {formatColones(before.total)}
          </Typography>
          <Typography sx={{ color, fontWeight: 600 }}>
            {comparison.trend === 'same'
              ? 'Igual que el mes anterior'
              : `${sign}${formatColones(comparison.difference)}${
                  comparison.percent === null ? '' : ` (${formatPercent(comparison.percent)})`
                } respecto al mes anterior`}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}

function PlanBreakdown({ rows, total }: { rows: MonthIncomeData['monthly_income_by_plan']; total: number }) {
  return (
    <section>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Por Modalidad
      </Typography>
      {rows.length === 0 ? (
        <Typography color="text.secondary">Sin Pagos este mes.</Typography>
      ) : (
        <Card variant="outlined">
          <CardContent>
            <Stack spacing={2}>
              {rows.map((row) => (
                <div key={row.plan_id}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
                    <Typography sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{row.plan_name}</Typography>
                    <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatColones(row.total)}</Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {paymentCountText(row.payment_count)}
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={total > 0 ? (row.total / total) * 100 : 0}
                    aria-label={`Parte del Ingreso del mes de ${row.plan_name}`}
                    sx={{ mt: 0.5, height: 6, borderRadius: 3 }}
                  />
                </div>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}
    </section>
  );
}

function MonthPayments({ payments }: { payments: MonthIncomeData['payment'] }) {
  return (
    <section>
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Pagos del mes
      </Typography>
      {payments.length === 0 ? (
        <Typography color="text.secondary">No hay Pagos con Fecha de pago en este mes.</Typography>
      ) : (
        <Stack spacing={1.5}>
          {payments.map((p) => (
            <Card key={p.id} variant="outlined">
              <CardActionArea component={Link} href={`/clientes/detalle/?id=${p.customer.id}`}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{p.customer.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {formatDate(p.paid_on)} · {p.plan.name}
                    </Typography>
                  </Stack>
                  <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatColones(p.amount)}</Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          ))}
        </Stack>
      )}
    </section>
  );
}
