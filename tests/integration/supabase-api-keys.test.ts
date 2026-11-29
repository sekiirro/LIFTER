import { describe, expect, it } from 'vitest';

describe('local Supabase new API keys', () => {
  it('provides publishable and secret keys to the application env aliases', () => {
    const publishable = process.env.PUBLISHABLE_KEY;
    const secret = process.env.SECRET_KEY;
    if (!publishable?.startsWith('sb_publishable_'))
      throw new Error('local_publishable_key_missing_or_legacy');
    if (!secret?.startsWith('sb_secret_'))
      throw new Error('local_secret_key_missing_or_legacy');
    process.stdout.write(
      'Local key fields: PUBLISHABLE_KEY=sb_publishable_ SECRET_KEY=sb_secret_\n',
    );
  });

  it('accepts legacy JWT keys on apikey-only requests', async () => {
    const anonKey = process.env.ANON_KEY;
    const serviceRoleKey = process.env.SERVICE_ROLE_KEY;
    const apiUrl = process.env.API_URL || process.env.SUPABASE_URL;
    if (!anonKey || !serviceRoleKey || !apiUrl)
      throw new Error('local_legacy_key_fields_missing');
    if (
      anonKey.split('.').length !== 3 ||
      serviceRoleKey.split('.').length !== 3
    )
      throw new Error('local_legacy_key_fields_not_jwt');

    const anonResponse = await fetch(`${apiUrl}/auth/v1/settings`, {
      headers: { apikey: anonKey },
    });
    const serviceResponse = await fetch(`${apiUrl}/auth/v1/settings`, {
      headers: { apikey: serviceRoleKey },
    });

    expect(anonResponse.status).toBe(200);
    expect(serviceResponse.status).toBe(200);
    expect(anonResponse.headers.get('content-type')).toContain(
      'application/json',
    );
    expect(serviceResponse.headers.get('content-type')).toContain(
      'application/json',
    );
  });
});
