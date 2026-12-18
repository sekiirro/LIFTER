import { describe, expect, it } from 'vitest';
import {
  dirFor,
  LOCALE_COOKIE,
  parseLocale,
  resolveLocale,
  parseTheme,
  serializePreferenceCookie,
  THEME_COOKIE,
} from '../../lib/design/preferences';

describe('preferences', () => {
  it('uses stable cookie names', () => {
    expect(THEME_COOKIE).toBe('lifter_theme');
    expect(LOCALE_COOKIE).toBe('lifter_locale');
  });
  it.each([undefined, '', 'system', 'DARK', ' light', 'invalid'])(
    'uses the system-resolved fallback for %j',
    (input) => {
      expect(parseTheme(input)).toBe('system');
    },
  );
  it.each(['dark', 'light'] as const)('accepts theme %s', (input) => {
    expect(parseTheme(input)).toBe(input);
  });
  it.each([undefined, '', 'EN', ' en', 'fr'])(
    'defaults locale %j to Arabic',
    (input) => {
      expect(parseLocale(input)).toBe('ar');
    },
  );
  it.each([
    ['en', 'ar', 'en'],
    ['ar', 'en', 'ar'],
    ['invalid', 'en', 'en'],
    [undefined, 'en', 'en'],
    [undefined, undefined, 'ar'],
  ])(
    'prefers a valid recovery-link locale over the browser cookie',
    (query, cookie, expected) => {
      expect(resolveLocale(query, cookie)).toBe(expected);
    },
  );
  it('accepts both locales and maps direction', () => {
    expect(parseLocale('ar')).toBe('ar');
    expect(parseLocale('en')).toBe('en');
    expect(dirFor('ar')).toBe('rtl');
    expect(dirFor('en')).toBe('ltr');
  });
  it('keeps preference cookies hostname-scoped with no Domain attribute', () => {
    for (const cookie of [
      serializePreferenceCookie(THEME_COOKIE, 'dark'),
      serializePreferenceCookie(LOCALE_COOKIE, 'en'),
      serializePreferenceCookie(THEME_COOKIE, 'x; Path=/other'),
    ]) {
      expect(cookie).not.toMatch(/Domain=/i);
      expect(cookie).toContain('Path=/');
    }
  });
  it('serializes year-long same-site cookies', () => {
    expect(serializePreferenceCookie(THEME_COOKIE, 'dark')).toBe(
      'lifter_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax',
    );
    expect(serializePreferenceCookie(LOCALE_COOKIE, 'en')).toBe(
      'lifter_locale=en; Path=/; Max-Age=31536000; SameSite=Lax',
    );
    expect(serializePreferenceCookie(THEME_COOKIE, 'x; Path=/other')).toContain(
      'x%3B%20Path%3D%2Fother; Path=/;',
    );
  });
});
