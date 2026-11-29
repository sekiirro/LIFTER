import { appendFile, mkdir, readFile, readdir } from 'node:fs/promises';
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

// The nightly job never handles the age identity. Restore verification is an
// explicit PO-attended action (dpapi-launch.ps1 -Mode RestoreTest) that appends
// `timestamp<TAB>backup-id<TAB>PASS<TAB>OK` to the restore log. The nightly job
// only records that evidence; it never reads or requires the private key.
async function restoreEvidence(config, now) {
  if (!config.restoreLogPath) return null;
  let text;
  try {
    text = await readFile(config.restoreLogPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new DriveJobError('RESTORE_EVIDENCE_READ_FAILED');
  }
  const intervalDays =
    config.restoreIntervalDays || DEFAULT_RESTORE_INTERVAL_DAYS;
  let latest = null;
  for (const line of text.split(/\r?\n/)) {
    const [timestamp, , status, code] = line.split('\t');
    if (status !== 'PASS' || code !== 'OK') continue;
    const when = Date.parse(timestamp || '');
    if (!Number.isFinite(when)) continue;
    if (latest === null || when > latest) latest = when;
  }
  if (latest === null || now.getTime() - latest >= intervalDays * 86400000)
    return null;
  return new Date(latest).toISOString();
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

    // Identity-free custody: record the result of the PO-attended restore test
    // instead of running it (and therefore never reading the private key here).
    stage = 'RESTORE_EVIDENCE_FAILED';
    const evidence = await restoreEvidence(config, now);
    if (evidence) {
      await appendLog(
        config.logPath,
        'PASS',
        'RESTORE_EVIDENCE',
        `at=${evidence}`,
      );
    } else {
      await appendLog(config.logPath, 'INFO', 'RESTORE_EVIDENCE_MISSING');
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
