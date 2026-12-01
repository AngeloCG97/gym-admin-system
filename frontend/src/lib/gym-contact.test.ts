import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchGymWhatsapp, forgotPasswordUrl } from './gym-contact';

describe('forgotPasswordUrl', () => {
  it('opens WhatsApp with the Gimnasio and a prefilled message', () => {
    const url = new URL(forgotPasswordUrl('8811-2233'));
    expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/50688112233');
    expect(url.searchParams.get('text')).toBe(
      'Hola, olvidé mi contraseña de la app de Xtreme Center. ¿Me pueden restablecer el acceso?',
    );
  });

  it('adds the phone the Cliente typed', () => {
    const url = new URL(forgotPasswordUrl('88112233', '+506 7000 1234'));
    expect(url.searchParams.get('text')).toMatch(/ Mi teléfono es 7000-1234\.$/);
  });

  it('ignores a username that is not a phone', () => {
    expect(new URL(forgotPasswordUrl('88112233', 'admin')).searchParams.get('text')).not.toContain('teléfono');
  });
});

describe('fetchGymWhatsapp', () => {
  afterEach(() => vi.unstubAllGlobals());

  const respond = (body: object, status = 200) =>
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));

  it('returns the configured number', async () => {
    respond({ whatsapp: '88112233' });
    await expect(fetchGymWhatsapp()).resolves.toBe('88112233');
  });

  it('returns null when not configured, on errors or without connection', async () => {
    respond({ whatsapp: null });
    await expect(fetchGymWhatsapp()).resolves.toBeNull();
    respond({ message: 'x' }, 500);
    await expect(fetchGymWhatsapp()).resolves.toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(fetchGymWhatsapp()).resolves.toBeNull();
  });
});
