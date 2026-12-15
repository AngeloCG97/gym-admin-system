import { describe, expect, it } from 'vitest';
import { installMode } from './install';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('installMode', () => {
  it('hides the option when already running as the installed app', () => {
    expect(installMode({ standalone: true, userAgent: ANDROID, maxTouchPoints: 5, hasPrompt: true })).toBe('installed');
    expect(installMode({ standalone: true, userAgent: IPHONE, maxTouchPoints: 5, hasPrompt: false })).toBe('installed');
  });

  it('uses the browser dialog when it was offered', () => {
    expect(installMode({ standalone: false, userAgent: ANDROID, maxTouchPoints: 5, hasPrompt: true })).toBe('prompt');
  });

  it('explains "Agregar a pantalla de inicio" on iPhone', () => {
    expect(installMode({ standalone: false, userAgent: IPHONE, maxTouchPoints: 5, hasPrompt: false })).toBe('ios');
  });

  it('falls back to manual instructions elsewhere', () => {
    expect(installMode({ standalone: false, userAgent: FIREFOX, maxTouchPoints: 0, hasPrompt: false })).toBe('manual');
    expect(installMode({ standalone: false, userAgent: ANDROID, maxTouchPoints: 5, hasPrompt: false })).toBe('manual');
  });
});
