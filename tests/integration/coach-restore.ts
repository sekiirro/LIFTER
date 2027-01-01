import type postgres from 'postgres';
import { cleanupAllowed } from './support/safety';

/**
 * For the coach tests that commit: the database is left as it was found, also after a failure.
 * Kept and put back: every row of one gym; all memberships, staff, seat limits and audit events; the sign-in rows of
 * the people named and of the gym's clients. People made in between are removed, with their sign-up claims. Safe only because the integration files run one at a time.
 * Refuses a database that is not disposable. A failure to put back fails the file.
 * `db` must hold one connection, as `sql()` does: the copies are temporary tables of that session.
 */
export async function keep(db: postgres.Sql, gym: string, people: string[]) {
  /* Before anything is written: the same rule that guards the fixtures' cleanup. */
  if (!cleanupAllowed(process.env))
    throw new Error(
      'These tests commit and rewrite rows: disposable stacks only',
    );
  const tables = await db<
    Array<{ name: string; cols: string; whole: boolean }>
  >`
    select format('%I.%I', n.nspname, c.relname) as name,
      string_agg(format('%I', a.attname), ', ' order by a.attnum) as cols,
      c.relname in ('workspace_memberships', 'staff_profiles', 'workspace_limits', 'audit_events') as whole
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    where n.nspname in ('public', 'app_private') and c.relkind in ('r', 'p') and not c.relispartition
      and (c.relname = 'staff_profiles' or exists (select 1 from pg_attribute w
        where w.attrelid = c.oid and w.attname = 'workspace_id' and not w.attisdropped))
    group by n.nspname, c.relname`;
  const [auth] = await db<Array<{ cols: string }>>`
    select string_agg(format('%I', attname), ', ' order by attnum) as cols from pg_attribute
    where attrelid = 'auth.users'::regclass and attnum > 0 and not attisdropped and attgenerated = ''`;
  /* A recovery link writes on the client's sign-in row, so the gym's clients are kept too. */
  const clients = await db<Array<{ id: string }>>`
    select auth_user_id as id from public.clients where workspace_id = ${gym} and auth_user_id is not null`;
  const ids = [...people, ...clients.map((c) => c.id)]
    .map((id) => `'${id}'::uuid`)
    .join(', ');
  const scope = (whole: boolean) =>
    whole ? 'true' : `workspace_id = '${gym}'::uuid`;

  for (const [i, t] of tables.entries())
    await db.unsafe(
      `create temp table kept_${i} as select ${t.cols} from ${t.name} where ${scope(t.whole)}`,
    );
  await db.unsafe(
    `create temp table kept_people as select ${auth!.cols} from auth.users where id in (${ids})`,
  );
  await db`create temp table kept_ids as select id from auth.users`;
  const [start] = await db`select now() as at`;

  const putBack = async () => {
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const [i, t] of tables.entries()) {
        const now = `select ${t.cols} from ${t.name} where ${scope(t.whole)}`;
        const print = (from: string) =>
          `(select coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from (${from}) x)`;
        const [same] = await tx.unsafe(
          `select ${print(now)} = ${print(`select * from kept_${i}`)} as same`,
        );
        if (same!.same) continue;
        await tx.unsafe(`delete from ${t.name} where ${scope(t.whole)}`);
        await tx.unsafe(
          `insert into ${t.name} (${t.cols}) overriding system value select ${t.cols} from kept_${i}`,
        );
      }
      const made = 'select id from auth.users except select id from kept_ids';
      await tx.unsafe(
        `delete from app_private.account_identifier_claims where auth_user_id in (${made})`,
      );
      await tx.unsafe(`delete from auth.identities where user_id in (${made})`);
      await tx.unsafe(
        `delete from auth.sessions where user_id in (${made}) or (user_id in (${ids}) and created_at >= '${(start!.at as Date).toISOString()}')`,
      );
      await tx.unsafe(`delete from auth.users where id in (${made})`);
      await tx.unsafe(`delete from auth.users where id in (${ids})`);
      await tx.unsafe(
        `insert into auth.users (${auth!.cols}) select ${auth!.cols} from kept_people`,
      );
    });
    for (const [i] of tables.entries()) await db.unsafe(`drop table kept_${i}`);
    await db`drop table kept_people, kept_ids`;
  };
  return async () => {
    try {
      await putBack();
    } catch (cause) {
      throw new Error('THE DATABASE IS NOT AS IT WAS FOUND: restore it', {
        cause,
      });
    }
  };
}
