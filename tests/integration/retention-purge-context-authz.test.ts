import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { clientContext, graph, sql } from './registration-approval-fixture';

const db = sql();
const rollback = new Error('rollback purge context authorization probe');
type ApiRole = 'authenticated' | 'anon' | 'service_role';

afterAll(() => db.end());

it('denies a non-PO forged purge run context and direct helper calls', async () => {
  const f = await clientContext();
  const runId = randomUUID();
  const outsiderId = f.trainerA.userId;
  let denied = false;

  try {
    await db.begin(async (tx) => {
      await graph(tx, f);
      await tx`create temporary table purge_context_authz_probe(id integer primary key)`;
      await tx`insert into pg_temp.purge_context_authz_probe values (1)`;
      await tx`
        insert into app_private.retention_purge_allowlist(table_oid,can_delete,can_update,traverse)
        values ('pg_temp.purge_context_authz_probe'::regclass::oid,true,false,false)
      `;
      await tx.unsafe(`create function pg_temp.retention_purge_authz_probe_guard()
        returns trigger language plpgsql security invoker set search_path = '' as $$
        begin
          if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid,'DELETE') then
            return old;
          end if;
          raise exception 'immutable row' using errcode = '23514';
        end $$`);
      await tx`create trigger retention_purge_authz_probe_guard
        before delete on pg_temp.purge_context_authz_probe
        for each row execute function pg_temp.retention_purge_authz_probe_guard()`;
      await tx`
        insert into app_private.retention_purge_runs(run_id,request_fingerprint,status)
        values (${runId}::uuid,${'a'.repeat(64)},'running')
      `;
      await tx`select set_config('app_private.retention_purge_run_id',${runId},true)`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: outsiderId, role: 'authenticated' })},true)`;
      try {
        await tx`delete from pg_temp.purge_context_authz_probe where id=1`;
      } catch (error) {
        expect(error).toMatchObject({ code: '23514' });
        denied = true;
      }
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }

  expect(
    denied,
    'a forged run id must not bypass the existing DELETE guard',
  ).toBe(true);

  for (const role of ['anon', 'service_role'] satisfies ApiRole[]) {
    let allowed = false;
    try {
      await db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ role })},true)`;
        await tx.unsafe(`set local role ${role}`);
        try {
          const [row] = await tx`
            select app_private.retention_purge_context_allows(
              'app_private.account_deletion_intents'::regclass::oid,'DELETE'
            ) as allowed
          `;
          allowed = row!.allowed as boolean;
        } catch (error) {
          if ((error as { code?: string }).code !== '42501') throw error;
        }
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    expect(
      allowed,
      `${role} without a PO identity cannot open purge context`,
    ).toBe(false);
  }
});

it('kills removal of the PO identity and run-owner checks', async () => {
  const f = await clientContext();
  let deleted = 0;

  try {
    await db.begin(async (tx) => {
      const [original] = await tx`
        select pg_catalog.pg_get_functiondef(
          'app_private.retention_purge_context_allows(oid,text)'::regprocedure
        ) as definition
      `;
      const definition = original!.definition as string;
      const mutant = definition
        .replace(
          'and auth.uid() is not null\n    and app_private.is_platform_owner()',
          'and true',
        )
        .replace('and r.started_by_user_id = auth.uid()', 'and true');
      expect(mutant, 'the PO identity checks exist').not.toBe(definition);
      await tx.unsafe(mutant);

      await graph(tx, f);
      await tx`create temporary table purge_context_authz_mutation_probe(id integer primary key)`;
      await tx`insert into pg_temp.purge_context_authz_mutation_probe values (1)`;
      await tx`
        insert into app_private.retention_purge_allowlist(table_oid,can_delete,can_update,traverse)
        values ('pg_temp.purge_context_authz_mutation_probe'::regclass::oid,true,false,false)
      `;
      await tx.unsafe(`create function pg_temp.retention_purge_authz_mutation_guard()
        returns trigger language plpgsql security invoker set search_path = '' as $$
        begin
          if tg_op = 'DELETE' and app_private.retention_purge_context_allows(tg_relid,'DELETE') then
            return old;
          end if;
          raise exception 'immutable row' using errcode = '23514';
        end $$`);
      await tx`create trigger retention_purge_authz_mutation_guard
        before delete on pg_temp.purge_context_authz_mutation_probe
        for each row execute function pg_temp.retention_purge_authz_mutation_guard()`;
      const runId = randomUUID();
      await tx`
        insert into app_private.retention_purge_runs(run_id,request_fingerprint,status)
        values (${runId}::uuid,${'a'.repeat(64)},'running')
      `;
      await tx`select set_config('app_private.retention_purge_run_id',${runId},true)`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.trainerA.userId, role: 'authenticated' })},true)`;
      deleted = await tx`
        delete from pg_temp.purge_context_authz_mutation_probe where id=1
        returning id
      `.then((rows) => rows.length);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }

  expect(deleted).toBe(1);
  expect(() => expect(deleted).toBe(0)).toThrow();
});
