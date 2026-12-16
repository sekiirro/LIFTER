// Baseline and lock shared by global setup and the per-file hooks.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type postgres from 'postgres';
import { restoreCatalog, takeCatalog, type Catalog } from './catalog-snapshot';

/** Advisory lock: shared by normal files, exclusive while mutants may be live. */
const LOCK_KEY = 0x4c494654;

export async function acquireMutantLock(db: postgres.Sql, exclusive: boolean) {
  const deadline = Date.now() + 45_000;
  for (;;) {
    const [row] = exclusive
      ? await db`select pg_try_advisory_lock(${LOCK_KEY}) as locked`
      : await db`select pg_try_advisory_lock_shared(${LOCK_KEY}) as locked`;
    if (row?.locked) return;
    if (Date.now() > deadline)
      throw new Error('Timed out waiting for the integration mutant lock');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

type Baseline = { migrations: string; catalog: Catalog };

export function baselinePath(stack = process.env.LIFTER_SUPABASE_STACK) {
  return path.join(tmpdir(), 'lifter-integration', `baseline-${stack}.json`);
}

async function migrationFingerprint(db: postgres.Sql) {
  const [row] = await db`
    select count(*) || ':' || max(version) as value
    from supabase_migrations.schema_migrations`;
  return row!.value as string;
}

async function readBaseline(db: postgres.Sql): Promise<Baseline | null> {
  let text: string;
  try {
    text = await readFile(baselinePath(), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const baseline = JSON.parse(text) as Baseline;
  return baseline.migrations === (await migrationFingerprint(db))
    ? baseline
    : null;
}

export async function saveBaseline(db: postgres.Sql) {
  const baseline: Baseline = {
    migrations: await migrationFingerprint(db),
    catalog: await takeCatalog(db),
  };
  await mkdir(path.dirname(baselinePath()), { recursive: true });
  await writeFile(baselinePath(), JSON.stringify(baseline));
}

export async function dropBaseline() {
  await rm(baselinePath(), { force: true });
}

/** Restores the saved baseline; returns what had drifted. */
export async function restoreFromBaseline(
  db: postgres.Sql,
  applyFunction: (owner: string, definition: string) => Promise<void>,
): Promise<string[]> {
  const baseline = await readBaseline(db);
  if (!baseline) return [];
  return restoreCatalog(db, baseline.catalog, applyFunction);
}
