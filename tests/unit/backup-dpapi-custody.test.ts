import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runDriveBackupJob } from '../../scripts/backup/lib/drive-job.mjs';
import { FILES } from '../../scripts/backup/lib/manifest.mjs';

const roots: string[] = [];
async function temp() {
  const path = await mkdtemp(join(tmpdir(), 'lifter-dpapi-custody-'));
  roots.push(path);
  return path;
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

function fixture() {
  const deps = {
    backup: async (_config: unknown, outRoot: string) => {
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
      if (args[0] === 'lsjson') return JSON.stringify([]);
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
  return deps;
}

// No identityFile: the nightly scheduled job must never need the age identity.
const config = (root: string, extra: Record<string, unknown> = {}) => ({
  remote: 'po-drive',
  folder: 'LIFTER/backups',
  outRoot: join(root, 'out'),
  logPath: join(root, 'job.log'),
  statePath: join(root, 'state.json'),
  recipientFile: join(root, 'age-recipient.txt'),
  dbUrl: 'postgres://safe.test/db',
  restoreLogPath: join(root, 'restore-tests.log'),
  ...extra,
});

it('nightly job completes without an age identity and records PO-attended restore evidence', async () => {
  const root = await temp();
  await writeFile(
    join(root, 'restore-tests.log'),
    '2026-11-29T11:00:00.000Z\t2026-11-29T01-02-03-004Z\tPASS\tOK\n',
  );
  const result = await runDriveBackupJob(config(root), fixture());
  expect(result.dryRun).toBe(false);
  const log = await readFile(join(root, 'job.log'), 'utf8');
  expect(log).toMatch(/RESTORE_EVIDENCE/);
  expect(log).not.toMatch(/RESTORE_FAILED/);
});

it('nightly job does not invoke an identity-based restore test', async () => {
  const root = await temp();
  const deps = fixture() as ReturnType<typeof fixture> & {
    restoreTest?: () => Promise<void>;
  };
  let called = false;
  deps.restoreTest = async () => {
    called = true;
  };
  await runDriveBackupJob(config(root), deps);
  expect(called).toBe(false);
});

it('nightly job still succeeds when no recent PO-attended restore result exists', async () => {
  const root = await temp();
  await writeFile(join(root, 'restore-tests.log'), '');
  await runDriveBackupJob(config(root), fixture());
  const log = await readFile(join(root, 'job.log'), 'utf8');
  expect(log).toMatch(/RESTORE_EVIDENCE_MISSING/);
  expect(log).not.toMatch(/RESTORE_FAILED/);
});
