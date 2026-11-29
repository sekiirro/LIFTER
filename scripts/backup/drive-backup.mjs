import {
  DriveJobError,
  parseDriveJobConfig,
  runDriveBackupJob,
} from './lib/drive-job.mjs';

try {
  const result = await runDriveBackupJob(parseDriveJobConfig());
  console.log(result.dryRun ? 'DRIVE_BACKUP_DRY_RUN' : 'DRIVE_BACKUP_COMPLETE');
} catch (error) {
  const code = error instanceof DriveJobError ? error.code : 'JOB_FAILED';
  console.error(`DRIVE_BACKUP_FAILED ${code}`);
  process.exitCode = 1;
}
