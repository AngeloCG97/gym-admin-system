import { describe, expect, it } from 'vitest';
import { isIos, pushCardState, pushSupport, urlBase64ToUint8Array, type BrowserFeatures } from './push';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.4 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';

describe('urlBase64ToUint8Array', () => {
  it('decodes base64url without padding', () => {
    expect([...urlBase64ToUint8Array('-_8')]).toEqual([0xfb, 0xff]);
    expect([...urlBase64ToUint8Array('AQID')]).toEqual([1, 2, 3]);
    expect([...urlBase64ToUint8Array('AQ')]).toEqual([1]);
  });

  it('decodes a VAPID public key to 65 bytes starting with 0x04', () => {
    const key = urlBase64ToUint8Array('BI-aJb_60pzg6ztSqWBiy_V3WSRNgUR7WSjNawGs6OGaqHrAyLFmDTo9askwvW8kcyCplCQkS4FtXDXwk-g9zbs');
    expect(key).toHaveLength(65);
    expect(key[0]).toBe(4);
  });
});

describe('isIos', () => {
  it('detects iPhone and iPadOS posing as a Mac', () => {
    expect(isIos(IPHONE)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 5)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 0)).toBe(false);
    expect(isIos(ANDROID, 5)).toBe(false);
  });
});

const features = (over: Partial<BrowserFeatures> = {}): BrowserFeatures => ({
  userAgent: ANDROID,
  maxTouchPoints: 5,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  ...over,
});

describe('pushSupport', () => {
  it('is supported on Android Chrome, even without installing', () => {
    expect(pushSupport(features())).toBe('supported');
  });

  it('asks to install on iPhone in Safari, also when Safari lacks PushManager', () => {
    expect(pushSupport(features({ userAgent: IPHONE }))).toBe('ios-install');
    expect(pushSupport(features({ userAgent: IPHONE, hasPushManager: false }))).toBe('ios-install');
  });

  it('is supported on iPhone opened from the home screen', () => {
    expect(pushSupport(features({ userAgent: IPHONE, standalone: true }))).toBe('supported');
  });

  it('is unsupported without the APIs', () => {
    expect(pushSupport(features({ hasPushManager: false }))).toBe('unsupported');
    expect(pushSupport(features({ userAgent: IPHONE, standalone: true, hasNotification: false }))).toBe('unsupported');
  });
});

describe('pushCardState', () => {
  const base = { configured: true, support: 'supported' as const, permission: 'default' as const, subscribed: false };

  it('is hidden when push is not configured', () => {
    expect(pushCardState({ ...base, configured: false })).toBe('hidden');
  });

  it('shows instructions before anything else', () => {
    expect(pushCardState({ ...base, support: 'ios-install' })).toBe('ios-install');
    expect(pushCardState({ ...base, support: 'unsupported' })).toBe('unsupported');
  });

  it('explains a denied permission', () => {
    expect(pushCardState({ ...base, permission: 'denied' })).toBe('denied');
  });

  it('is enabled only with permission and a subscription', () => {
    expect(pushCardState({ ...base, permission: 'granted', subscribed: true })).toBe('enabled');
    expect(pushCardState({ ...base, permission: 'granted', subscribed: false })).toBe('available');
    expect(pushCardState(base)).toBe('available');
  });
});
