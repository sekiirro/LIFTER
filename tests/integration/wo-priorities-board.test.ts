import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';

type Tx = ReturnType<typeof sql>;
type Person = { id: string; event: string; name: string; at: string };
type Row = {
  key: string;
  hands: string;
  n: number;
  fresh: number;
  people: Person[];
  spread?: Record<string, number>;
  days?: Record<string, number>;
};
type Board = {
  status: string;
  unread: number;
  rows: Row[];
  asked: { key: string; person: Person } | null;
};

const undo = new Error('undo');
async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await expect(
    db.begin(async (tx) => {
      await fn(tx as unknown as Tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
}
async function as(tx: Tx, user: string | null) {
  await tx`select set_config('request.jwt.claims', ${
    user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe('set local role authenticated');
}
const board = async (
  tx: Tx,
  search: string | null = null,
  fresh = false,
  item: string | null = null,
  gym = GYM,
) =>
  (
    await tx`select public.read_priorities_board(${gym}::uuid, ${search}, ${fresh}, ${item}) as v`
  )[0]!.v as Board;
const people = async (
  tx: Tx,
  row: string,
  part: string,
  skip: number,
  search: string | null = null,
) =>
  (
    await tx`select public.read_priorities_people(${GYM}::uuid, ${row}, ${part}, ${skip}, ${search}) as v`
  )[0]!.v as { status: string; people: Person[] };
const read = async (tx: Tx, keys: string[], gym = GYM) =>
  (
    await tx`select public.set_priorities_read(${gym}::uuid, ${keys}::text[]) as v`
  )[0]!.v as { status: string; marked?: number };
const sum = (b: Board, hands: string) =>
  b.rows.filter((r) => r.hands === hands).reduce((n, r) => n + r.n, 0);

/** Forty-five people who registered, one an hour apart, the oldest ten days ago. */
async function pending(tx: Tx) {
  await tx`set local session_replication_role = replica`;
  const ids = Array.from({ length: 45 }, () => randomUUID());
  await tx`
    insert into public.clients
    select (jsonb_populate_record(null::public.clients, to_jsonb(c) || jsonb_build_object(
      'id', x.id, 'name', case when x.n = 44 then 'أحمد Zebra' else 'Line person ' || x.n end,
      'username_normalized', 'line_' || x.n || '_' || left(x.id::text, 8),
      'telegram_username', null, 'auth_user_id', gen_random_uuid(), 'registration_link_id', gen_random_uuid(), 'phone_e164', '+2011' || lpad(x.n::text, 8, '7'), 'email_normalized', 'line-' || x.n || '@example.test', 'client_code', 'GNRS' || translate(lpad(x.n::text, 4, 'Z'), '01', 'AB'),
      'approval_state', 'pending-approval',
      'created_at', now() - interval '10 days' + x.n * interval '1 hour'))).*
    from (select * from public.clients where workspace_id = ${GYM}::uuid and approval_state = 'pending-approval' limit 1) c
    cross join unnest(${ids}::uuid[]) with ordinality x(id, n)`;
  await tx`set local session_replication_role = origin`;
  return ids;
}

beforeAll(ownerGym);
afterAll(() => db.end());

describe('Priorities of one gym as a board (20270330005000)', () => {
  it('counts exactly what Home and the menu count, and nobody twice', async () => {
    await inRollback(async (tx) => {
      await pending(tx);
      await as(tx, OWNER);
      const b = await board(tx);
      const [home] =
        await tx`select public.wo_home_turns(${GYM}::uuid) as v, public.read_priorities_summary(${GYM}::uuid) as s`;
      expect(b.status).toBe('ok');
      expect(sum(b, 'you')).toBe(home!.v.you.count);
      expect(sum(b, 'you')).toBe(home!.s.your_turn);
      expect(sum(b, 'coach')).toBe(home!.v.coaches.waiting_total);
      for (const r of b.rows) {
        expect(r.people.length).toBe(Math.min(8, r.n));
        const all = Object.values(r.spread ?? r.days ?? {});
        if (all.length) expect(all.reduce((x, y) => x + y, 0)).toBe(r.n);
      }
      /* Everything of the bell that waits for staff stands on the board under the same key. */
      const feed = await tx`
        select e->>'event_key' as key from jsonb_array_elements(public.read_priorities(${GYM}::uuid, null, 100)->'items') e
        where e->>'event_key' ~ '^(approval|payment|plan|review):' and e->>'event_key' not like '%:none'`;
      const keys = new Set<string>();
      for (const r of b.rows)
        for (let skip = 0; skip < r.n; skip += 20)
          for (const p of (await people(tx, r.key, 'all', skip)).people)
            keys.add(p.event);
      for (const f of feed) expect(keys).toContain(f.key);
    });
  });

  it('and the bell the same: one number, one list, one mark (20270330032000)', async () => {
    await inRollback(async (tx) => {
      /* One client with a plan and a check-in waiting, one with this week's check-in not sent yet, and an open swap of which this
         owner was never told. */
      await tx`set local session_replication_role = replica`;
      const free = await tx`
        select c.id, exists (select 1 from app_private.wo_priorities_work(${GYM}::uuid) w where w.client_id = c.id and w.kind = 'plan') as plan
        from public.clients c where c.workspace_id = ${GYM}::uuid and c.approval_state = 'approved' and c.deletion_state = 'active' order by c.id`;
      const planned = free.find((c) => c.plan);
      const both = (planned ?? free[0]!).id as string,
        unsent = free.find((c) => !c.plan && c.id !== both)!.id as string;
      await tx`delete from public.form_assignments a using app_private.form_assignment_policies p
        where p.id = a.policy_id and p.trigger_kind = 'weekly_checkin' and a.workspace_id = ${GYM}::uuid`;
      const weeks = await tx`
        insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
          occurrence_key, client_deadline_at, policy_id, configured_by)
        select p.workspace_id, c.id, p.form_id, p.version_number, 'test', '{}'::jsonb,
          'weekly_checkin:' || to_char(now(), 'YYYY-MM-DD'), now() + interval '1 day', p.id, p.configured_by
        from app_private.form_assignment_policies p cross join unnest(${[both, unsent]}::uuid[]) c(id)
        where p.workspace_id = ${GYM}::uuid and p.trigger_kind = 'weekly_checkin'
        returning id, client_id`;
      const sent = weeks.find((w) => w.client_id === both)!.id as string;
      /* A gym made for the tests has nobody who waits for a plan and no open swap. */
      if (!planned) {
        const [first] = await tx`
          insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
            occurrence_key)
          select workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot, 'initial:' || client_id::text
          from public.form_assignments where id = ${sent}::uuid returning id`;
        await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
          values (${GYM}::uuid, ${first!.id}::uuid, 1, now() - interval '5 hours')`;
        await tx`insert into app_private.form_submission_slas (workspace_id, assignment_id, rule_id, start_date, day_five_date, deadline_at)
          values (${GYM}::uuid, ${first!.id}::uuid, 'cairo-d03-v1', current_date, current_date + 5, now() + interval '5 days')`;
      }
      await tx`insert into public.food_replacement_requests (workspace_id, client_id, plan_id, plan_version_id, item_id, request_text, requested_by)
        select ${GYM}::uuid, ${unsent}::uuid, gen_random_uuid(), gen_random_uuid(), gen_random_uuid()::text, 'test', ${unsent}::uuid
        where not exists (select 1 from public.food_replacement_requests where workspace_id = ${GYM}::uuid and status = 'open')`;
      await tx`insert into public.form_answer_revisions
        select (jsonb_populate_record(null::public.form_answer_revisions, to_jsonb(r) || jsonb_build_object(
          'id', gen_random_uuid(), 'workspace_id', ${GYM}::text, 'assignment_id', ${sent}::text, 'revision', 1))).*
        from (select * from public.form_answer_revisions limit 1) r`;
      await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
        values (${GYM}::uuid, ${sent}::uuid, 1, now() - interval '3 hours')`;
      await tx`delete from app_private.staff_inbox_notices
        where workspace_id = ${GYM}::uuid and recipient_user_id = ${OWNER}::uuid and notice_kind = 'food_replacement_open'`;
      await tx`set local session_replication_role = origin`;
      await as(tx, OWNER);

      const look = async () => {
        const b = await board(tx);
        const [r] =
          await tx`select public.read_priorities_summary(${GYM}::uuid) as s, public.read_priorities(${GYM}::uuid, null, 100) as l`;
        const page: string[] = [];
        for (const row of b.rows)
          page.push(
            ...(await people(tx, row.key, 'all', 0)).people.map((p) => p.event),
          );
        return {
          unread: [b.unread, r!.s.unread_count, r!.l.unread_count],
          total: r!.s.total_count as number,
          page: page.sort(),
          bell: (r!.l.items as { event_key: string }[])
            .map((i) => i.event_key)
            .sort(),
        };
      };
      const one = await look();
      expect(new Set(one.unread).size, one.unread.join()).toBe(1);
      expect(one.bell).toEqual(one.page);
      expect(one.total).toBe(one.page.length);
      expect(one.page.some((k) => k.startsWith(`review:${sent}:`))).toBe(true);
      expect(one.page.some((k) => k.startsWith('replacement:'))).toBe(true);

      /* Marked in the bell, the swap without a notice too: the page knows. */
      const swap = one.page.find((k) => k.startsWith('replacement:'))!;
      const [m] =
        await tx`select public.set_priority_read_state(${GYM}::uuid, ${swap}, true) as v`;
      expect(m!.v).toEqual({ status: 'ok' });
      expect((await look()).unread).toEqual(one.unread.map((n) => n - 1));
      await tx`select public.set_priority_read_state(${GYM}::uuid, ${swap}, false)`;
      const [all] =
        await tx`select public.mark_all_priorities_read(${GYM}::uuid) as v`;
      expect(all!.v).toEqual({ status: 'ok', affected_count: one.unread[0] });
      expect((await look()).unread).toEqual([0, 0, 0]);
      const [twice] =
        await tx`select public.mark_all_priorities_read(${GYM}::uuid) as v`;
      expect(twice!.v).toEqual({ status: 'ok', affected_count: 0 });
    });
  });

  it('answers only the owner of the gym', async () => {
    for (const [who, gym] of [
      [OWNER, OTHER_GYM],
      [PLATFORM_OWNER, GYM],
      [COACH, GYM],
      [null, GYM],
    ] as const)
      await inRollback(async (tx) => {
        await as(tx, who);
        const asks: ((at: Tx) => Promise<unknown>)[] = [
          (at) => board(at, null, false, null, gym),
          (at) => read(at, ['approval:x'], gym),
          async (at) =>
            at`select public.read_priorities_people(${gym}::uuid, 'registration:you') as v`,
        ];
        for (const ask of asks)
          await expect(
            (tx as unknown as TransactionSql).savepoint((inner) =>
              ask(inner as unknown as Tx),
            ),
          ).rejects.toMatchObject({ code: '42501', message: 'not_permitted' });
      });
    await inRollback(async (tx) => {
      await tx.unsafe('set local role anon');
      await expect(board(tx)).rejects.toThrow(/permission denied/);
    });
  });

  it('reaches everybody in pages, by stretch of days and by name, oldest first', async () => {
    await inRollback(async (tx) => {
      const ids = await pending(tx);
      await as(tx, OWNER);
      const row = (await board(tx)).rows.find(
        (r) => r.key === 'registration:you',
      )!;
      const all: Person[] = [];
      for (let skip = 0; skip < row.n; skip += 20)
        all.push(...(await people(tx, row.key, 'all', skip)).people);
      expect(new Set(all.map((p) => p.id)).size).toBe(row.n);
      for (const id of ids) expect(all.some((p) => p.id === id)).toBe(true);
      expect(all.map((p) => p.at)).toEqual(all.map((p) => p.at).toSorted());
      let zones = 0;
      for (const z of ['z0', 'z1', 'z2', 'z3'])
        for (let skip = 0; ; skip += 20) {
          const got = (await people(tx, row.key, z, skip)).people.length;
          zones += got;
          if (got < 20) break;
        }
      expect(zones).toBe(row.n);
      /* Somebody far beyond the first page, written with another alef. */
      const found = await board(tx, 'احمد zebra');
      expect(found.rows.map((r) => [r.key, r.n])).toEqual([
        ['registration:you', 1],
      ]);
      const named = await board(tx, null, false, `approval:${ids[43]}`);
      expect(named.asked?.person.id).toBe(ids[43]);
      const gone = await board(tx, null, false, `approval:${randomUUID()}`);
      expect(gone.asked).toBeNull();
      const bad = await people(tx, row.key, "all' or true", 0);
      expect(bad.status).toBe('invalid_input');
    });
  });

  it('marks as read what waits here and nothing else, and settles nothing', async () => {
    await inRollback(async (tx) => {
      const ids = await pending(tx);
      await as(tx, OWNER);
      const before = await board(tx);
      const keys = ids.slice(0, 3).map((id) => `approval:${id}`);
      expect(
        await read(tx, [...keys, `approval:${randomUUID()}`, 'plan:x:none']),
      ).toEqual({ status: 'ok', marked: 3 });
      const after = await board(tx);
      expect(after.unread).toBe(before.unread - 3);
      expect(sum(after, 'you')).toBe(sum(before, 'you'));
      const fresh = await board(tx, null, true);
      expect(fresh.rows.find((r) => r.key === 'registration:you')!.n).toBe(
        before.rows.find((r) => r.key === 'registration:you')!.fresh - 3,
      );
      /* The bell reads the same marks. */
      const [s] =
        await tx`select e->>'read_at' as at from jsonb_array_elements(public.read_priorities_filtered(${GYM}::uuid, null, 100, false, 'approval', null)->'items') e where e->>'event_key' = ${keys[0]!}`;
      expect(s!.at).not.toBeNull();
      expect((await read(tx, [])).status).toBe('invalid_input');
    });
  });

  it('puts an ending on its last day in Cairo and never counts it', async () => {
    await inRollback(async (tx) => {
      const [sub] = await tx`
        select e.client_id, e.subscription_id, e.end_exclusive::text as ends, ((now() at time zone 'Africa/Cairo')::date)::text as today
        from app_private.client_entitlements(array[${GYM}::uuid], (now() at time zone 'Africa/Cairo')::date) e
        where e.status = 'active' order by e.end_exclusive limit 1`;
      if (!sub) return;
      await tx`set local session_replication_role = replica`;
      await tx`delete from app_private.staff_inbox_notices where workspace_id = ${GYM}::uuid and client_id = ${sub.client_id}::uuid`;
      const id = randomUUID();
      await tx`
        insert into app_private.staff_inbox_notices
        select (jsonb_populate_record(null::app_private.staff_inbox_notices, to_jsonb(n) || jsonb_build_object('id', ${id}::text, 'client_id', ${sub.client_id}::text,
          'source_key', ${sub.subscription_id}::text, 'source_stage', 't3', 'source_revision', ${sub.ends}::text,
          'notice_kind', 'subscription_expiring_t3', 'recipient_user_id', ${OWNER}::text, 'read_at', null))).*
        from (select * from app_private.staff_inbox_notices where workspace_id = ${GYM}::uuid limit 1) n`;
      await tx`set local session_replication_role = origin`;
      await as(tx, OWNER);
      const b = await board(tx, null, false, `notice:${id}`);
      expect(b.asked?.key).toBe('ending:client');
      const last = new Date(Date.parse(sub.ends as string) - 86_400_000)
        .toISOString()
        .slice(0, 10);
      const row = b.rows.find((r) => r.key === 'ending:client')!;
      expect(row.days![last]).toBeGreaterThan(0);
      expect(row.hands).toBe('client');
      const [home] = await tx`select public.wo_home_turns(${GYM}::uuid) as v`;
      expect(sum(b, 'you')).toBe(home!.v.you.count);
    });
  });
});
