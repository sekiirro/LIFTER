export const TEMPLATE_KEYS: readonly string[];
export const MANAGEMENT_API_BASE: string;

export interface TemplateConfigEntry {
  key: string;
  subject: string;
  contentPath: string;
}

export interface DeployOptions {
  apply: boolean;
  releaseSha: string | null;
  backupDir: string | null;
  rollbackDir: string | null;
  otpExpiry: number | null;
  repoRoot: string | null;
}

export interface FieldDiffRow {
  field: string;
  kind: 'string' | 'number';
  status: 'changed' | 'unchanged';
  currentValue: number | null;
  targetValue: number | null;
  currentSha256: string | null;
  targetSha256: string | null;
}

export function contentFieldName(key: string): string;
export function subjectFieldName(key: string): string;
export function sha256Hex(input: string | Uint8Array): string;
export function parseEmailTemplatesConfig(
  tomlText: string,
): TemplateConfigEntry[];
export function parseArgs(argv: string[]): DeployOptions;
export function loadDesiredFromRepo(
  repoRoot: string,
  otpExpiry?: number | null,
): Promise<Record<string, string | number>>;
export function writeBackup(
  backupDir: string,
  config: Record<string, unknown>,
): Promise<void>;
export function readBackup(backupDir: string): Promise<Record<string, string>>;
export function diffFields(
  currentConfig: Record<string, unknown>,
  desiredPayload: Record<string, string | number>,
): FieldDiffRow[];
export function runDeployEmailTemplates(params?: {
  argv?: string[];
  env?: Record<string, string | undefined>;
  fetchFn?: typeof globalThis.fetch;
  getHeadSha?: (repoRoot: string) => string;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}): Promise<number>;
