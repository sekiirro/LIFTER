import { describe, expect, it } from 'vitest';
import {
  buildRecoveryHandoffResponse,
  parseRecoveryOtpType,
} from '../../lib/auth/recovery-callback';

describe('recovery-callback', () => {
  it('accepts only recovery and invite OTP types', () => {
    expect(parseRecoveryOtpType('recovery')).toBe('recovery');
    expect(parseRecoveryOtpType('invite')).toBe('invite');
    expect(parseRecoveryOtpType('magiclink')).toBeNull();
    expect(parseRecoveryOtpType('signup')).toBeNull();
    expect(parseRecoveryOtpType(null)).toBeNull();
  });

  it('forwards token_hash without consuming it and sets privacy headers', () => {
    const response = buildRecoveryHandoffResponse(
      new URL(
        'https://lifterclub.io/auth/confirm?token_hash=abc123&type=invite&flow=staff&locale=ar',
      ),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/auth/recovery');
    expect(location.searchParams.get('token_hash')).toBe('abc123');
    expect(location.searchParams.get('type')).toBe('invite');
    expect(location.searchParams.get('flow')).toBe('staff');
    expect(location.searchParams.get('locale')).toBe('ar');
  });

  it('forwards PKCE code and drops unsupported type/locale values', () => {
    const response = buildRecoveryHandoffResponse(
      new URL(
        'https://lifterclub.io/auth/callback?code=pkce-code&type=magiclink&locale=fr',
      ),
    );
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/auth/recovery');
    expect(location.searchParams.get('code')).toBe('pkce-code');
    expect(location.searchParams.has('type')).toBe(false);
    expect(location.searchParams.has('locale')).toBe(false);
  });

  it('normalizes provider errors without leaking raw error_description', () => {
    const response = buildRecoveryHandoffResponse(
      new URL(
        'https://lifterclub.io/auth/callback?error=access_denied&error_code=otp_expired&error_description=secret+details',
      ),
    );
    const location = new URL(response.headers.get('location')!);
    expect(location.pathname).toBe('/auth/recovery');
    expect(location.searchParams.get('error')).toBe('invalid');
    expect(location.search).not.toContain('secret');
  });
});
