import { describe, expect, it } from 'vitest';
import { isAppWindow, notificationTarget, pushNotification } from './sw-push.mjs';

const ORIGIN = 'https://angelocg97.github.io';
const BASE = '/gym-admin-system';

describe('pushNotification', () => {
  it('uses the title, body, url and tag sent by Hapi, with the app icon', () => {
    const text = JSON.stringify({ title: 'Tu Pago vence hoy', body: 'Hoy vence', url: '/cliente/notificaciones/', tag: 't1' });
    expect(pushNotification(text, BASE)).toEqual({
      title: 'Tu Pago vence hoy',
      options: {
        body: 'Hoy vence',
        icon: `${BASE}/icons/icon-192.png`,
        badge: `${BASE}/icons/favicon-32.png`,
        tag: 't1',
        data: { url: '/cliente/notificaciones/' },
      },
    });
  });

  it.each([null, '', 'not json', '42', JSON.stringify({ url: 'https://evil.example/' }), JSON.stringify({ url: '//evil' })])(
    'falls back to a generic notification for %j',
    (text) => {
      const { title, options } = pushNotification(text, '');
      expect(title).toBe('Xtreme Center');
      expect(options.data.url).toBe('/cliente/');
      expect(options.icon).toBe('/icons/icon-192.png');
    },
  );

  it('keeps plain text as the body', () => {
    expect(pushNotification('hola', '').options.body).toBe('hola');
  });
});

describe('notificationTarget', () => {
  it('prefixes the basePath', () => {
    expect(notificationTarget('/cliente/notificaciones/', BASE, ORIGIN)).toBe(`${ORIGIN}${BASE}/cliente/notificaciones/`);
    expect(notificationTarget('/cliente/', '', 'http://localhost:3000')).toBe('http://localhost:3000/cliente/');
  });

  it('never leaves the app', () => {
    expect(notificationTarget('https://evil.example/', BASE, ORIGIN)).toBe(`${ORIGIN}${BASE}/cliente/`);
    expect(notificationTarget(undefined, BASE, ORIGIN)).toBe(`${ORIGIN}${BASE}/cliente/`);
  });
});

describe('isAppWindow', () => {
  it('matches windows of the app only', () => {
    expect(isAppWindow(`${ORIGIN}${BASE}/cliente/`, BASE, ORIGIN)).toBe(true);
    expect(isAppWindow(`${ORIGIN}/otro-proyecto/`, BASE, ORIGIN)).toBe(false);
    expect(isAppWindow('https://other.example/gym-admin-system/', BASE, ORIGIN)).toBe(false);
    expect(isAppWindow('nope', BASE, ORIGIN)).toBe(false);
  });
});
