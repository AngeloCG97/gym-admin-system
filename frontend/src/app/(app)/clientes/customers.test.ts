import { describe, expect, it } from 'vitest';
import {
  customerToForm,
  customerWhere,
  emptyCustomerForm,
  escapeLike,
  isDuplicatePhoneError,
  temporaryPasswordMessage,
  toCreatePayload,
  toUpdateSet,
  validateCustomerForm,
  type Customer,
} from './customers';

describe('customerWhere', () => {
  it('returns no filter for blank search', () => {
    expect(customerWhere('')).toEqual({});
    expect(customerWhere('   ')).toEqual({});
  });

  it('matches name or cédula (no phone condition without digits)', () => {
    expect(customerWhere(' ana ')).toEqual({
      _or: [{ name: { _ilike: '%ana%' } }, { national_id: { _ilike: '%ana%' } }],
    });
  });

  it('matches the phone by its digits', () => {
    expect(customerWhere('8888-77')).toEqual({
      _or: [{ name: { _ilike: '%8888-77%' } }, { national_id: { _ilike: '%8888-77%' } }, { phone: { _like: '%888877%' } }],
    });
  });

  it('escapes LIKE wildcards', () => {
    expect(escapeLike('50%_a\\')).toBe('50\\%\\_a\\\\');
    expect(customerWhere('a_b')).toMatchObject({ _or: [{ name: { _ilike: '%a\\_b%' } }, {}] });
  });
});

const TODAY = '2026-12-01';

function form(overrides: Partial<ReturnType<typeof emptyCustomerForm>> = {}) {
  return { ...emptyCustomerForm(), name: 'Ana Soto', phone: '8888 7777', ...overrides };
}

describe('validateCustomerForm', () => {
  it('accepts a name and a valid phone', () => {
    expect(validateCustomerForm(form(), TODAY)).toEqual({});
  });

  it('requires name and phone', () => {
    expect(validateCustomerForm(emptyCustomerForm(), TODAY)).toEqual({ name: 'Requerido', phone: 'Requerido' });
  });

  it('rejects phones without 8 digits and future birth dates', () => {
    expect(validateCustomerForm(form({ phone: '8888-777', emergencyContactPhone: '12', birthDate: '2026-12-02' }), TODAY)).toEqual({
      phone: 'Debe tener 8 dígitos',
      emergencyContactPhone: 'Debe tener 8 dígitos',
      birthDate: 'No puede ser una fecha futura',
    });
    expect(validateCustomerForm(form({ birthDate: TODAY }), TODAY)).toEqual({});
  });
});

describe('toCreatePayload / toUpdateSet', () => {
  const filled = form({
    name: ' Ana Soto ',
    nationalId: ' 1-1111-1111 ',
    birthDate: '1990-05-31',
    emergencyContactName: 'Luis',
    emergencyContactPhone: '7000-1234',
    notes: '  ',
  });

  it('normalizes phones and turns blanks into null', () => {
    expect(toCreatePayload(filled)).toEqual({
      name: 'Ana Soto',
      phone: '88887777',
      nationalId: '1-1111-1111',
      birthDate: '1990-05-31',
      emergencyContactName: 'Luis',
      emergencyContactPhone: '70001234',
      notes: null,
    });
    expect(toCreatePayload(form())).toMatchObject({ birthDate: null, emergencyContactPhone: null });
  });

  it('builds the Hasura _set with snake_case columns and no password columns', () => {
    expect(toUpdateSet(filled)).toEqual({
      name: 'Ana Soto',
      phone: '88887777',
      national_id: '1-1111-1111',
      birth_date: '1990-05-31',
      emergency_contact_name: 'Luis',
      emergency_contact_phone: '70001234',
      notes: null,
    });
  });

  it('round-trips a Cliente through the form', () => {
    const customer: Customer = {
      id: 'x',
      name: 'Ana',
      phone: '88887777',
      must_change_password: true,
      national_id: null,
      birth_date: '1990-05-31',
      emergency_contact_name: null,
      emergency_contact_phone: '70001234',
      notes: 'Rodilla',
      created_at: '2026-01-01T00:00:00Z',
    };
    expect(customerToForm(customer)).toEqual({
      name: 'Ana',
      phone: '8888-7777',
      nationalId: '',
      birthDate: '1990-05-31',
      emergencyContactName: '',
      emergencyContactPhone: '7000-1234',
      notes: 'Rodilla',
    });
    expect(toUpdateSet(customerToForm(customer))).toMatchObject({ phone: '88887777', emergency_contact_phone: '70001234' });
  });
});

describe('isDuplicatePhoneError', () => {
  it('recognizes the unique phone constraint', () => {
    const message = 'Uniqueness violation. duplicate key value violates unique constraint "customer_phone_key"';
    expect(isDuplicatePhoneError({ code: 'constraint-violation', message })).toBe(true);
    expect(isDuplicatePhoneError({ code: 'constraint-violation', message: 'other' })).toBe(false);
    expect(isDuplicatePhoneError({ code: 'validation-failed', message })).toBe(false);
  });
});

describe('temporaryPasswordMessage', () => {
  it('includes the link, the phone and the Contraseña temporal', () => {
    expect(
      temporaryPasswordMessage({ name: ' Ana Soto', phone: '88887777', password: 'abc234', appUrl: 'https://x.test/app/' }),
    ).toBe(
      'Hola Ana, este es tu acceso a Xtreme Center:\nhttps://x.test/app/\nTeléfono: 8888-7777\nContraseña temporal: abc234\n' +
        'Al entrar por primera vez vas a elegir tu propia contraseña.',
    );
  });
});
