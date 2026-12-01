import Boom from '@hapi/boom';
import type { ServerRoute } from '@hapi/hapi';
import Joi from 'joi';
import { hashPassword } from '../auth/passwords.ts';
import { ADMIN_ROLE, requireRole } from '../auth/tokens.ts';
import { formatPhone, normalizePhone } from '../customers/phone.ts';
import { UnknownPlanError, type CustomerStore, type NewCustomer } from '../customers/store.ts';
import { generateTemporaryPassword } from '../customers/temporary-password.ts';

/**
 * Clientes endpoints that need Hapi (the frontend uses Hasura for everything else):
 *   POST /customers                  → 201 { id, temporaryPassword }
 *   POST /customers/{id}/reset-access → 200 { temporaryPassword }
 * Only the Administrador (role `administrator`). The Contraseña temporal is returned once and only its
 * bcrypt hash is stored; the Cliente must change it on the next login (`must_change_password`).
 */

export interface CreateCustomerPayload {
  name: string;
  phone: string;
  nationalId?: string | null;
  birthDate?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  notes?: string | null;
  usualPlanId?: string | null;
}

/** Optional text: blank or missing → null. */
const optionalText = (max: number, message: string) =>
  Joi.string().trim().max(max).allow('', null).empty('').default(null).error(new Error(message));

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const createCustomerSchema = Joi.object<CreateCustomerPayload>({
  name: Joi.string().trim().min(1).max(200).required().error(new Error('El nombre es obligatorio')),
  phone: Joi.string().max(40).required().error(new Error('El teléfono es obligatorio')),
  nationalId: optionalText(50, 'La cédula no es válida'),
  birthDate: optionalText(10, 'La fecha de nacimiento no es válida'),
  emergencyContactName: optionalText(200, 'El contacto de emergencia no es válido'),
  emergencyContactPhone: optionalText(40, 'El teléfono del contacto de emergencia no es válido'),
  notes: optionalText(2000, 'Las notas son demasiado largas'),
  usualPlanId: Joi.string().guid().allow('', null).empty('').default(null).error(new Error('La Modalidad habitual no es válida')),
});

const customerIdSchema = Joi.string().guid().required();

/**
 * Validates and normalizes the payload of POST /customers (phones to 8 digits, blank optionals to null).
 * Throws 400 with a Spanish message. Runs inside the handler (after `requireRole`), so a request without
 * a valid JWT is always 401, whatever its payload.
 */
export function toNewCustomer(raw: unknown): NewCustomer {
  const { value, error } = createCustomerSchema.validate(raw ?? {}, { stripUnknown: true });
  if (error) throw Boom.badRequest(error.message || 'Datos inválidos');
  const payload = value as CreateCustomerPayload;

  const phone = normalizePhone(payload.phone);
  if (!phone) throw Boom.badRequest('El teléfono debe tener 8 dígitos');

  let emergencyContactPhone: string | null = null;
  if (payload.emergencyContactPhone) {
    emergencyContactPhone = normalizePhone(payload.emergencyContactPhone);
    if (!emergencyContactPhone) throw Boom.badRequest('El teléfono del contacto de emergencia debe tener 8 dígitos');
  }

  const birthDate = payload.birthDate ?? null;
  if (birthDate !== null && !isValidIsoDate(birthDate)) throw Boom.badRequest('La fecha de nacimiento no es válida');

  return {
    name: payload.name,
    phone,
    nationalId: payload.nationalId ?? null,
    birthDate,
    emergencyContactName: payload.emergencyContactName ?? null,
    emergencyContactPhone,
    notes: payload.notes ?? null,
    usualPlanId: payload.usualPlanId ?? null,
  };
}

export function duplicatePhoneMessage(phone: string): string {
  return `Ya existe un Cliente con el teléfono ${formatPhone(phone)}`;
}

export function customerRoutes(deps: { customers: CustomerStore; jwt: { secret: string } }): ServerRoute[] {
  return [
    {
      method: 'POST',
      path: '/customers',
      options: { auth: false },
      handler: async (request, h) => {
        await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, [ADMIN_ROLE]);
        const customer = toNewCustomer(request.payload);
        const temporaryPassword = generateTemporaryPassword();
        let created: { id: string } | null;
        try {
          created = await deps.customers.create(customer, await hashPassword(temporaryPassword));
        } catch (error) {
          if (error instanceof UnknownPlanError) throw Boom.badRequest(error.message);
          throw error;
        }
        if (!created) throw Boom.conflict(duplicatePhoneMessage(customer.phone));
        return h.response({ id: created.id, temporaryPassword }).code(201);
      },
    },
    {
      method: 'POST',
      path: '/customers/{id}/reset-access',
      options: { auth: false },
      handler: async (request) => {
        await requireRole(request.headers.authorization as string | undefined, deps.jwt.secret, [ADMIN_ROLE]);
        const { value: id, error } = customerIdSchema.validate(request.params.id);
        if (error) throw Boom.notFound('Cliente no encontrado');
        const temporaryPassword = generateTemporaryPassword();
        if (!(await deps.customers.resetAccess(id, await hashPassword(temporaryPassword)))) {
          throw Boom.notFound('Cliente no encontrado');
        }
        return { temporaryPassword };
      },
    },
  ];
}
