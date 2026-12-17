// Pure harness rules (no env or database imports, so unit tests can load them).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const TEST_TIMEOUT_MS = 30_000;
export const HOOK_TIMEOUT_MS = 60_000;

/** Server-side limits, all below the test timeout so no query outlives it. */
export const DB_TIMEOUTS = {
  statement_timeout: 25_000,
  lock_timeout: 20_000,
  idle_in_transaction_session_timeout: 25_000,
} as const;

/** `options` is understood by both postgres.js and libpq. */
export function hardenDbUrl(dbUrl: string): string {
  const url = new URL(dbUrl);
  if (url.searchParams.has('options')) return dbUrl;
  const options = Object.entries(DB_TIMEOUTS)
    .map(([key, value]) => `-c ${key}=${value}`)
    .join(' ');
  const separator = url.search ? '&' : '?';
  return `${dbUrl}${separator}options=${encodeURIComponent(options)}`;
}

/**
 * Fixture cleanup runs only on disposable stacks. C is always protected; A is
 * protected except as CI's throwaway stack. The caller must already have
 * verified that the target is local.
 */
export function cleanupAllowed(
  env: Record<string, string | undefined>,
): boolean {
  const stack = env.LIFTER_SUPABASE_STACK;
  if (stack === 'b' || stack === 'd' || stack === 'e' || stack === 's96')
    return true;
  return stack === 'a' && env.CI === 'true';
}

const SHARED_SCHEMA_MUTATION = new RegExp(
  [
    String.raw`\bcreate\s+(or\s+replace\s+)?(constraint\s+)?(function|trigger|policy|(unique\s+)?index)\s`,
    String.raw`\balter\s+(function|policy|table)\s`,
    String.raw`\bdrop\s+(function|trigger|policy|index)\s`,
    String.raw`\b(grant|revoke)\s+[\w ,()$\{\}]+?\s(on|to|from)\s+[\w."$]`,
    String.raw`\b(disable|enable)\s+trigger\b`,
    String.raw`\b(withCrashSafeFunctionMutant|applyFunctionDefinition)\b`,
  ].join('|'),
  'i',
);
/** Local fixtures whose DDL commits, so their importers are mutating files too. */
const COMMITTING_FIXTURES = /from '\.\/packages-fixture'/;

export function mutatesSharedSchema(source: string): boolean {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*(\/\/|--).*$/gm, '')
    // Importing a module is not a statement.
    .replace(/^import[\s\S]*?;$/gm, (statement) =>
      COMMITTING_FIXTURES.test(statement) ? statement : '',
    );
  return SHARED_SCHEMA_MUTATION.test(code) || COMMITTING_FIXTURES.test(code);
}

/** Every integration test file that runs in the serial mutant phase. */
export function listMutantFiles(root = process.cwd()): string[] {
  const directory = path.join(root, 'tests', 'integration');
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter(
      (file) =>
        file.endsWith('.test.ts') &&
        mutatesSharedSchema(readFileSync(path.join(directory, file), 'utf8')),
    )
    .map((file) => `tests/integration/${file}`)
    .sort();
}
