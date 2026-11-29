export interface DriveJobConfig {
  remote: string;
  folder: string;
  outRoot: string;
  logPath: string;
  statePath: string;
  recipientFile?: string;
  dbUrl?: string;
  identityFile?: string;
  restoreLogPath?: string;
  restoreIntervalDays?: number;
  dryRun?: boolean;
}
export class DriveJobError extends Error {
  code: string;
}
export function runDriveBackupJob(
  config: DriveJobConfig,
  overrides?: {
    backup?: (config: DriveJobConfig, outputRoot: string) => Promise<string>;
    rclone?: (args: string[]) => Promise<string>;
    restoreTest?: (config: DriveJobConfig, backupDir: string) => Promise<void>;
    verifyLocal?: (backupDir: string) => Promise<unknown>;
    now?: () => Date;
  },
): Promise<{ backupId: string; dryRun: boolean }>;
export function parseDriveJobConfig(
  env?: NodeJS.ProcessEnv,
  args?: string[],
): DriveJobConfig;
