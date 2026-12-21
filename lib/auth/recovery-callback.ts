import { NextResponse } from 'next/server';

export type RecoveryOtpType = 'recovery' | 'invite';

export function parseRecoveryOtpType(value: unknown): RecoveryOtpType | null {
  return value === 'recovery' || value === 'invite' ? value : null;
}

/**
 * Forward `/auth/confirm` and `/auth/callback` GET requests to `/auth/recovery`
 * without verifying or exchanging single-use tokens on GET/HEAD, preventing email
 * security scanners from consuming invitation or recovery links.
 */
export function buildRecoveryHandoffResponse(requestUrl: URL): NextResponse {
  const target = new URL('/auth/recovery', requestUrl.origin);
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const code = requestUrl.searchParams.get('code');
  const type = parseRecoveryOtpType(requestUrl.searchParams.get('type'));
  const flow = requestUrl.searchParams.get('flow');
  const locale = requestUrl.searchParams.get('locale');
  const error =
    requestUrl.searchParams.get('error') ??
    requestUrl.searchParams.get('error_code');

  if (tokenHash) target.searchParams.set('token_hash', tokenHash);
  else if (code) target.searchParams.set('code', code);

  if (type) target.searchParams.set('type', type);
  if (flow === 'staff') target.searchParams.set('flow', 'staff');
  if (locale === 'en' || locale === 'ar')
    target.searchParams.set('locale', locale);
  if (error && !tokenHash && !code) target.searchParams.set('error', 'invalid');

  const response = NextResponse.redirect(target, 307);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
