export type WorkerMode = 'web' | 'cron';

export function writeWorkerSecretsFile(
  worker: WorkerMode,
  outputPath: string,
  env?: Record<string, string | undefined>,
): Promise<void>;
