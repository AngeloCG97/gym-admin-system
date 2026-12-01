/** Pure helpers for the Clientes screens (unit tested in customers.test.ts). */
import { formatPhone, normalizePhone } from '@/lib/phone';

/** Columns of `customer` the Administrador reads (never `password_hash`). T05 adds `usual_plan_id`. */
export const CUSTOMER_FIELDS =
  'id name phone must_change_password national_id birth_date emergency_contact_name emergency_contact_phone notes created_at';

export interface Customer {
  id: string;
  name: string;
  /** 8 digits. */
  phone: string;
  must_change_password: boolean;
  national_id: string | null;
  /** ISO date. */
  birth_date: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  notes: string | null;
  created_at: string;
}

/** Escapes `%`, `_` and `\` so user text is matched literally by `_ilike`. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Hasura `where` for the search box: name or cédula contains the text, or the phone contains its digits
 * (so `8888-77` finds `88887777`). Empty = all.
 */
export function customerWhere(search: string): Record<string, unknown> {
  const term = search.trim();
  if (!term) return {};
  const pattern = `%${escapeLike(term)}%`;
  const conditions: Record<string, unknown>[] = [{ name: { _ilike: pattern } }, { national_id: { _ilike: pattern } }];
  const digits = term.replace(/\D/g, '');
  if (digits) conditions.push({ phone: { _like: `%${digits}%` } });
  return { _or: conditions };
}

/** Values of the create/edit form (strings as typed). */
export interface CustomerForm {
  name: string;
  phone: string;
  nationalId: string;
  birthDate: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
}

export function emptyCustomerForm(): CustomerForm {
  return { name: '', phone: '', nationalId: '', birthDate: '', emergencyContactName: '', emergencyContactPhone: '', notes: '' };
}

export function customerToForm(c: Customer): CustomerForm {
  return {
    name: c.name,
    phone: formatPhone(c.phone),
    nationalId: c.national_id ?? '',
    birthDate: c.birth_date ?? '',
    emergencyContactName: c.emergency_contact_name ?? '',
    emergencyContactPhone: c.emergency_contact_phone ? formatPhone(c.emergency_contact_phone) : '',
    notes: c.notes ?? '',
  };
}

export type CustomerFormErrors = Partial<Record<keyof CustomerForm, string>>;

/** Validation messages per field (empty object = valid). `today` is ISO, to reject birth dates in the future. */
export function validateCustomerForm(form: CustomerForm, today: string): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  if (!form.name.trim()) errors.name = 'Requerido';
  if (!form.phone.trim()) errors.phone = 'Requerido';
  else if (!normalizePhone(form.phone)) errors.phone = 'Debe tener 8 dígitos';
  if (form.emergencyContactPhone.trim() && !normalizePhone(form.emergencyContactPhone)) {
    errors.emergencyContactPhone = 'Debe tener 8 dígitos';
  }
  if (form.birthDate && form.birthDate > today) errors.birthDate = 'No puede ser una fecha futura';
  return errors;
}

const blankToNull = (value: string) => value.trim() || null;

/** Payload of Hapi's `POST /customers` (camelCase; Hapi normalizes the phones again). Call after validating. */
export function toCreatePayload(form: CustomerForm) {
  return {
    name: form.name.trim(),
    phone: normalizePhone(form.phone) ?? form.phone.trim(),
    nationalId: blankToNull(form.nationalId),
    birthDate: form.birthDate || null,
    emergencyContactName: blankToNull(form.emergencyContactName),
    emergencyContactPhone: blankToNull(form.emergencyContactPhone) && normalizePhone(form.emergencyContactPhone),
    notes: blankToNull(form.notes),
  };
}

/** Hasura `customer_set_input` for editing (no password columns: those only change through Hapi). */
export function toUpdateSet(form: CustomerForm) {
  const payload = toCreatePayload(form);
  return {
    name: payload.name,
    phone: payload.phone,
    national_id: payload.nationalId,
    birth_date: payload.birthDate,
    emergency_contact_name: payload.emergencyContactName,
    emergency_contact_phone: payload.emergencyContactPhone,
    notes: payload.notes,
  };
}

/** True when a Hasura error is the unique phone constraint (editing a Cliente with a taken phone). */
export function isDuplicatePhoneError(error: { code?: string; message: string }): boolean {
  return error.code === 'constraint-violation' && error.message.includes('customer_phone_key');
}

/** WhatsApp message that hands the Contraseña temporal to the Cliente. */
export function temporaryPasswordMessage({
  name,
  phone,
  password,
  appUrl,
}: {
  name: string;
  phone: string;
  password: string;
  appUrl: string;
}): string {
  const firstName = name.trim().split(/\s+/)[0] ?? '';
  return [
    `Hola ${firstName}, este es tu acceso a Xtreme Center:`,
    `${appUrl}`,
    `Teléfono: ${formatPhone(phone)}`,
    `Contraseña temporal: ${password}`,
    'Al entrar por primera vez vas a elegir tu propia contraseña.',
  ].join('\n');
}
