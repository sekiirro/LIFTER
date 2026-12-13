import type { CookieOptionsWithName } from '@supabase/ssr';

/**
 * Options for the Supabase session cookies. LIFTER has no browser Supabase
 * client, so the session never needs to be readable from JavaScript; HttpOnly
 * keeps an XSS bug from turning into session theft. Other attributes keep the
 * @supabase/ssr defaults (path '/', SameSite=Lax).
 */
export const SESSION_COOKIE_OPTIONS: CookieOptionsWithName = {
  httpOnly: true,
};
