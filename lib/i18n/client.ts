import {
  dirFor,
  LOCALE_COOKIE,
  serializePreferenceCookie,
  type Locale,
} from '../design/preferences';

/** Best-effort sync of the selected locale to Supabase user_metadata for signed-in users. */
export function syncLocaleMetadata(locale: Locale): void {
  if (typeof fetch !== 'function') return;
  void fetch('/api/preferences/locale', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ locale }),
    keepalive: true,
  }).catch(() => {});
}

/** Apply a locale preference without a route transition or RSC refresh. */
export function applyClientLocale(
  locale: Locale,
  documentRef: Document,
): { x: number; y: number } {
  const direction = dirFor(locale);
  const view = documentRef.defaultView;
  const scrollX = view?.scrollX ?? 0;
  const scrollY = view?.scrollY ?? 0;
  documentRef.cookie = serializePreferenceCookie(LOCALE_COOKIE, locale);
  syncLocaleMetadata(locale);
  // Locale belongs to the document root. Explicit language/direction islands
  // (for example Latin package names inside Arabic copy) retain their metadata.
  documentRef.documentElement.lang = locale;
  documentRef.documentElement.dir = direction;
  return { x: scrollX, y: scrollY };
}

/** Persist a language choice and capture the current scroll before React updates copy and direction together. */
export function captureClientLocale(
  locale: Locale,
  documentRef: Document,
  /** False in a preview: the page changes language, the person's own choice does not. */
  keep = true,
): { x: number; y: number } {
  const view = documentRef.defaultView;
  const scroll = { x: view?.scrollX ?? 0, y: view?.scrollY ?? 0 };
  if (!keep) return scroll;
  documentRef.cookie = serializePreferenceCookie(LOCALE_COOKIE, locale);
  syncLocaleMetadata(locale);
  return scroll;
}
