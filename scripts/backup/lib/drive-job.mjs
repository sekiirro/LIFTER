import {
  appendFile,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './redact.mjs';
import { run } from './exec.mjs';
import { FILES, verifyManifest } from './manifest.mjs';

const DEFAULT_RESTORE_INTERVAL_DAYS = 30;
const SCRIPT_DIR = fileURLToPath(new URL('..', import.meta.url));

export class DriveJobError extends Error {
  constructor(code, cause) {
    super(code, cause ? { cause } : undefined);
    this.code = code;
  }
}

function validateRemote(remote, folder) {
  if (!/^[A-Za-z0-9_-]+$/.test(remote || ''))
    throw new DriveJobError('CONFIG_INVALID');
  if (
    typeof folder !== 'string' ||
    !folder ||
    folder.startsWith('/') ||
    folder.includes('\\') ||
    folder.includes(':') ||
    folder.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new DriveJobError('CONFIG_INVALID');
}

function relativeRemotePath(value) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.startsWith('/') ||
    value.includes('\\') ||
    value.includes(':') ||
    value.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new DriveJobError('RETENTION_BOUNDARY_FAILED');
  return value;
}

function remoteRoot(config) {
  validateRemote(config.remote, config.folder);
  return `${config.remote}:${config.folder}`;
}

async function appendLog(path, status, code, detail = '') {
  await mkdir(resolve(path, '..'), { recursive: true });
  // Only fixed stage codes and a constrained identifier reach the local log.
  const safeDetail = redact(detail)
    .replace(
      /(access[_-]?token|refresh[_-]?token|oauth[_-]?token)\s*[:=]\s*[^\s,;]+/gi,
      '$1=[REDACTED]',
    )
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]')
    .replace(/[^A-Za-z0-9 ._:/-]/g, '?')
    .slice(0, 160);
  await appendFile(
    path,
    `${new Date().toISOString()}\t${status}\t${code}${safeDetail ? `\t${safeDetail}` : ''}\n`,
    { mode: 0o600 },
  );
}

async function defaultBackup(config, outputRoot) {
  const backupScript = join(SCRIPT_DIR, 'backup.mjs');
  const command = [
    backupScript,
    '--out-root',
    outputRoot,
    '--recipient-file',
    config.recipientFile,
  ];
  try {
    await run(process.execPath, command);
  } catch (error) {
    if (error?.stderr?.includes('STORAGE_OBJECTS_UNSUPPORTED'))
      throw new DriveJobError('STORAGE_OBJECTS_UNSUPPORTED', error);
    throw error;
  }
  const entries = await (
    await import('node:fs/promises')
  ).readdir(outputRoot, {
    withFileTypes: true,
  });
  const dirs = entries
    .filter(
      (entry) => entry.isDirectory() && /^\d{4}-\d\d-\d\dT/.test(entry.name),
    )
    .map((entry) => entry.name)
    .sort();
  if (!dirs.length) throw new DriveJobError('BACKUP_FAILED');
  return join(outputRoot, dirs.at(-1));
}

async function defaultRclone(args) {
  return run(process.env.RCLONE_BIN || 'rclone', args);
}

async function defaultRestoreTest(config, backupDir) {
  if (!config.identityFile) throw new DriveJobError('RESTORE_CONFIG_MISSING');
  await run(process.execPath, [
    join(SCRIPT_DIR, 'restore-test.mjs'),
    '--backup',
    backupDir,
    '--identity-file',
    config.identityFile,
    '--log',
    config.restoreLogPath || join(config.outRoot, 'restore-tests.log'),
  ]);
}

function restoreIsDue(state, now, intervalDays) {
  if (!state?.lastRestorePass) return true;
  const then = Date.parse(state.lastRestorePass);
  return (
    !Number.isFinite(then) || now.getTime() - then >= intervalDays * 86400000
  );
}

async function readState(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new DriveJobError('STATE_READ_FAILED');
  }
}

async function pruneRemote(config, rclone, now) {
  const root = remoteRoot(config);
  const listing = await rclone(['lsjson', root, '--recursive', '--files-only']);
  let entries;
  try {
    entries = JSON.parse(listing);
  } catch {
    throw new DriveJobError('RETENTION_LIST_FAILED');
  }
  if (!Array.isArray(entries)) throw new DriveJobError('RETENTION_LIST_FAILED');
  const cutoff = now.getTime() - 120 * 86400000;
  for (const entry of entries) {
    if (entry.IsDir) continue;
    const relative = relativeRemotePath(entry.Path || entry.Name);
    const [backupId, artifact, ...extra] = relative.split('/');
    if (
      extra.length ||
      !/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(backupId) ||
      (artifact !== 'manifest.json' && !FILES.includes(artifact))
    )
      continue;
    const modified = Date.parse(entry.ModTime || '');
    if (!Number.isFinite(modified))
      throw new DriveJobError('RETENTION_LIST_FAILED');
    if (modified < cutoff) await rclone(['deletefile', `${root}/${relative}`]);
  }
}

export async function runDriveBackupJob(config, overrides = {}) {
  const backup = overrides.backup || defaultBackup;
  const rclone = overrides.rclone || defaultRclone;
  const restoreTest = overrides.restoreTest || defaultRestoreTest;
  const verifyLocal = overrides.verifyLocal || verifyManifest;
  const now = (overrides.now || (() => new Date()))();
  const root = remoteRoot(config);
  const outputRoot = resolve(config.outRoot);
  let stage = 'CONFIG_INVALID';
  try {
    stage = 'BACKUP_FAILED';
    const backupDir = await backup(config, outputRoot);
    const backupId = basename(backupDir);
    if (!/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(backupId))
      throw new DriveJobError(stage);
    stage = 'MANIFEST_INVALID';
    const manifest = await verifyLocal(backupDir);
    const contents = await readdir(backupDir);
    if (
      contents.length !== FILES.length + 1 ||
      contents.some((name) => name !== 'manifest.json' && !FILES.includes(name))
    )
      throw new DriveJobError('UNEXPECTED_BACKUP_CONTENT');
    const remoteBackup = `${root}/${backupId}`;
    if (config.dryRun) {
      await appendLog(
        config.logPath,
        'DRY_RUN',
        'PLAN_READY',
        'backup upload integrity retention restore-test',
      );
      return { backupId, dryRun: true };
    }

    stage = 'UPLOAD_FAILED';
    await rclone(['copy', backupDir, remoteBackup, '--create-empty-src-dirs']);
    stage = 'INTEGRITY_FAILED';
    await rclone(['check', '--download', backupDir, remoteBackup, '--one-way']);
    const uploadedManifest = await rclone([
      'cat',
      `${remoteBackup}/manifest.json`,
    ]);
    const localManifest = await readFile(
      join(backupDir, 'manifest.json'),
      'utf8',
    );
    if (uploadedManifest !== localManifest) throw new DriveJobError(stage);
    // The local manifest was verified before transfer; rclone's download check
    // compares each uploaded artifact byte-for-byte with that verified source.
    if (!manifest.files || Object.keys(manifest.files).length === 0)
      throw new DriveJobError(stage);

    const state = await readState(config.statePath);
    if (
      restoreIsDue(
        state,
        now,
        config.restoreIntervalDays || DEFAULT_RESTORE_INTERVAL_DAYS,
      )
    ) {
      stage = 'RESTORE_FAILED';
      await restoreTest(config, backupDir);
      await writeFile(
        config.statePath,
        JSON.stringify({ lastRestorePass: now.toISOString() }) + '\n',
        { mode: 0o600 },
      );
    }
    stage = 'RETENTION_FAILED';
    await pruneRemote(config, rclone, now);
    await appendLog(
      config.logPath,
      'PASS',
      'BACKUP_UPLOADED',
      `backup=${backupId}`,
    );
    return { backupId, dryRun: false };
  } catch (error) {
    const code = error instanceof DriveJobError ? error.code : stage;
    try {
      await appendLog(config.logPath, 'FAIL', code);
    } catch {
      throw new DriveJobError('LOG_WRITE_FAILED');
    }
    throw new DriveJobError(code, error);
  }
}

export function parseDriveJobConfig(
  env = process.env,
  args = process.argv.slice(2),
) {
  const dryRun = args.includes('--dry-run');
  if (args.some((arg) => arg !== '--dry-run'))
    throw new DriveJobError('CONFIG_INVALID');
  const config = {
    remote: env.BACKUP_DRIVE_REMOTE,
    folder: env.BACKUP_DRIVE_FOLDER,
    outRoot: env.BACKUP_OUT_ROOT,
    logPath: env.BACKUP_JOB_LOG,
    statePath: env.BACKUP_JOB_STATE,
    recipientFile: env.BACKUP_RECIPIENT_FILE,
    dbUrl: env.BACKUP_DB_URL,
    identityFile: env.BACKUP_IDENTITY_FILE,
    restoreLogPath: env.BACKUP_RESTORE_LOG,
    dryRun,
  };
  validateRemote(config.remote, config.folder);
  if (
    !config.outRoot ||
    !config.logPath ||
    !config.statePath ||
    !config.recipientFile
  )
    throw new DriveJobError('CONFIG_INVALID');
  return config;
}
