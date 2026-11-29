export type WorkerMode = 'web' | 'cron';

export function writeWorkerSecretsFile(
  worker: string,
  outputPath: string,
  env?: Record<string, string | undefined>,
): Promise<void>;
