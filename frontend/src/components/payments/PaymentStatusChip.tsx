import Chip from '@mui/material/Chip';
import { paymentStatusColor, paymentStatusText, type PaymentStatusInfo } from '@/lib/payments';

/**
 * Estado de pago of a Cliente: "Faltan N días" (verde), "Faltan 2 días" / "Vence mañana" / "Vence hoy"
 * (naranja), "Vencido hace N días" (rojo), "Sin pagos" (gris). Pass `customer.payment_status`.
 */
export function PaymentStatusChip({
  status,
  size = 'small',
}: {
  status: Pick<PaymentStatusInfo, 'status' | 'days_left'> | null | undefined;
  size?: 'small' | 'medium';
}) {
  const info = status ?? { status: 'no_payments' as const, days_left: null };
  return <Chip size={size} color={paymentStatusColor(info.status)} label={paymentStatusText(info)} />;
}
