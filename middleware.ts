import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { readServerEnv } from './lib/supabase/env';
import { omitApiKeyBearer } from './lib/supabase/api-key-fetch';
import {
  askSession,
  UNAVAILABLE_HEADER,
  UNAVAILABLE_PATH,
  type Session,
} from './lib/auth/session';

/**
 * Forward the request URL to server components (R-NOTFOUND-200): layouts do not receive
 * search params, and the route gate must run in `app/(app)/layout.tsx`. Always overwritten
 * here, so a client-supplied value can never reach the layout.
 */
function gateHeaders(request: NextRequest) {
  const forwarded = new Headers(request.headers);
  forwarded.set('x-lifter-pathname', request.nextUrl.pathname);
  forwarded.set('x-lifter-search', request.nextUrl.search.replace(/^\?/, ''));
  forwarded.delete(UNAVAILABLE_HEADER);
  return forwarded;
}
function withGateHeaders(request: NextRequest) {
  return NextResponse.next({ request: { headers: gateHeaders(request) } });
}

/**
 * Nobody could say who is asking. Nothing runs and nothing is opened. A page says so at its own address; everything
 * else, a write above all, gets a plain "not now" and has not happened.
 */
function nobodyAnswered(request: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store', 'Retry-After': '5' };
  const reads = request.method === 'GET' || request.method === 'HEAD';
  if (!reads || request.nextUrl.pathname.startsWith('/api/'))
    return NextResponse.json(
      { error: 'unavailable' },
      { status: 503, headers },
    );
  const url = request.nextUrl.clone();
  url.pathname = UNAVAILABLE_PATH;
  url.search = '';
  const forwarded = gateHeaders(request);
  forwarded.set(UNAVAILABLE_HEADER, '1');
  return NextResponse.rewrite(url, {
    status: 503,
    headers,
    request: { headers: forwarded },
  });
}

/**
 * Sample pages (/showcase) shown inside the tour builder may be asked for one language and theme without touching
 * the viewer's own choice: ?sample-locale=ar|en&sample-theme=light|dark reads as the cookies for this request only.
 */
function applySampleLook(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith('/showcase/')) return;
  const lang = request.nextUrl.searchParams.get('sample-locale');
  const theme = request.nextUrl.searchParams.get('sample-theme');
  if (lang === 'ar' || lang === 'en')
    request.cookies.set('lifter_locale', lang);
  if (theme === 'light' || theme === 'dark')
    request.cookies.set('lifter_theme', theme);
}

const LEGACY_WORKSPACE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Production canonical host (S96-PO-12): www.lifterclub.io permanently redirects to the apex. */
const CANONICAL_HOST = 'lifterclub.io';
const WWW_HOST = `www.${CANONICAL_HOST}`;

export async function middleware(request: NextRequest) {
  if (request.nextUrl.hostname === WWW_HOST) {
    const target = request.nextUrl.clone();
    target.protocol = 'https:';
    target.hostname = CANONICAL_HOST;
    target.port = '';
    return NextResponse.redirect(target, 308);
  }
  applySampleLook(request);
  let response = withGateHeaders(request);
  const env = readServerEnv();
  /* Without settings there is nobody to ask: the sign-in page says so. */
  let session: Session = { status: 'out' };
  if (env) {
    try {
      const client = createServerClient(env.url, env.anonKey, {
        global: { fetch: omitApiKeyBearer(env.anonKey) },
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values) {
            for (const { name, value } of values)
              request.cookies.set(name, value);
            response = withGateHeaders(request);
            for (const { name, value, options } of values)
              response.cookies.set(name, value, options);
          },
        },
      });
      session = await askSession(client);
    } catch {
      session = { status: 'unknown' };
    }
  }
  const authenticated = session.status === 'in';
  const path = request.nextUrl.pathname;
  // Exactly one non-empty segment, with an optional single trailing slash. Next
  // usually canonicalizes the slash before middleware; keeping this exact-shape
  // check (no wider /register prefix) means a token can never fall through to a
  // login redirect with the token in `next`.
  const registrationPath = /^\/register\/[^/]+\/?$/.test(path);
  const registrationTree = path.startsWith('/register');
  const brandingProxyTree = path.startsWith('/api/branding');
  const brandingProxyPath = /^\/api\/branding\/[^/]+\/(?:logo|banner)$/.test(
    path,
  );
  const primitivesPreviewPath = path === '/dev/primitives';
  const mobileNavPreviewPath =
    process.env.NODE_ENV !== 'production' && path === '/dev/mobile-nav';
  const vendorPreviewPath =
    process.env.NODE_ENV !== 'production' &&
    (path.startsWith('/dev/vendor/') || path === '/dev/foundations');
  const publicPath =
    primitivesPreviewPath ||
    mobileNavPreviewPath ||
    vendorPreviewPath ||
    registrationPath ||
    brandingProxyPath ||
    [
      /* The picture of a workspace's own sign-in page. It answers only to that page's secret token. */
      '/api/po-login/art',
      '/login',
      '/auth/recovery',
      '/auth/confirm',
      '/auth/callback',
      '/api/health',
      '/api/internal/staff-reset-hook',
      '/print-sample',
    ].includes(path) ||
    path === '/showcase' ||
    path.startsWith('/showcase/') ||
    path.startsWith('/_next/') ||
    (!path.startsWith('/register') &&
      !path.startsWith('/registration-links') &&
      /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|map|woff2?|ttf|txt|webmanifest)$/i.test(
        path,
      ));
  if (session.status === 'unknown' && !publicPath) {
    const response = nobodyAnswered(request);
    if (registrationTree || brandingProxyTree)
      setRegistrationPrivacyHeaders(response);
    return response;
  }
  if (!authenticated && !publicPath) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    // Public register paths are never fed back through `next`; for the whole
    // /register subtree this also keeps a token out of redirect URLs when the
    // requested path is not the exact public shape (nested/trailing variants).
    if (!registrationTree && !brandingProxyTree)
      url.searchParams.set('next', `${path}${request.nextUrl.search}`);
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll())
      redirect.cookies.set(cookie);
    if (registrationTree || brandingProxyTree)
      setRegistrationPrivacyHeaders(redirect);
    return redirect;
  }
  // D02-009: the legacy check-ins route is a plain 307 (no timed meta refresh from a streamed
  // redirect). Only a UUID-shaped single workspace is forwarded; Forms re-validates it like any URL.
  if (authenticated && /^\/check-ins\/?$/.test(path)) {
    const url = request.nextUrl.clone();
    const workspaces = request.nextUrl.searchParams.getAll('workspace');
    url.pathname = '/forms';
    url.search = '';
    url.searchParams.set('tab', 'rules');
    if (workspaces.length === 1 && LEGACY_WORKSPACE_RE.test(workspaces[0]!))
      url.searchParams.set('workspace', workspaces[0]!);
    const redirect = NextResponse.redirect(url, 307);
    for (const cookie of response.cookies.getAll())
      redirect.cookies.set(cookie);
    return redirect;
  }
  if (registrationTree || brandingProxyTree)
    setRegistrationPrivacyHeaders(response);
  return response;
}

function setRegistrationPrivacyHeaders(response: NextResponse) {
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
