import { afterEach, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Every test here starts PowerShell. On a busy computer that alone can take longer than the 5 s meant for a unit test.
vi.setConfig({ testTimeout: 60_000 });

const roots: string[] = [];
const launcher = join(process.cwd(), 'scripts', 'backup', 'dpapi-launch.ps1');
const fakeJob = join(process.cwd(), 'tests', 'fixtures', 'dpapi-fake-job.mjs');

async function temp() {
  const path = await mkdtemp(join(tmpdir(), 'lifter-dpapi-launch-'));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

function shell(): { cmd: string; prefix: string[] } {
  const probe = spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']);
  if (probe.status === 0)
    return {
      cmd: 'pwsh',
      prefix: ['-NoProfile', '-ExecutionPolicy', 'Bypass'],
    };
  return {
    cmd: 'powershell',
    prefix: ['-NoProfile', '-ExecutionPolicy', 'Bypass'],
  };
}

function invoke(args: string[], env: Record<string, string> = {}) {
  const { cmd, prefix } = shell();
  return spawnSync(cmd, [...prefix, '-File', launcher, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

async function fakeDecryptor(root: string, fail = false) {
  const path = join(root, 'fake-decrypt.ps1');
  await writeFile(
    path,
    `function Invoke-DpapiDecrypt {\n  param([Parameter(Mandatory=$true)][byte[]]$Cipher)\n  $fail = '${fail ? '1' : '0'}'\n  if ($fail -eq '1') { throw 'FAKE_DECRYPT_FAILED' }\n  [System.Text.Encoding]::UTF8.GetString($Cipher)\n}\n`,
  );
  return path;
}

const SECRET = 'postgres://po:FIXTURE-SECRET-ONLY@db.invalid/lifter';
const IDENTITY = 'AGE-SECRET-KEY-1FIXTUREONLY';

function backupArgs(root: string, decryptor: string, extra: string[] = []) {
  return [
    '-RepositoryRoot',
    root,
    '-Mode',
    'Backup',
    '-DbUrlFile',
    join(root, 'db-url.dpapi'),
    '-DecryptScript',
    decryptor,
    '-NodeBin',
    process.execPath,
    '-JobScript',
    fakeJob,
    '-ReportEnvState',
    ...extra,
  ];
}

it('fails closed with a fixed code when the DPAPI file is missing', async () => {
  const root = await temp();
  const decryptor = await fakeDecryptor(root);
  const trace = join(root, 'trace.json');
  const result = invoke(backupArgs(root, decryptor), {
    DPAPI_TEST_TRACE: trace,
  });
  expect(result.status).toBe(10);
  expect(result.stdout).toContain('DPAPI_FAILED DB_URL_FILE_MISSING');
  expect(result.stdout).not.toContain(SECRET);
  await expect(readFile(trace, 'utf8')).rejects.toThrow();
}, 60_000);

it('fails closed with a fixed code when the DPAPI value cannot be decrypted', async () => {
  const root = await temp();
  const decryptor = await fakeDecryptor(root, true);
  await writeFile(join(root, 'db-url.dpapi'), Buffer.from(SECRET));
  const trace = join(root, 'trace.json');
  const result = invoke(backupArgs(root, decryptor), {
    DPAPI_TEST_TRACE: trace,
  });
  expect(result.status).toBe(11);
  expect(result.stdout).toContain('DPAPI_FAILED DB_URL_DECRYPT_FAILED');
  expect(result.stdout).not.toContain(SECRET);
});

it('passes the decrypted value only to the child and never to stdout or the parent env', async () => {
  const root = await temp();
  const decryptor = await fakeDecryptor(root);
  await writeFile(join(root, 'db-url.dpapi'), Buffer.from(SECRET));
  const trace = join(root, 'trace.json');
  const result = invoke(backupArgs(root, decryptor), {
    DPAPI_TEST_TRACE: trace,
    DPAPI_TEST_EXPECTED: SECRET,
    BACKUP_DB_URL: 'PARENT-DECOY-VALUE',
  });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('DPAPI_ENV_CLEARED');
  expect(result.stdout).not.toContain(SECRET);
  expect(result.stdout).not.toContain('PARENT-DECOY-VALUE');
  const child = JSON.parse(await readFile(trace, 'utf8'));
  expect(child.dbSet).toBe(true);
  expect(child.dbMatches).toBe(true);
  expect(child.identityPath).toBeNull();
});

it('nightly mode never passes an identity file even when one is supplied', async () => {
  const root = await temp();
  const decryptor = await fakeDecryptor(root);
  await writeFile(join(root, 'db-url.dpapi'), Buffer.from(SECRET));
  await writeFile(join(root, 'identity.dpapi'), Buffer.from(IDENTITY));
  const trace = join(root, 'trace.json');
  const result = invoke(
    backupArgs(root, decryptor, [
      '-IdentityFile',
      join(root, 'identity.dpapi'),
    ]),
    { DPAPI_TEST_TRACE: trace, DPAPI_TEST_EXPECTED: SECRET },
  );
  expect(result.status).toBe(0);
  const child = JSON.parse(await readFile(trace, 'utf8'));
  expect(child.identityPath).toBeNull();
  expect(child.identity).toBeNull();
});

async function verifyRestoreMode(readonlyIsWindows: boolean) {
  const root = await temp();
  const decryptor = await fakeDecryptor(root);
  await writeFile(join(root, 'identity.dpapi'), Buffer.from(IDENTITY));
  const trace = join(root, 'trace.json');
  const restoreArgs = [
    '-RepositoryRoot',
    root,
    '-Mode',
    'RestoreTest',
    '-IdentityFile',
    join(root, 'identity.dpapi'),
    '-DecryptScript',
    decryptor,
    '-NodeBin',
    process.execPath,
    '-JobScript',
    fakeJob,
    '-BackupDir',
    join(root, 'backup'),
    '-ReportEnvState',
  ];
  let result;
  if (readonlyIsWindows) {
    const wrapper = join(root, 'pwsh-readonly-iswindows.ps1');
    const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
    const rendered = restoreArgs
      .map((a) => (a.startsWith('-') ? a : q(a)))
      .join(' ');
    await writeFile(
      wrapper,
      [
        'if (-not (Get-Variable -Name IsWindows -ErrorAction SilentlyContinue)) {',
        '  Set-Variable -Name IsWindows -Value $false -Option ReadOnly,AllScope',
        '}',
        `& ${q(launcher)} ${rendered}`,
        'exit $LASTEXITCODE',
      ].join('\n'),
    );
    const { cmd, prefix } = shell();
    result = spawnSync(cmd, [...prefix, '-File', wrapper], {
      encoding: 'utf8',
      env: { ...process.env, DPAPI_TEST_TRACE: trace },
    });
  } else {
    result = invoke(restoreArgs, { DPAPI_TEST_TRACE: trace });
  }
  expect(result.status).toBe(0);
  const child = JSON.parse(await readFile(trace, 'utf8'));
  expect(child.identity.trim()).toBe(IDENTITY);
  expect(child.args).toContain('--identity-file');
  expect(result.stdout).not.toContain(IDENTITY);
  await expect(readFile(child.identityPath, 'utf8')).rejects.toThrow();
}

it('restore mode decrypts the identity to a temporary file and deletes it after the child exits', async () => {
  await verifyRestoreMode(false);
});

it('restore mode succeeds when $IsWindows is a read-only automatic variable', async () => {
  await verifyRestoreMode(true);
});
