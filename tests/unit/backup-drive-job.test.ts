import { afterEach, expect, it, vi } from 'vitest';
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DriveJobError,
  runDriveBackupJob,
} from '../../scripts/backup/lib/drive-job.mjs';
import { FILES } from '../../scripts/backup/lib/manifest.mjs';

// Files are written and encrypted for real here. On a busy computer that alone can take longer than the 5 s meant for a unit test.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const roots: string[] = [];
async function temp() {
  const path = await mkdtemp(join(tmpdir(), 'lifter-drive-job-'));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

function fixture(
  remoteFiles: {
    Path?: string;
    Name?: string;
    ModTime: string;
    IsDir?: boolean;
  }[] = [],
) {
  const calls: string[][] = [];
  const order: string[] = [];
  const deps = {
    backup: async (_config: unknown, outRoot: string) => {
      order.push('backup');
      const dir = join(outRoot, '2026-11-29T01-02-03-004Z');
      await mkdir(dir, { recursive: true });
      for (const name of FILES)
        await writeFile(join(dir, name), Buffer.from([0, 255, 3]));
      await writeFile(
        join(dir, 'manifest.json'),
        JSON.stringify({
          format: 1,
          id: '2026-11-29T01-02-03-004Z',
          created_at: '2026-11-29T01:02:03.004Z',
          cli: '2.122.0',
          files: { 'data.sql.age': 'fixture' },
        }),
      );
      return dir;
    },
    rclone: async (args: string[]) => {
      calls.push(args);
      order.push(args[0] ?? '');
      if (args[0] === 'lsjson') return JSON.stringify(remoteFiles);
      if (args[0] === 'cat')
        return JSON.stringify({
          format: 1,
          id: '2026-11-29T01-02-03-004Z',
          created_at: '2026-11-29T01:02:03.004Z',
          cli: '2.122.0',
          files: { 'data.sql.age': 'fixture' },
        });
      return '';
    },
    verifyLocal: async () => ({ files: { 'data.sql.age': 'fixture' } }),
    now: () => new Date('2026-11-29T12:00:00Z'),
  };
  return { calls, order, deps };
}

const config = (root: string) => ({
  remote: 'po-drive',
  folder: 'LIFTER/backups',
  outRoot: join(root, 'out'),
  logPath: join(root, 'job.log'),
  statePath: join(root, 'state.json'),
  recipientFile: join(root, 'age-recipient.txt'),
  dbUrl: 'postgres://safe.test/db',
  restoreLogPath: join(root, 'restore-tests.log'),
});

it('does not write or upload when backup rejects Storage objects', async () => {
  const root = await temp();
  const { calls, deps } = fixture();
  deps.backup = async () => {
    throw new DriveJobError('STORAGE_OBJECTS_UNSUPPORTED');
  };
  await expect(runDriveBackupJob(config(root), deps)).rejects.toThrow(
    'STORAGE_OBJECTS_UNSUPPORTED',
  );
  expect(calls).toEqual([]);
  expect(await readFile(join(root, 'out')).catch(() => null)).toBeNull();
});

it('uploads completed encrypted artifacts only after backup and verifies the remote manifest', async () => {
  const root = await temp();
  const { calls, order, deps } = fixture();
  await runDriveBackupJob(config(root), deps);
  expect(order.indexOf('backup')).toBeLessThan(order.indexOf('copy'));
  expect(order).not.toContain('restore-test');
  expect(await readFile(join(root, 'job.log'), 'utf8')).toMatch(
    /RESTORE_EVIDENCE_MISSING/,
  );
  expect(calls.find((args) => args[0] === 'copy')?.slice(1)).toEqual([
    join(root, 'out', '2026-11-29T01-02-03-004Z'),
    'po-drive:LIFTER/backups/2026-11-29T01-02-03-004Z',
    '--create-empty-src-dirs',
  ]);
  expect(calls.some((args) => args[0] === 'cat')).toBe(true);
});

it('dry-run makes no remote calls and records the planned actions', async () => {
  const root = await temp();
  const { calls, deps } = fixture();
  await runDriveBackupJob({ ...config(root), dryRun: true }, deps);
  expect(calls).toEqual([]);
  expect(await readFile(join(root, 'job.log'), 'utf8')).toMatch(/DRY_RUN/);
});

it('deletes only expired files under the configured folder and preserves boundary and sibling sentinels', async () => {
  const root = await temp();
  const cutoff = new Date('2026-08-01T12:00:00Z');
  const { calls, deps } = fixture([
    {
      Path: '2026-07-01T00-00-00-000Z/data.sql.age',
      ModTime: '2026-07-31T12:00:00Z',
    },
    {
      Path: '2026-08-01T12-00-00-000Z/manifest.json',
      ModTime: cutoff.toISOString(),
    },
    {
      Path: '2026-08-02T00-00-00-000Z/data.sql.age',
      ModTime: '2026-08-02T12:00:00Z',
    },
    { Path: 'sentinel.txt', ModTime: '2020-01-01T00:00:00Z' },
  ]);
  await runDriveBackupJob(config(root), deps);
  const deleted = calls
    .filter((args) => args[0] === 'deletefile')
    .map((args) => args[1])
    .filter((path): path is string => Boolean(path));
  expect(deleted).toEqual([
    'po-drive:LIFTER/backups/2026-07-01T00-00-00-000Z/data.sql.age',
  ]);
  expect(
    deleted.some(
      (path) => path.includes('sibling') || path.includes('outside'),
    ),
  ).toBe(false);
});

it('returns non-zero-visible failure when uploaded manifest integrity mismatches', async () => {
  const root = await temp();
  const { deps } = fixture();
  deps.rclone = async (args: string[]) =>
    args[0] === 'cat' ? '{"format":1}' : '';
  await expect(runDriveBackupJob(config(root), deps)).rejects.toThrow(
    'INTEGRITY_FAILED',
  );
  expect(await readFile(join(root, 'job.log'), 'utf8')).toMatch(
    /FAIL.*INTEGRITY_FAILED/,
  );
});

it('never copies token-like values from the PO-attended restore log into the job log', async () => {
  const root = await temp();
  const { deps } = fixture();
  await writeFile(
    join(root, 'restore-tests.log'),
    'access_token=SECRET-OAUTH-123\n',
  );
  await runDriveBackupJob(config(root), deps);
  const log = await readFile(join(root, 'job.log'), 'utf8');
  expect(log).toMatch(/RESTORE_EVIDENCE_MISSING/);
  expect(log).not.toContain('SECRET-OAUTH-123');
});

it('records backup and upload failures with non-zero-visible stage codes and no secrets', async () => {
  const root = await temp();
  const backupFail = fixture();
  backupFail.deps.backup = async () => {
    throw new Error('postgres://user:pass@host/db');
  };
  await expect(
    runDriveBackupJob(config(root), backupFail.deps),
  ).rejects.toThrow('BACKUP_FAILED');
  let log = await readFile(join(root, 'job.log'), 'utf8');
  expect(log).toMatch(/FAIL\tBACKUP_FAILED/);
  expect(log).not.toContain('user:pass');

  const uploadFail = fixture();
  uploadFail.deps.rclone = async (args: string[]) => {
    if (args[0] === 'copy') throw new Error('oauth_token=PRIVATE-DRIVE-TOKEN');
    return '';
  };
  await expect(
    runDriveBackupJob(config(root), uploadFail.deps),
  ).rejects.toThrow('UPLOAD_FAILED');
  log = await readFile(join(root, 'job.log'), 'utf8');
  expect(log).toMatch(/FAIL\tUPLOAD_FAILED/);
  expect(log).not.toContain('PRIVATE-DRIVE-TOKEN');
});

it('fails closed on a remote listing that attempts to escape the dedicated folder', async () => {
  const root = await temp();
  const { deps } = fixture([
    { Path: '../sibling/sentinel.age', ModTime: '2020-01-01T00:00:00Z' },
  ]);
  await expect(runDriveBackupJob(config(root), deps)).rejects.toThrow(
    'RETENTION_BOUNDARY_FAILED',
  );
  expect(await readFile(join(root, 'job.log'), 'utf8')).toMatch(
    /FAIL\tRETENTION_BOUNDARY_FAILED/,
  );
});

it('uses fake pg_dump and rclone PATH shims only; plaintext never reaches the upload capture', async () => {
  const root = await temp();
  const bin = join(root, 'bin');
  await mkdir(bin);
  const windows = process.platform === 'win32';
  const trace = join(root, 'tools.log');
  const manifestPath = join(root, 'remote-manifest.json');
  const fakeManifest = JSON.stringify({
    format: 1,
    id: '2026-11-29T01-02-03-004Z',
    created_at: '2026-11-29T01:02:03.004Z',
    cli: '2.122.0',
    files: { 'roles.sql.age': 'x' },
  });
  await writeFile(manifestPath, fakeManifest);
  const pgName = windows ? 'pg_dump.cmd' : 'pg_dump';
  const rcloneName = windows ? 'rclone.cmd' : 'rclone';
  const pgShim = windows
    ? '@echo off\necho pg_dump %*>>"%TOOL_TRACE%"\necho PLAINTEXT_TEST_SENTINEL\n'
    : '#!/bin/sh\nprintf "pg_dump %s\\n" "$*" >> "$TOOL_TRACE"\nprintf PLAINTEXT_TEST_SENTINEL\n';
  const rcloneShim = windows
    ? '@echo off\necho rclone %*>>"%TOOL_TRACE%"\nif "%1"=="cat" type "%FAKE_MANIFEST%"\nif "%1"=="lsjson" echo []\n'
    : '#!/bin/sh\nprintf "rclone %s\\n" "$*" >> "$TOOL_TRACE"\ncase "$1" in cat) cat "$FAKE_MANIFEST";; lsjson) printf "[]";; esac\n';
  await writeFile(join(bin, pgName), pgShim);
  await writeFile(join(bin, rcloneName), rcloneShim);
  if (!windows) {
    await chmod(join(bin, pgName), 0o700);
    await chmod(join(bin, rcloneName), 0o700);
  }
  const env = {
    ...process.env,
    PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`,
    TOOL_TRACE: trace,
    FAKE_MANIFEST: manifestPath,
  };
  const invoke = (name: string, args: string[]) => {
    const result = windows
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', [name, ...args].join(' ')], {
          encoding: 'utf8',
          env,
        })
      : spawnSync(name, args, { encoding: 'utf8', env });
    if (result.status !== 0) throw new Error('FAKE_TOOL_FAILED');
    return result.stdout;
  };
  const { deps } = fixture();
  deps.backup = async (_config: unknown, outRoot: string) => {
    const plaintext = invoke('pg_dump', []);
    expect(plaintext).toContain('PLAINTEXT_TEST_SENTINEL');
    const dir = join(outRoot, '2026-11-29T01-02-03-004Z');
    await mkdir(dir, { recursive: true });
    for (const name of FILES)
      await writeFile(
        join(dir, name),
        Buffer.from('AGE_CIPHERTEXT_TEST_FIXTURE'),
      );
    await writeFile(join(dir, 'manifest.json'), fakeManifest);
    return dir;
  };
  deps.rclone = async (args: string[]) => invoke('rclone', args);
  await runDriveBackupJob(config(root), deps);
  const captured = await readFile(trace, 'utf8');
  expect(captured).toContain('pg_dump');
  expect(captured).toContain('rclone copy');
  expect(captured).toContain('rclone check');
  expect(captured).not.toContain('PLAINTEXT_TEST_SENTINEL');
  expect(
    await readFile(
      join(root, 'out', '2026-11-29T01-02-03-004Z', 'data.sql.age'),
      'utf8',
    ),
  ).not.toContain('PLAINTEXT_TEST_SENTINEL');
});
