// Hooks registered around every integration test file.
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll } from 'vitest';
import { applyFunctionDefinition } from '../function-drift-guard';
import { loadEnv } from '../harness';
import {
  cleanupFixtures,
  describeCleanup,
  recordCreatedUsers,
  type RunLedger,
} from './fixture-cleanup';
import { acquireMutantLock, restoreFromBaseline } from './schema-guard';

export function registerFileHooks({ mutant }: { mutant: boolean }) {
  // loadEnv also puts the server-side timeouts on DB_URL, before the test
  // module opens any connection.
  const { apiUrl, dbUrl } = loadEnv();
  const ledger: RunLedger = { runId: randomUUID(), userIds: new Set() };
  const restoreFetch = recordCreatedUsers(apiUrl, ledger);
  let db: postgres.Sql | undefined;

  beforeAll(async () => {
    db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
    await acquireMutantLock(db, mutant);
  });

  // Registered first, so it runs after the file's own afterAll hooks.
  afterAll(async () => {
    restoreFetch();
    if (!db) return;
    // A separate connection: the one above only holds the lock.
    const work = postgres(dbUrl, { max: 1, connect_timeout: 10 });
    const errors: unknown[] = [];
    try {
      if (mutant) {
        const drift = await restoreFromBaseline(work, (owner, definition) =>
          applyFunctionDefinition(work, owner, definition),
        );
        if (drift.length)
          errors.push(
            new Error(
              `This file left schema drift (restored): ${drift.join(', ')}`,
            ),
          );
      }
      const report = await cleanupFixtures(work, ledger);
      console.log(describeCleanup(ledger.runId, report));
    } catch (error) {
      errors.push(error);
    } finally {
      await work.end({ timeout: 5 });
      await db.end({ timeout: 5 });
    }
    if (errors.length) throw new AggregateError(errors, String(errors[0]));
  });
}
