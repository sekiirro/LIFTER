import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

const db = sql();
const WS_CAIRO = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const WS_ALEX = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const WO_UID = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PO_UID = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const TR_UID = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const rollback = new Error('rollback_wo_client_list_test');
type Tx = ReturnType<typeof sql>;
type Json = Record<string, unknown>;
type Place = {
  status: string;
  total: number;
  position: number | null;
  me: { name: string; code?: string } | null;
  prev: { id: string } | null;
  next: { id: string } | null;
  page: number;
  start: string | null;
  after: string | null;
  clients: { clientId: string; workspaceId: string }[];
};

async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await expect(
    db.begin(async (tx) => {
      await fn(tx as unknown as Tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}
async function as(tx: Tx, user: string | null) {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${
    user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe('set local role authenticated');
}
/** People who are alike in everything but their names and ids. */
async function copies(tx: Tx, ws: string, many: number) {
  await tx`set local session_replication_role = replica`;
  const made = await tx`
    insert into public.clients select (jsonb_populate_record(null::public.clients, to_jsonb(c) || jsonb_build_object(
      'id', gen_random_uuid(), 'workspace_id', ${ws}::text, 'name', 'Tie ' || g, 'telegram_username', null, 'auth_user_id', gen_random_uuid(), 'registration_link_id', gen_random_uuid(), 'email_normalized', gen_random_uuid() || '@example.test',
      'username_normalized', 'tie' || g || substr(md5(random()::text), 1, 8), 'phone_e164', '+2019' || lpad(g::text, 8, '0'),
      'client_code', translate(upper(lpad(to_hex(700000 + g), 8, '2')), '01', 'XY')))).*
    from public.clients c, generate_series(1, ${many}::int) g
    where c.id = (select id from public.clients where workspace_id = ${WS_CAIRO}::uuid and approval_state = 'approved' and deletion_state = 'active' order by id limit 1)
    returning id`;
  await tx`set local session_replication_role = origin`;
  return made;
}
/** A third of them missed two weeks, a third missed them and sent this one, the rest owe nothing: both reads say the same. */
async function weeks(tx: Tx, clients: string[]) {
  await tx`set local session_replication_role = replica`;
  const some = clients.filter((_, i) => i % 3 < 2),
    sent = clients.filter((_, i) => i % 3 === 1);
  await tx`
    insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
      occurrence_key, client_deadline_at, policy_id, configured_by)
    select p.workspace_id, c.id, p.form_id, p.version_number, 'test', '{}'::jsonb,
      'weekly_checkin:' || to_char(now() - n * interval '7 days', 'YYYY-MM-DD'), now() + interval '1 day' - n * interval '7 days', p.id, p.configured_by
    from app_private.form_assignment_policies p cross join unnest(${some}::uuid[]) c(id) cross join generate_series(0, 2) n
    where p.workspace_id = ${WS_CAIRO}::uuid and p.trigger_kind = 'weekly_checkin' and (n > 0 or c.id = any(${sent}::uuid[]))`;
  await tx`
    insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
    select a.workspace_id, a.id, 1, now() - interval '2 hours' from public.form_assignments a
    where a.client_id = any(${sent}::uuid[]) and a.occurrence_key = 'weekly_checkin:' || to_char(now(), 'YYYY-MM-DD')`;
  await tx`set local session_replication_role = origin`;
}
/** The refusal, without ending the transaction it happened in. */
async function refused(tx: Tx, ask: (t: Tx) => Promise<unknown>) {
  let code = '';
  await (tx as unknown as TransactionSql)
    .savepoint((s) => ask(s as unknown as Tx))
    .catch((e: { code?: string }) => {
      code = e.code ?? 'other';
    });
  return code;
}
const query = (over: Json = {}, limit = 4) => ({
  search_tokens: [],
  filters: {},
  sort: { field: 'urgency', direction: 'asc' },
  page: { limit, cursor: null },
  ...over,
});
const place = async (
  tx: Tx,
  ws: string,
  q: Json,
  client: string | null = null,
  page: number | null = null,
) => {
  const [r] =
    await tx`select public.wo_client_place(${ws}::uuid, ${tx.json(q as never)}::jsonb, ${client}::uuid, ${page}::int) as v`;
  return r!.v as Place;
};

beforeAll(ownerGym);
afterAll(() => db.end());

describe("the gym owner's client list (20270330004000)", () => {
  it('turns every page both ways: everybody once, in the order the paged read gives', async () => {
    await inRollback(async (tx) => {
      /* Thirty people who wait equally long: only their ids keep them apart. */
      const made = await copies(tx, WS_CAIRO, 30);
      await weeks(
        tx,
        made.map((c) => c.id as string),
      );
      await as(tx, WO_UID);
      for (const field of ['urgency', 'expiry', 'status', 'package'])
        for (const direction of ['asc', 'desc']) {
          const q = query({ sort: { field, direction } }),
            first = await place(tx, WS_CAIRO, q, null, 0),
            pages = Math.ceil(first.total / 4),
            byPage: string[] = [],
            byCursor: string[] = [];
          let cursor: string | null = null;
          for (let i = 0; i < pages; i += 1) {
            const at = await place(tx, WS_CAIRO, q, null, i);
            expect(at.page).toBe(i);
            expect(at.start).toBe(cursor);
            byPage.push(...at.clients.map((c) => c.clientId));
            const [r] =
              await tx`select public.staff_client_directory_v2(${WS_CAIRO}::uuid, ${tx.json({ ...q, page: { limit: 4, cursor } } as never)}::jsonb) as v`;
            const v = r!.v as {
              clients: { clientId: string }[];
              next_cursor: string | null;
            };
            byCursor.push(...v.clients.map((c) => c.clientId));
            expect(at.after).toBe(v.next_cursor);
            cursor = v.next_cursor;
          }
          expect(byPage).toEqual(byCursor);
          expect(new Set(byPage).size).toBe(first.total);
          expect(byPage).toHaveLength(first.total);
        }
    });
  });

  it('finds one client, their neighbours and their page; a page that is gone opens the last one', async () => {
    await inRollback(async (tx) => {
      await as(tx, WO_UID);
      const q = query({}, 2),
        all = await place(tx, WS_CAIRO, query({}, 100), null, 0),
        ids = all.clients.map((c) => c.clientId),
        i = Math.min(3, ids.length - 2);
      const at = await place(tx, WS_CAIRO, q, ids[i]!, 0);
      expect(at).toMatchObject({
        total: all.total,
        position: i + 1,
        page: Math.floor(i / 2),
        prev: { id: ids[i - 1] },
        next: { id: ids[i + 1] },
      });
      expect(at.clients.map((c) => c.clientId)).toContain(ids[i]);
      expect(at.me?.code).toMatch(/^[A-Z0-9]{8}$/);
      const past = await place(tx, WS_CAIRO, q, null, 9999);
      expect(past.page).toBe(Math.ceil(all.total / 2) - 1);
      expect(past.after).toBeNull();
      expect(past.clients.length).toBeGreaterThan(0);
    });
  });

  it('keeps to the gym it was opened for', async () => {
    await inRollback(async (tx) => {
      const [far] = await copies(tx, WS_ALEX, 1);
      const [near] =
        await tx`select id from public.clients where workspace_id = ${WS_CAIRO}::uuid and deletion_state = 'active' limit 1`;
      await as(tx, WO_UID);
      expect(
        await refused(tx, (t) => place(t, WS_ALEX, query(), null, 0)),
      ).toBe('42501');
      expect(
        await refused(
          tx,
          (t) =>
            t`select public.wo_client_rows(${WS_ALEX}::uuid, array[${far!.id as string}]::uuid[])`,
        ),
      ).toBe('42501');
      /* Another gym's person, asked for through the own door: no name, no place, no drawing. */
      const at = await place(tx, WS_CAIRO, query(), far!.id as string, 0);
      expect(at.me).toBeNull();
      expect(at.position).toBeNull();
      const [rows] =
        await tx`select public.wo_client_rows(${WS_CAIRO}::uuid, array[${far!.id as string}, ${near!.id as string}]::uuid[]) as v`;
      const v = rows!.v as { rows: { id: string }[] };
      expect(v.rows.map((r) => r.id)).toEqual([near!.id]);
      expect(JSON.stringify(v)).not.toMatch(/"(price|cur|payments|extra)"/);
      /* A question that names a gym itself is refused, also when it is the right one. */
      for (const ws of [WS_ALEX, WS_CAIRO])
        expect(
          (
            await place(
              tx,
              WS_CAIRO,
              query({ filters: { workspaceIds: [ws] } }),
              null,
              0,
            )
          ).status,
        ).toBe('invalid_input');
    });
  });

  it('has no door for a trainer, somebody signed out or a stranger, and none to the shared readers', async () => {
    await inRollback(async (tx) => {
      for (const who of [TR_UID, null, randomUUID()]) {
        await as(tx, who);
        expect(
          await refused(tx, (t) => place(t, WS_CAIRO, query(), null, 0)),
        ).toBe('42501');
        expect(
          await refused(
            tx,
            (t) => t`select public.wo_client_rows(${WS_CAIRO}::uuid, '{}')`,
          ),
        ).toBe('42501');
      }
      await as(tx, WO_UID);
      for (const call of [
        'select app_private.client_list_facts(null, $1::uuid[])',
        'select public.po_client_rows($1::uuid[])',
      ])
        expect(await refused(tx, (t) => t.unsafe(call, ['{}']))).toBe('42501');
      expect(
        await refused(
          tx,
          (t) =>
            t`select public.po_client_place(${t.json(query() as never)}::jsonb)`,
        ),
      ).toBe('42501');
    });
  });

  it('stays bounded, and the Platform Owner reads the same list through either door', async () => {
    await inRollback(async (tx) => {
      await as(tx, WO_UID);
      const many = Array.from({ length: 51 }, () => randomUUID());
      const [r] =
        await tx`select public.wo_client_rows(${WS_CAIRO}::uuid, ${many}::uuid[]) as v`;
      expect((r!.v as Json).status).toBe('invalid_input');
      const own = await place(tx, WS_CAIRO, query(), null, 1);
      await as(tx, PO_UID);
      const [p] =
        await tx`select public.po_client_place(${tx.json(query({ filters: { workspaceIds: [WS_CAIRO] } }) as never)}::jsonb, null, 1) as v`;
      const po = p!.v as Place;
      expect(po.total).toBe(own.total);
      expect(po.clients.map((c) => c.clientId)).toEqual(
        own.clients.map((c) => c.clientId),
      );
    });
  });

  /* 20270330024000: in a gym of 10,000 the older wording compared everybody with everybody, 1.9 s instead of 0.4. */
  it('looks up who is running once, and answers as the older wording does', async () => {
    await inRollback(async (tx) => {
      const made = await copies(tx, WS_CAIRO, 30);
      await weeks(
        tx,
        made.map((c) => c.id as string),
      );
      const now =
          "w.client_id = any (array(select s.client_id from stands s where s.status = 'active'))",
        before =
          "(w.workspace_id, w.client_id) in (select s.workspace_id, s.client_id from stands s where s.status = 'active')";
      const [d] =
        await tx`select pg_get_functiondef('app_private.po_client_list(jsonb)'::regprocedure) as v`;
      expect((d!.v as string).split(now)).toHaveLength(2);
      await tx.unsafe(
        (d!.v as string)
          .replace(now, before)
          .replace('app_private.po_client_list(', 'app_private.zz_older('),
      );
      for (const filters of [{}, { workspaceIds: [WS_CAIRO] }]) {
        const q = tx.json({ ...query({}), filters } as never);
        const [r] = await tx`
          with n as (select x::text as r from app_private.po_client_list(${q}::jsonb) x), o as (select x::text as r from app_private.zz_older(${q}::jsonb) x)
          select (select count(*)::int from n) as many, (select count(*)::int from ((table n except all table o) union all (table o except all table n)) z) as different`;
        expect(r!.many).toBeGreaterThanOrEqual(30);
        expect(r!.different).toBe(0);
      }
    });
  });

  it('names the same coaches and counts the same people without one as asking client by client', async () => {
    await inRollback(async (tx) => {
      const [slow] = await tx`
        select (select count(*)::int from public.clients c where c.workspace_id = ${WS_CAIRO}::uuid and c.approval_state = 'approved' and c.deletion_state = 'active'
            and app_private.current_assigned_trainer(c.workspace_id, c.id) is null) as without,
          (select coalesce(jsonb_agg(p.user_id order by p.display_name, p.user_id), '[]') from public.staff_profiles p where p.user_id in (
            select app_private.current_assigned_trainer(c.workspace_id, c.id) from public.clients c where c.workspace_id = ${WS_CAIRO}::uuid)) as coaches`;
      await as(tx, WO_UID);
      const [f] =
        await tx`select public.staff_client_trainer_facets(${WS_CAIRO}::uuid) as v`;
      const v = f!.v as {
        trainers: { id: string }[];
        unassigned_count: number;
      };
      expect(v.unassigned_count).toBe(slow!.without);
      expect(v.trainers.map((t) => t.id)).toEqual(slow!.coaches);
      await as(tx, TR_UID);
      const [own] =
        await tx`select public.staff_client_trainer_facets(${WS_CAIRO}::uuid) as v`;
      for (const t of (own!.v as { trainers: { id: string }[] }).trainers)
        expect(t.id).toBe(TR_UID);
    });
  });
});
