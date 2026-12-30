import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const rollback = new Error('rollback_draft_keys_test');
type Tx = ReturnType<typeof sql>;

const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx as unknown as Tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
const root = (tx: Tx) => tx.unsafe('reset role');
async function as(tx: Tx, user: string | null) {
  await root(tx);
  await tx`select set_config('request.jwt.claims', ${
    user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
}
/** The key, or the code of the refusal. */
async function key(
  tx: Tx,
  kind: string,
  gym: string | null = null,
  client: string | null = null,
): Promise<string> {
  let said = '';
  await (tx as unknown as TransactionSql)
    .savepoint(async (s) => {
      const [r] =
        await s`select public.device_draft_key(${kind}, ${gym}::uuid, ${client}::uuid) as k`;
      said = r!.k as string;
    })
    .catch((e: { code?: string }) => {
      said = e.code ?? 'other';
    });
  return said;
}
const NO = '42501';
const clientOf = async (tx: Tx, gym: string) =>
  (
    await tx`select id from public.clients where workspace_id = ${gym}::uuid order by created_at, id limit 1`
  )[0]!.id as string;

beforeAll(ownerGym);
afterAll(() => db.end());

describe('keys for unsaved work in a browser', () => {
  it('gives one key for one person and one place, the same every time', () =>
    inRollback(async (tx) => {
      const c = await clientOf(tx, GYM);
      const all = new Set<string>();
      for (const who of [OWNER, COACH, PLATFORM]) {
        await as(tx, who);
        const first = await key(tx, 'nutrition_plan', GYM, c);
        expect(Buffer.from(first, 'base64')).toHaveLength(32);
        expect(await key(tx, 'nutrition_plan', GYM, c)).toBe(first);
        all.add(first);
        all.add(await key(tx, 'workout_plan', GYM, c));
        all.add(await key(tx, 'nutrition_template', GYM));
        all.add(await key(tx, 'workout_template', GYM));
      }
      all.add(await key(tx, 'release'));
      all.add(await key(tx, 'tour'));
      expect(all.size).toBe(14);
    }));

  it('refuses everybody who may not save there', () =>
    inRollback(async (tx) => {
      const c = await clientOf(tx, GYM);
      for (const who of [OWNER, COACH]) {
        await as(tx, who);
        expect(await key(tx, 'release')).toBe(NO);
        expect(await key(tx, 'tour')).toBe(NO);
        for (const kind of ['nutrition_plan', 'workout_plan', 'secret', ''])
          expect(await key(tx, kind, GYM)).toBe(NO);
      }
      await as(tx, COACH);
      expect(await key(tx, 'nutrition_plan', OTHER_GYM, c)).toBe(NO);
      expect(await key(tx, 'workout_template', OTHER_GYM)).toBe(NO);
      // May work in both, but the client is not in that gym.
      await as(tx, PLATFORM);
      expect(await key(tx, 'nutrition_plan', OTHER_GYM, c)).toBe(NO);
      await as(tx, null);
      expect(await key(tx, 'nutrition_plan', GYM, c)).toBe(NO);
      expect(await key(tx, 'release')).toBe(NO);
    }));

  it('stops when the membership, the gym, the role or the account goes, and gives the same key when it is back', () =>
    inRollback(async (tx) => {
      const c = await clientOf(tx, GYM);
      const ask = async () => {
        await as(tx, COACH);
        const got = await key(tx, 'workout_plan', GYM, c);
        await root(tx);
        return got;
      };
      const had = await ask();
      expect(had).not.toBe(NO);
      await tx`set local session_replication_role = replica`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${PLATFORM}::uuid where user_id = ${COACH}::uuid and workspace_id = ${GYM}::uuid`;
      expect(await ask()).toBe(NO);
      await tx`update public.workspace_memberships set revoked_at = null, revoked_by = null where user_id = ${COACH}::uuid and workspace_id = ${GYM}::uuid`;
      expect(await ask()).toBe(had);
      await tx`update public.workspaces set suspended_at = now() where id = ${GYM}::uuid`;
      expect(await ask()).toBe(NO);
      await tx`update public.workspaces set suspended_at = null where id = ${GYM}::uuid`;
      await tx`update public.staff_profiles set role = 'sales' where user_id = ${COACH}::uuid`;
      expect(await ask()).toBe(NO);
      await tx`update public.staff_profiles set role = 'trainer' where user_id = ${COACH}::uuid`;
      expect(await ask()).toBe(had);
      await tx`delete from public.staff_profiles where user_id = ${COACH}::uuid`;
      expect(await ask()).toBe(NO);
    }));

  it('keeps the secret from every role of the app, and lets it go with the account', () =>
    inRollback(async (tx) => {
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const [r] =
          await tx`select has_table_privilege(${role}, 'app_private.device_draft_secrets', 'select, insert, update, delete, truncate, references, trigger') as may,
          has_function_privilege(${role}, 'public.device_draft_key(text,uuid,uuid)', 'execute') as ask,
          has_function_privilege(${role}, 'public.device_draft_place(text,uuid)', 'execute') as place`;
        const signedIn = role === 'authenticated';
        expect(r).toEqual({ may: false, ask: signedIn, place: signedIn });
      }
      const [on] =
        await tx`select confdeltype, confrelid::regclass::text as to from pg_constraint where conrelid = 'app_private.device_draft_secrets'::regclass and contype = 'f'`;
      expect(on).toEqual({ confdeltype: 'c', to: 'auth.users' });
      const [t] =
        await tx`select relrowsecurity from pg_class where oid = 'app_private.device_draft_secrets'::regclass`;
      expect(t!.relrowsecurity).toBe(true);
      await as(tx, COACH);
      const k = await key(tx, 'workout_template', GYM);
      await root(tx);
      const [s] =
        await tx`select encode(secret, 'base64') as s from app_private.device_draft_secrets where user_id = ${COACH}::uuid`;
      expect(s!.s).not.toBe(k);
      // Asking is not written down anywhere, with or without the key.
      const [log] =
        await tx`select count(*)::int as n from public.audit_events where details::text like ${`%${k}%`} or action like '%draft_key%'`;
      expect(log!.n).toBe(0);
    }));

  it('makes one secret when two tabs ask first at the same moment', async () => {
    await db`delete from app_private.device_draft_secrets where user_id = ${COACH}::uuid`;
    const ask = () =>
      db.begin(async (tx) => {
        await as(tx as unknown as Tx, COACH);
        const [r] =
          await tx`select public.device_draft_key('workout_template', ${GYM}::uuid) as k, pg_sleep(0.2)`;
        return r!.k as string;
      });
    const got = await Promise.all([ask(), ask(), ask()]);
    expect(new Set(got).size).toBe(1);
    await db`delete from app_private.device_draft_secrets where user_id = ${COACH}::uuid`;
  });

  it('says where an older copy belongs only to somebody who may work there', () =>
    inRollback(async (tx) => {
      const [plan] =
        await tx`select id, client_id, plan_kind from public.plan_roots where workspace_id = ${GYM}::uuid order by created_at, id limit 1`;
      const where = async (who: string, kind: string, id: string) => {
        await as(tx, who);
        const [r] =
          await tx`select public.device_draft_place(${kind}, ${id}::uuid) as p`;
        return r!.p as unknown;
      };
      const kind = plan!.plan_kind as string;
      expect(await where(COACH, kind, plan!.id as string)).toEqual({
        kind: `${kind}_plan`,
        workspace: GYM,
        client: plan!.client_id,
      });
      expect(
        await where(
          COACH,
          kind === 'workout' ? 'nutrition' : 'workout',
          plan!.id as string,
        ),
      ).toBeNull();
      expect(await where(COACH, kind, GYM)).toBeNull();
      await root(tx);
      await tx`set local session_replication_role = replica`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${PLATFORM}::uuid where user_id = ${COACH}::uuid and workspace_id = ${GYM}::uuid`;
      expect(await where(COACH, kind, plan!.id as string)).toBeNull();
    }));
});
