// Hermetic stand-in for the backup/restore Node job used by dpapi-launch tests.
// It never contacts a database or Drive; it only records what the launcher gave it.
import { readFileSync, writeFileSync } from 'node:fs';

const idx = process.argv.indexOf('--identity-file');
const identityPath = idx >= 0 ? process.argv[idx + 1] : null;
let identity = null;
if (identityPath) {
  try {
    identity = readFileSync(identityPath, 'utf8');
  } catch {
    identity = null;
  }
}

writeFileSync(
  process.env.DPAPI_TEST_TRACE,
  `${JSON.stringify(
    {
      dbSet: Boolean(process.env.BACKUP_DB_URL),
      dbMatches: process.env.BACKUP_DB_URL === process.env.DPAPI_TEST_EXPECTED,
      identityPath,
      identity,
      args: process.argv.slice(2),
    },
    null,
    2,
  )}\n`,
);
console.log('CHILD_JOB_OK');
