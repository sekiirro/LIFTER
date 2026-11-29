import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { writeWorkerSecretsFile } from '../../scripts/worker-secrets-file.mjs';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
  vi.restoreAllMocks();
});

async function createOutputPath() {
  const directory = await mkdtemp(join(tmpdir(), 'lifter-worker-secrets-'));
  temporaryDirectories.push(directory);
  return join(directory, 'secrets.json');
}

it('writes only the selected Worker keys with private file permissions and no value logs', async () => {
  const outputPath = await createOutputPath();
  const env = {
    SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_ANON_KEY: 'synthetic-publishable-value',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-web-service-value',
    APP_ORIGIN: 'https://app.unit.invalid',
    SIGNUP_RATE_KEY: 'synthetic-rate-value',
    SIGNUP_ATTEST_KEY: 'synthetic-attest-value',
    CLOUDFLARE_API_TOKEN: 'must-not-be-in-the-file',
    UNUSED_SECRET: 'must-also-not-be-in-the-file',
  };
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});

  await writeWorkerSecretsFile('web', outputPath, env);

  expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual({
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
    APP_ORIGIN: env.APP_ORIGIN,
    SIGNUP_RATE_KEY: env.SIGNUP_RATE_KEY,
    SIGNUP_ATTEST_KEY: env.SIGNUP_ATTEST_KEY,
  });
  if (process.platform !== 'win32') {
    const fileMode = (await stat(outputPath)).mode & 0o777;
    expect(fileMode).toBe(0o600);
  }
  const logged = [...log.mock.calls, ...error.mock.calls].flat().join(' ');
  for (const value of Object.values(env)) expect(logged).not.toContain(value);
});

it('writes only the cron Worker keys', async () => {
  const outputPath = await createOutputPath();
  const env = {
    SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-cron-service-value',
    SUPABASE_ANON_KEY: 'must-not-be-in-the-file',
    APP_ORIGIN: 'must-not-be-in-the-file',
    SIGNUP_RATE_KEY: 'must-not-be-in-the-file',
    SIGNUP_ATTEST_KEY: 'must-not-be-in-the-file',
  };

  await writeWorkerSecretsFile('cron', outputPath, env);

  expect(JSON.parse(await readFile(outputPath, 'utf8'))).toEqual({
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  });
});

it('fails on a missing required value without creating a file or exposing values', async () => {
  const outputPath = await createOutputPath();
  const env = {
    SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_ANON_KEY: 'synthetic-publishable-value',
    SUPABASE_SERVICE_ROLE_KEY: '',
    APP_ORIGIN: 'https://app.unit.invalid',
    SIGNUP_RATE_KEY: 'synthetic-rate-value',
    SIGNUP_ATTEST_KEY: 'synthetic-attest-value',
  };

  await expect(writeWorkerSecretsFile('web', outputPath, env)).rejects.toThrow(
    'SUPABASE_SERVICE_ROLE_KEY',
  );
  await expect(readFile(outputPath)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('rejects non-own worker names without creating a file', async () => {
  const outputPath = await createOutputPath();
  const env = {
    SUPABASE_URL: 'https://unit.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'synthetic-cron-service-value',
  };

  await expect(
    writeWorkerSecretsFile('constructor', outputPath, env),
  ).rejects.toThrow('Worker must be "web" or "cron"');
  await expect(readFile(outputPath)).rejects.toMatchObject({ code: 'ENOENT' });

  const secondOutputPath = await createOutputPath();
  await expect(
    writeWorkerSecretsFile('__proto__', secondOutputPath, env),
  ).rejects.toThrow('Worker must be "web" or "cron"');
  await expect(readFile(secondOutputPath)).rejects.toMatchObject({
    code: 'ENOENT',
  });
});
