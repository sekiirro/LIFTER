import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type postgres from 'postgres';

/** Reapply C3 after file-hooks acquires the shared schema-mutation lock. */
export async function installClientMilestonesMigration(db: postgres.Sql) {
  const migration = await readFile(
    path.resolve(
      process.cwd(),
      'supabase/migrations/20270128120200_cp_client_milestones.sql',
    ),
    'utf8',
  );
  const overviewStart = migration.indexOf(
    'create or replace function public.client_portal_overview()',
  );
  if (overviewStart < 0) throw new Error('C3 overview definition not found');
  // A later CP migration owns the final overview shape on this worktree.
  await db.unsafe(migration.slice(0, overviewStart));
  await db`insert into supabase_migrations.schema_migrations(version,name)
    values ('20270128120200','cp_client_milestones')
    on conflict (version) do update set name=excluded.name`;
}
