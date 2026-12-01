import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiPost } from './api';
import { saveSession } from './session';

function fakeJwt(exp: number): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode({ exp })}.signature`;
}

function respondWith(body: object, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('apiPost', () => {
  const assign = vi.fn();

  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal('window', { location: { pathname: '/clientes/', assign } });
    assign.mockReset();
    saveSession({ token: fakeJwt(Date.now() / 1000 + 3600), expiresAt: '', role: 'administrator' });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('posts JSON with the JWT and returns the answer', async () => {
    const fetchMock = respondWith({ id: 'x', temporaryPassword: 'abc234' }, 201);
    await expect(apiPost('/customers', { name: 'Ana' })).resolves.toEqual({ id: 'x', temporaryPassword: 'abc234' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://localhost:4000/customers');
    expect(init.method).toBe('POST');
    expect(init.headers.authorization).toMatch(/^Bearer /);
    expect(JSON.parse(init.body)).toEqual({ name: 'Ana' });
  });

  it("throws Hapi's message for a 4xx", async () => {
    respondWith({ statusCode: 409, message: 'Ya existe un Cliente con el teléfono 8888-7777' }, 409);
    const error = (await apiPost('/customers').catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.message).toBe('Ya existe un Cliente con el teléfono 8888-7777');
    expect(assign).not.toHaveBeenCalled();
  });

  it('throws a generic message for a 5xx', async () => {
    respondWith({ message: 'An internal server error occurred' }, 500);
    await expect(apiPost('/customers')).rejects.toThrow('Ocurrió un error en el servidor. Intenta de nuevo.');
  });

  it('redirects to login on 401', async () => {
    respondWith({ message: 'Sesión inválida o expirada' }, 401);
    await expect(apiPost('/customers')).rejects.toMatchObject({ status: 401 });
    expect(assign).toHaveBeenCalledWith('/login/');
  });

  it('redirects to login without calling the API when there is no session', async () => {
    localStorage.removeItem('xtreme.session');
    const fetchMock = respondWith({});
    await expect(apiPost('/customers')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith('/login/');
  });
});
