#!/usr/bin/env node
/**
 * Runs the Vitest integration suite in verified reverse alphabetical file order.
 * Supports --shard=N/M (e.g., --shard=1/3) and writes a JSON proof artifact.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const shardArg = args.find((a) => a.startsWith('--shard='));
const outputArg = args.find((a) => a.startsWith('--output='));
const summaryArg = args.find((a) => a.startsWith('--summary='));

const [shardIndex, shardTotal] = shardArg
  ? shardArg
      .slice('--shard='.length)
      .split('/')
      .map((v) => Number.parseInt(v, 10))
  : [1, 1];

if (
  !Number.isInteger(shardIndex) ||
  !Number.isInteger(shardTotal) ||
  shardIndex < 1 ||
  shardIndex > shardTotal
) {
  throw new Error(`Invalid --shard value: ${shardArg}`);
}

const allFiles = readdirSync('tests/integration', { recursive: true })
  .filter((f) => typeof f === 'string' && f.endsWith('.test.ts'))
  .map((f) => ['tests/integration', ...f.split(/[\\/]/)].join('/'))
  .sort()
  .reverse();

if (allFiles.length === 0) {
  throw new Error('No integration test files discovered');
}

// Deterministic contiguous slice over the strictly reversed file list.
const chunkSize = Math.ceil(allFiles.length / shardTotal);
const start = (shardIndex - 1) * chunkSize;
const shardFiles = allFiles.slice(start, start + chunkSize);

if (shardFiles.length === 0) {
  throw new Error(`Empty reverse shard ${shardIndex}/${shardTotal}`);
}

console.log(
  `[reverse-order-db] Shard ${shardIndex}/${shardTotal}: ${shardFiles.length}/${allFiles.length} files (strict reverse alphabetical)`,
);
console.log(
  `[reverse-order-db] First: ${shardFiles[0]} | Last: ${shardFiles.at(-1)}`,
);

const reportPath =
  outputArg?.slice('--output='.length) ??
  join(process.env.RUNNER_TEMP || '.', `reverse-vitest-${shardIndex}.json`);

const vitestArgs = [
  'vitest',
  'run',
  '--config',
  'vitest.integration.config.ts',
  '--configLoader=runner',
  '--reporter=default',
  '--reporter=json',
  `--outputFile=${reportPath}`,
  ...shardFiles,
];

const res = spawnSync('npx', vitestArgs, {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

let passed = 0;
let failed = 0;
let skipped = 0;
let executedFiles = [];
try {
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  passed = report.numPassedTests ?? 0;
  failed = report.numFailedTests ?? 0;
  skipped = report.numPendingTests ?? 0;
  executedFiles = (report.testResults ?? []).map((r) => r.name);
} catch {
  // Handled by exit status check below.
}

const summary = {
  mode: 'reverse-order',
  shard: `${shardIndex}/${shardTotal}`,
  totalDiscoveredFiles: allFiles.length,
  shardFileCount: shardFiles.length,
  firstFile: shardFiles[0],
  lastFile: shardFiles.at(-1),
  orderedFiles: shardFiles,
  executedFileCount: executedFiles.length,
  passed,
  failed,
  skipped,
  exitCode: res.status ?? 1,
};

if (summaryArg) {
  writeFileSync(
    summaryArg.slice('--summary='.length),
    JSON.stringify(summary, null, 2),
  );
}

console.log(
  `[reverse-order-db] Summary: passed=${passed} failed=${failed} skipped=${skipped} files=${executedFiles.length}`,
);

if ((res.status ?? 1) !== 0 || failed > 0 || passed === 0) {
  process.exit(res.status || 1);
}
