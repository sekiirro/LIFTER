import { afterEach, expect, it, vi } from 'vitest';
import { readServerEnv } from '../../lib/supabase/env';

afterEach(() => vi.unstubAllEnvs());
it('requires all four values and secure URLs', () => {
  for (const name of [
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'APP_ORIGIN',
  ])
    vi.stubEnv(name, '');
  expect(readServerEnv()).toBeNull();
  vi.stubEnv('SUPABASE_URL', 'http://localhost:54321');
  vi.stubEnv('SUPABASE_ANON_KEY', 'test-anon');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service');
  vi.stubEnv('APP_ORIGIN', 'https://example.test');
  expect(readServerEnv()).not.toBeNull();
  vi.stubEnv('APP_ORIGIN', 'http://evil');
  expect(readServerEnv()).toBeNull();
  vi.stubEnv('APP_ORIGIN', 'https://example.test');
  vi.stubEnv('SUPABASE_URL', 'http://evil');
  expect(readServerEnv()).toBeNull();
});

it('reads stable runtime key names even when CLI aliases are also present', () => {
  vi.stubEnv('SUPABASE_URL', 'http://localhost:54321');
  vi.stubEnv('SUPABASE_ANON_KEY', 'legacy-anon-fixture');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'legacy-service-fixture');
  vi.stubEnv('PUBLISHABLE_KEY', 'sb_publishable_unit-fixture');
  vi.stubEnv('SECRET_KEY', 'sb_secret_unit-fixture');
  vi.stubEnv('APP_ORIGIN', 'https://example.test');

  expect(readServerEnv()).toEqual({
    url: 'http://localhost:54321',
    anonKey: 'legacy-anon-fixture',
    serviceRoleKey: 'legacy-service-fixture',
    appOrigin: 'https://example.test',
  });
});

it('uses the documented runtime keys when local CLI aliases are also present', () => {
  vi.stubEnv('SUPABASE_URL', 'http://localhost:54321');
  vi.stubEnv('SUPABASE_ANON_KEY', 'sb_publishable-runtime-key');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret-runtime-key');
  vi.stubEnv('PUBLISHABLE_KEY', 'decoy-publishable-key');
  vi.stubEnv('SECRET_KEY', 'decoy-secret-key');
  vi.stubEnv('APP_ORIGIN', 'https://example.test');

  expect(readServerEnv()).toEqual({
    url: 'http://localhost:54321',
    anonKey: 'sb_publishable-runtime-key',
    serviceRoleKey: 'sb_secret-runtime-key',
    appOrigin: 'https://example.test',
  });
});
