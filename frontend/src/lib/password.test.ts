import { describe, expect, it } from 'vitest';
import { passwordErrors } from './password';

describe('passwordErrors', () => {
  const valid = { currentPassword: 'abc234', newPassword: 'mi-clave', confirmPassword: 'mi-clave' };

  it('accepts any new password of 6 or more characters that matches its confirmation', () => {
    expect(passwordErrors(valid)).toEqual({});
    expect(passwordErrors({ ...valid, newPassword: '123456', confirmPassword: '123456' })).toEqual({});
  });

  it('requires the current password', () => {
    expect(passwordErrors({ ...valid, currentPassword: '' })).toEqual({ currentPassword: 'Escribe tu contraseña actual' });
  });

  it('rejects fewer than 6 characters', () => {
    expect(passwordErrors({ ...valid, newPassword: '12345', confirmPassword: '12345' })).toEqual({
      newPassword: 'Debe tener al menos 6 caracteres',
    });
  });

  it('rejects a confirmation that does not match', () => {
    expect(passwordErrors({ ...valid, confirmPassword: 'mi-clav' })).toEqual({
      confirmPassword: 'Las contraseñas no coinciden',
    });
  });
});
