// Deletes the rows this run created. Ownership is explicit: user ids returned
// to this process's own create-user calls, and workspaces those users created.
import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { cleanupAllowed } from './safety';

export type RunLedger = { runId: string; userIds: Set<string> };

/** Records auth users created through the local API by this process. */
export function recordCreatedUsers(apiUrl: string, ledger: RunLedger) {
  const original = globalThis.fetch;
  const origin = new URL(apiUrl).origin;
  globalThis.fetch = async (input, init) => {
    const response = await original(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method =
      init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (
      response.ok &&
      method.toUpperCase() === 'POST' &&
      url.origin === origin &&
      /^\/auth\/v1\/(admin\/users|signup)$/.test(url.pathname)
    ) {
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as { id?: string; user?: { id?: string } } | null;
      const id = body?.user?.id ?? body?.id;
      if (id) ledger.userIds.add(id);
    }
    return response;
  };
  return () => {
    globalThis.fetch = original;
  };
}

type ForeignKey = {
  child: string;
  childColumns: string;
  parent: string;
  parentColumns: string;
  cascades: boolean;
};

export type CleanupReport = {
  skipped?: string;
  deleted: Record<string, number>;
  left: Record<string, string>;
};

/**
 * Children-first delete of each run workspace's graph, under the repo's
 * retention purge context. Each delete has its own savepoint: whatever a guard
 * trigger refuses (workspaces, staff profiles, audit rows) stays and is
 * reported. Nothing is bypassed.
 */
export async function cleanupFixtures(
  db: postgres.Sql,
  ledger: RunLedger,
  env: Record<string, string | undefined> = process.env,
): Promise<CleanupReport> {
  const report: CleanupReport = { deleted: {}, left: {} };
  if (!cleanupAllowed(env))
    return { ...report, skipped: 'cleanup skipped: protected stack' };
  if (!ledger.userIds.size) return report;
  const users = [...ledger.userIds];

  const keys = (await db`
    select k.conrelid::regclass::text as child,
      (select string_agg(quote_ident(a.attname), ',' order by u.i)
        from unnest(k.conkey) with ordinality u(n, i)
        join pg_attribute a on a.attrelid=k.conrelid and a.attnum=u.n) as "childColumns",
      k.confrelid::regclass::text as parent,
      (select string_agg(quote_ident(a.attname), ',' order by u.i)
        from unnest(k.confkey) with ordinality u(n, i)
        join pg_attribute a on a.attrelid=k.confrelid and a.attnum=u.n) as "parentColumns",
      k.confdeltype <> 'a' and k.confdeltype <> 'r' as cascades
    from pg_constraint k where k.contype='f'`) as unknown as ForeignKey[];

  await db.begin(async (tx) => {
    const attempt = async (label: string, statement: string) => {
      try {
        const result = await tx.savepoint((sp) => sp.unsafe(statement, []));
        if (result.count)
          report.deleted[label] =
            (report.deleted[label] ?? 0) + Number(result.count);
        delete report.left[label];
      } catch (error) {
        report.left[label] = (error as Error).message;
      }
    };

    // Purge context: only a PO this run created may open it.
    const userList = users.map((id) => `'${id}'::uuid`).join(',');
    const [owner] = await tx`
      select user_id from public.staff_profiles
      where role='platform_owner' and user_id in ${tx(users)} limit 1`;
    const purgeRunId = randomUUID();
    if (owner) {
      await tx`select set_config('request.jwt.claim.sub', ${owner.user_id as string}, true),
        set_config('request.jwt.claims', ${JSON.stringify({ sub: owner.user_id, role: 'authenticated' })}, true),
        set_config('app_private.retention_purge_run_id', ${purgeRunId}, true)`;
      await attempt(
        'purge context',
        `insert into app_private.retention_purge_runs(run_id, request_fingerprint, status)
          values ('${purgeRunId}', '${'0'.repeat(64)}', 'running')`,
      );
    }

    const purge = async (table: string, where: string, path: string[]) => {
      for (const key of keys) {
        if (key.parent !== table || key.cascades || path.includes(key.child))
          continue;
        const childWhere = `(${key.childColumns}) in (select ${key.parentColumns} from ${table} where ${where})`;
        const [exists] = await tx.unsafe(
          `select exists(select 1 from ${key.child} where ${childWhere}) as found`,
        );
        if (exists?.found) await purge(key.child, childWhere, [...path, table]);
      }
      await attempt(table, `delete from ${table} where ${where}`);
    };

    const workspaces = `created_by in (${userList})`;
    // Keep this deferred cycle inside the table-level savepoints below. The
    // current-version column is NOT NULL, so cleanup must report these
    // referenced synthetic rows instead of failing the whole transaction at
    // commit.
    await tx.unsafe(
      'set constraints workspace_exercises_current_version_fk immediate',
    );
    for (let pass = 0; pass <= keys.length; pass += 1) {
      const [root] = await tx.unsafe(
        `select exists(select 1 from public.workspaces where ${workspaces}) as found`,
      );
      if (!root?.found) break;
      const before = Object.values(report.deleted).reduce(
        (total, count) => total + count,
        0,
      );
      await purge('workspaces', workspaces, []);
      const after = Object.values(report.deleted).reduce(
        (total, count) => total + count,
        0,
      );
      // A later pass can remove a row that an earlier cyclic edge protected.
      if (after === before) break;
    }
    if (owner)
      await attempt(
        'app_private.retention_purge_runs',
        `delete from app_private.retention_purge_runs where run_id='${purgeRunId}'`,
      );
    // Users with remaining references stay; cascades cover their auth rows.
    for (const id of users)
      await attempt('auth.users', `delete from auth.users where id='${id}'`);
  });
  return report;
}

export function describeCleanup(runId: string, report: CleanupReport): string {
  if (report.skipped) return report.skipped;
  const deleted = Object.entries(report.deleted)
    .map(([table, count]) => `${table}=${count}`)
    .join(' ');
  const left = Object.keys(report.left).join(' ');
  return `fixture cleanup ${runId}: deleted ${deleted || 'nothing'}; left (guarded/referenced) ${left || 'nothing'}`;
}
