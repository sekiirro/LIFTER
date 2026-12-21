import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import toml from '@iarna/toml';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TEMPLATE_KEYS,
  contentFieldName,
  loadDesiredFromRepo,
  parseEmailTemplatesConfig,
  readBackup,
  runDeployEmailTemplates,
  sha256Hex,
  subjectFieldName,
  writeBackup,
} from '../../scripts/auth/deploy-email-templates.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const FAKE_TOKEN = 'sbp_super_secret_test_token_value_12345';
const FAKE_SMTP_PASS = 're_super_secret_smtp_password_99999';
const FAKE_REF = 'aaxswvjjxdmwbhgcgjyo';
const FAKE_ORIGIN = 'https://lifterclub.io';
const FAKE_SHA = 'e46e4972e04b5142aef0a2a29f04ec0a2aa1093b';

function sha256(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

function makeHostedConfig(overrides: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = {
    site_url: FAKE_ORIGIN,
    mailer_otp_exp: 3600,
    smtp_host: 'smtp.resend.com',
    smtp_user: 'resend',
    smtp_pass: FAKE_SMTP_PASS,
    hook_send_email_secrets: 'v1,whsec_should_never_leak',
  };
  for (const key of TEMPLATE_KEYS) {
    base[contentFieldName(key)] = `<p>old ${key}</p>`;
    base[subjectFieldName(key)] = `Old ${key}`;
  }
  return { ...base, ...overrides };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function pngResponse(bytes: Buffer, contentType = 'image/png', status = 200) {
  return new Response(new Uint8Array(bytes), {
    status,
    headers: { 'content-type': contentType },
  });
}

async function readRepoLogo(): Promise<Buffer> {
  return readFile(path.join(REPO_ROOT, 'public/email/lifter-logo.png'));
}

const tempDirs: string[] = [];
afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('deploy-email-templates', () => {
  it('maps all 6 templates and preserves Arabic subjects byte-exact against @iarna/toml', async () => {
    const tomlText = await readFile(
      path.join(REPO_ROOT, 'supabase/config.toml'),
      'utf8',
    );
    const parsedEntries = parseEmailTemplatesConfig(tomlText);
    const fullToml = toml.parse(tomlText) as {
      auth: {
        email: {
          template: Record<string, { subject: string; content_path: string }>;
        };
      };
    };

    expect(parsedEntries.map((e) => e.key)).toEqual([...TEMPLATE_KEYS]);

    const payload = await loadDesiredFromRepo(REPO_ROOT);
    expect(Object.keys(payload)).toHaveLength(12);
    expect(payload).not.toHaveProperty('mailer_otp_exp');

    for (const key of TEMPLATE_KEYS) {
      const entry = fullToml.auth.email.template[key];
      expect(entry).toBeDefined();
      const expectedSubject = entry!.subject;
      const expectedPath = path.resolve(REPO_ROOT, entry!.content_path);
      const expectedHtml = await readFile(expectedPath, 'utf8');

      expect(
        Buffer.from(String(payload[subjectFieldName(key)]), 'utf8').equals(
          Buffer.from(expectedSubject, 'utf8'),
        ),
      ).toBe(true);
      expect(
        Buffer.from(String(payload[contentFieldName(key)]), 'utf8').equals(
          Buffer.from(expectedHtml, 'utf8'),
        ),
      ).toBe(true);
    }

    const withOtp = await loadDesiredFromRepo(REPO_ROOT, 3600);
    expect(withOtp.mailer_otp_exp).toBe(3600);
  });

  it('dry-run never PATCHes and never leaks secrets', async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchFn = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push({ url, method });
        return jsonResponse(makeHostedConfig());
      },
    ) as unknown as typeof globalThis.fetch;

    const out: string[] = [];
    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: ['--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
      },
      fetchFn,
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(0);
    expect(err).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.method).toBe('GET');
    expect(calls[0]?.url).toBe(
      `https://api.supabase.com/v1/projects/${FAKE_REF}/config/auth`,
    );

    const combined = [...out, ...err].join('\n');
    expect(combined).toContain('Summary: 12 changed, 0 unchanged');
    expect(combined).not.toContain(FAKE_TOKEN);
    expect(combined).not.toContain(FAKE_SMTP_PASS);
    expect(combined).not.toContain('whsec_should_never_leak');
  });

  it('apply refuses when logo does not return 200', async () => {
    const calls: string[] = [];
    const fetchFn = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${String(input)}`);
        return new Response('not found', { status: 404 });
      },
    ) as unknown as typeof globalThis.fetch;

    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: ['--apply', '--release-sha', FAKE_SHA, '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      getHeadSha: () => FAKE_SHA,
      stdout: () => {},
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('HTTP 404');
    expect(calls.some((c) => c.startsWith('PATCH '))).toBe(false);
  });

  it('apply refuses on logo sha256 mismatch or wrong content-type', async () => {
    const fetchFn = vi.fn(async () =>
      pngResponse(Buffer.from('not-the-real-logo'), 'image/png', 200),
    ) as unknown as typeof globalThis.fetch;

    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: ['--apply', '--release-sha', FAKE_SHA, '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      getHeadSha: () => FAKE_SHA,
      stdout: () => {},
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('sha256 mismatch');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('apply refuses when --release-sha is missing or does not match HEAD', async () => {
    const fetchFn = vi.fn() as unknown as typeof globalThis.fetch;
    const errMissing: string[] = [];
    const codeMissing = await runDeployEmailTemplates({
      argv: ['--apply', '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      stdout: () => {},
      stderr: (line) => errMissing.push(line),
    });
    expect(codeMissing).toBe(1);
    expect(errMissing.join('\n')).toContain('--release-sha');
    expect(fetchFn).not.toHaveBeenCalled();

    const errMismatch: string[] = [];
    const codeMismatch = await runDeployEmailTemplates({
      argv: [
        '--apply',
        '--release-sha',
        '0000000000000000000000000000000000000000',
        '--repo-root',
        REPO_ROOT,
      ],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      getHeadSha: () => FAKE_SHA,
      stdout: () => {},
      stderr: (line) => errMismatch.push(line),
    });
    expect(codeMismatch).toBe(1);
    expect(errMismatch.join('\n')).toContain('Release SHA mismatch');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('apply backs up, PATCHes only expected fields (with Arabic UTF-8 exact), and verifies post-apply', async () => {
    const logoBytes = await readRepoLogo();
    const backupDir = await mkdtemp(path.join(os.tmpdir(), 'lifter-auth-bak-'));
    tempDirs.push(backupDir);

    const initial = makeHostedConfig({ mailer_otp_exp: 1800 });
    let serverState: Record<string, unknown> = { ...initial };
    let patchedBody: Record<string, unknown> | null = null;
    const methods: string[] = [];

    const fetchFn = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        methods.push(`${method} ${url}`);
        if (url.endsWith('/email/lifter-logo.png')) {
          return pngResponse(logoBytes, 'image/png; charset=binary', 200);
        }
        if (method === 'GET') {
          return jsonResponse(serverState);
        }
        if (method === 'PATCH') {
          patchedBody = JSON.parse(String(init?.body)) as Record<
            string,
            unknown
          >;
          serverState = { ...serverState, ...patchedBody };
          return jsonResponse(serverState);
        }
        return new Response('unexpected', { status: 500 });
      },
    ) as unknown as typeof globalThis.fetch;

    const out: string[] = [];
    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: [
        '--apply',
        '--release-sha',
        FAKE_SHA,
        '--backup-dir',
        backupDir,
        '--otp-expiry',
        '3600',
        '--repo-root',
        REPO_ROOT,
      ],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      getHeadSha: () => FAKE_SHA,
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(0);
    expect(err).toEqual([]);
    expect(methods.map((m) => m.split(' ')[0])).toEqual([
      'GET',
      'GET',
      'PATCH',
      'GET',
    ]);
    expect(patchedBody).not.toBeNull();
    expect(Object.keys(patchedBody!)).toHaveLength(13);
    expect(patchedBody!.mailer_otp_exp).toBe(3600);
    expect(patchedBody!).not.toHaveProperty('smtp_pass');

    const desired = await loadDesiredFromRepo(REPO_ROOT, 3600);
    for (const key of TEMPLATE_KEYS) {
      expect(patchedBody![subjectFieldName(key)]).toBe(
        desired[subjectFieldName(key)],
      );
      expect(sha256Hex(String(patchedBody![contentFieldName(key)]))).toBe(
        sha256(String(desired[contentFieldName(key)])),
      );
    }

    const saved = await readBackup(backupDir);
    expect(saved[contentFieldName('invite')]).toBe('<p>old invite</p>');
    expect(saved[subjectFieldName('invite')]).toBe('Old invite');

    const combined = out.join('\n');
    expect(combined).toContain(
      'Post-apply verification OK: 13/13 fields matched.',
    );
    expect(combined).not.toContain(FAKE_TOKEN);
    expect(combined).not.toContain(FAKE_SMTP_PASS);
  });

  it('exits non-zero when post-apply verification sees a sha256 mismatch', async () => {
    const logoBytes = await readRepoLogo();
    let getCount = 0;

    const fetchFn = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.endsWith('/email/lifter-logo.png')) {
          return pngResponse(logoBytes, 'image/png', 200);
        }
        if (method === 'GET') {
          getCount += 1;
          // Return stale state on post-apply GET
          return jsonResponse(makeHostedConfig());
        }
        return jsonResponse({});
      },
    ) as unknown as typeof globalThis.fetch;

    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: ['--apply', '--release-sha', FAKE_SHA, '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
        APP_ORIGIN: FAKE_ORIGIN,
      },
      fetchFn,
      getHeadSha: () => FAKE_SHA,
      stdout: () => {},
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(1);
    expect(getCount).toBe(2);
    expect(err.join('\n')).toContain('Post-apply verification failed');
    expect(err.join('\n')).not.toContain(FAKE_TOKEN);
  });

  it('rollback requires --apply and restores backup contents on --apply', async () => {
    const backupDir = await mkdtemp(path.join(os.tmpdir(), 'lifter-auth-rb-'));
    tempDirs.push(backupDir);
    const oldConfig = makeHostedConfig();
    await writeBackup(backupDir, oldConfig);

    // Without --apply: dry-run only, never PATCH
    const dryMethods: string[] = [];
    const dryFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        dryMethods.push(init?.method ?? 'GET');
        return jsonResponse(
          makeHostedConfig({ mailer_subjects_invite: 'New' }),
        );
      },
    ) as unknown as typeof globalThis.fetch;

    const dryCode = await runDeployEmailTemplates({
      argv: ['--rollback', backupDir, '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
      },
      fetchFn: dryFetch,
      stdout: () => {},
      stderr: () => {},
    });
    expect(dryCode).toBe(0);
    expect(dryMethods).toEqual(['GET']);

    // With --apply: PATCH restores exact backup and verifies
    let state: Record<string, unknown> = makeHostedConfig({
      mailer_subjects_invite: 'New',
      mailer_templates_invite_content: '<p>new</p>',
    });
    let patched: Record<string, unknown> | null = null;
    const applyFetch = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if ((init?.method ?? 'GET') === 'PATCH') {
          patched = JSON.parse(String(init?.body)) as Record<string, unknown>;
          state = { ...state, ...patched };
          return jsonResponse(state);
        }
        return jsonResponse(state);
      },
    ) as unknown as typeof globalThis.fetch;

    const applyCode = await runDeployEmailTemplates({
      argv: ['--rollback', backupDir, '--apply', '--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
      },
      fetchFn: applyFetch,
      stdout: () => {},
      stderr: () => {},
    });
    expect(applyCode).toBe(0);
    expect(patched).not.toBeNull();
    expect(patched![subjectFieldName('invite')]).toBe('Old invite');
    expect(patched![contentFieldName('invite')]).toBe('<p>old invite</p>');
    expect(Object.keys(patched!)).toHaveLength(12);
  });

  it('redacts echoed access token from API error messages', async () => {
    const fetchFn = vi.fn(
      async () => new Response(`invalid bearer ${FAKE_TOKEN}`, { status: 401 }),
    ) as unknown as typeof globalThis.fetch;

    const err: string[] = [];
    const code = await runDeployEmailTemplates({
      argv: ['--repo-root', REPO_ROOT],
      env: {
        SUPABASE_ACCESS_TOKEN: FAKE_TOKEN,
        SUPABASE_PROJECT_REF: FAKE_REF,
      },
      fetchFn,
      stdout: () => {},
      stderr: (line) => err.push(line),
    });

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('<redacted>');
    expect(err.join('\n')).not.toContain(FAKE_TOKEN);
  });
});
