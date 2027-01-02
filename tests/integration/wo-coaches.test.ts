import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The gym owner's Team, Follow-ups and Leaderboard (20270330020000). Everything is made inside a transaction that is taken back. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OTHER_GYM = '7c19edce-0357-4f7b-939d-3cd591cb4c5a';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';

type Tx = TransactionSql;
type Item = {
  kind: string;
  ref: string;
  client: string;
  name: string;
  at: string;
};
type Kinds = Record<string, { count: number; late: number; oldest: string }>;
type Group = {
  id: string | null;
  name: string | null;
  clients: number;
  kinds: Kinds;
  items: Item[];
  reviewed: number;
  rejected: number;
};
type Work = {
  status: string;
  unsent: number;
  coaches: Group[];
  item: {
    client: string;
    state: string;
    you: boolean;
    by: string | null;
    lifter: boolean;
  } | null;
};
type Place = { n?: number; name?: string; rule?: string; drawing?: string };
type Month = {
  status: string;
  month: string;
  months: string[];
  current: boolean;
  total: number;
  named: number;
  places: Place[];
  out: { why: string; count: number; named: number; names: string[] }[] | null;
  hidden: number;
};

const undo = new Error('undo');
async function inRollback(fn: (tx: Tx) => Promise<void>) {
  await expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
}
/** `null`: signed out. */
async function as(tx: Tx, user: string | null) {
  await tx`select set_config('request.jwt.claims', ${
    user ? JSON.stringify({ sub: user, role: 'authenticated' }) : '{}'
  }, true)`;
  await tx.unsafe('set local role authenticated');
}
const back = (tx: Tx) => tx.unsafe('reset role');
/** Rows are written straight into the tables: their own rules are tested where they live. */
async function seed(tx: Tx, fn: () => Promise<unknown>) {
  await back(tx);
  await tx.unsafe('set local session_replication_role = replica');
  await fn();
  await tx.unsafe('set local session_replication_role = origin');
}
const work = async (
  tx: Tx,
  kind: string | null = null,
  { search = null, item = null, gym = GYM }: Record<string, string | null> = {},
) =>
  (
    await tx`select public.wo_team_work(${gym}::uuid, ${kind}, ${search}, ${item}::uuid) as v`
  )[0]!.v as Work;
const month = async (
  tx: Tx,
  m: string | null = null,
  after = 0,
  limit = 60,
  gym = GYM,
) =>
  (
    await tx`select public.wo_leaderboard_month(${gym}::uuid, ${m}, ${after}, ${limit}) as v`
  )[0]!.v as Month;
const refused = async (tx: Tx, text: string) => {
  await tx.unsafe('savepoint s');
  const error = await tx.unsafe(text).then(
    () => null,
    (e: { code: string }) => e.code,
  );
  await tx.unsafe('rollback to savepoint s');
  return error;
};

type Person = { id: string; coach: string | null };
/** Approved clients of the gym with the coach they have now, always in one order. */
const people = async (tx: Tx) =>
  (await tx`
    select c.id, (select a.trainer_user_id from public.client_trainer_assignments a
      where a.client_id = c.id and a.ended_at is null order by a.assigned_at desc limit 1) as coach
    from public.clients c where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deactivated_at is null
    order by c.id`) as unknown as Person[];
/** A weekly check-in sent `hours` ago. */
async function sent(tx: Tx, client: string, hours: number, week = 0) {
  const [row] = await tx`
    insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
      occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
    select p.workspace_id, ${client}, p.form_id, p.version_number, '1', '{}'::jsonb,
      'weekly_checkin:' || to_char(now() - ${week} * interval '7 days', 'YYYY-MM-DD'),
      now() + interval '1 day' - ${week} * interval '7 days', p.id, p.configured_by, now() - ${hours + 24} * interval '1 hour'
    from app_private.form_assignment_policies p where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin'
    returning id`;
  await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
    values (${GYM}, ${row!.id}, 1, now() - ${hours} * interval '1 hour')`;
  return row!.id as string;
}
const reviewed = (tx: Tx, id: string, by: string, hours: number) =>
  tx`insert into app_private.workforce_checkin_transitions (workspace_id, assignment_id, status, actor_user_id, occurred_at)
    values (${GYM}, ${id}, 'Followed Up', ${by}, now() - ${hours} * interval '1 hour')`;
/** Nothing of a week waits before a test begins, whatever the copy was filled with. */
const quiet = async (tx: Tx) => {
  await tx`delete from app_private.workforce_checkin_transitions where workspace_id = ${GYM}`;
  await tx`delete from app_private.checkin_followup_confirmations where workspace_id = ${GYM}`;
  await tx`delete from public.form_answer_revisions r using public.form_assignments a where a.id = r.assignment_id and a.workspace_id = ${GYM} and a.occurrence_key like 'weekly%'`;
  await tx`delete from app_private.form_submissions s using public.form_assignments a where a.id = s.assignment_id and a.workspace_id = ${GYM} and a.occurrence_key like 'weekly%'`;
  await tx`delete from public.form_assignments where workspace_id = ${GYM} and occurrence_key like 'weekly%'`;
};

async function publish(
  tx: Tx,
  m: string,
  clients: string[],
  {
    state = 'approved',
    rules = {} as Record<number, string>,
    out = null as { client_id: string; reason: string }[] | null,
    days = 0,
  } = {},
) {
  const id = randomUUID();
  const decided = state !== 'pending';
  await tx`insert into public.leaderboard_publications (id, workspace_id, period_month, state, operation_key, created_by, created_at,
      decided_by, decided_at, decision_audit_event_id, left_out)
    values (${id}, ${GYM}, ${`${m}-01`}, ${state}, ${randomUUID()}, ${PLATFORM_OWNER}, now() - ${days + 1} * interval '1 day',
      ${decided ? PLATFORM_OWNER : null}, ${decided ? tx`now() - ${days} * interval '1 day'` : null}, ${decided ? 1 : null},
      ${out ? tx.json(out) : null})`;
  for (const [i, c] of clients.entries())
    await tx`insert into public.leaderboard_entries (workspace_id, publication_id, client_id, rank, ahead_by)
      values (${GYM}, ${id}, ${c}, ${i + 1}, ${i < clients.length - 1 ? (rules[i + 1] ?? 'score') : null})`;
  if (state === 'approved')
    await tx`insert into public.leaderboard_current_publications (workspace_id, publication_id) values (${GYM}, ${id})
      on conflict (workspace_id) do update set publication_id = excluded.publication_id`;
  return id;
}
const unpublish = async (tx: Tx) => {
  await tx`delete from public.leaderboard_current_publications where workspace_id = ${GYM}`;
  await tx`delete from public.leaderboard_entries where workspace_id = ${GYM}`;
  await tx`delete from public.leaderboard_publications where workspace_id = ${GYM}`;
  await tx`delete from public.client_leaderboard_opt_outs where workspace_id = ${GYM}`;
};
const optOut = (tx: Tx, c: string) =>
  tx`insert into public.client_leaderboard_opt_outs (workspace_id, client_id, actor_user_id, audit_event_id) values (${GYM}, ${c}, ${c}, 1)`;

describe('the gym owner’s Team, Follow-ups and Leaderboard', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('open for the owner of this gym and nobody else', async () => {
    await inRollback(async (tx) => {
      const doors = (gym: string) => [
        `select public.wo_team_work('${gym}')`,
        `select public.wo_team_work_rows('${gym}', null)`,
        `select public.wo_checkins_reviewed('${gym}', null)`,
      ];
      for (const [who, gym] of [
        [null, GYM],
        [COACH, GYM],
        [PLATFORM_OWNER, GYM],
        [OWNER, OTHER_GYM],
      ] as const) {
        await as(tx, who);
        for (const door of doors(gym))
          expect(await refused(tx, door)).toBe('42501');
        expect(await month(tx, null, 0, 60, gym)).toEqual({
          status: 'not_permitted',
        });
      }
      await tx.unsafe('set local role anon');
      for (const door of [
        ...doors(GYM),
        `select public.wo_leaderboard_month('${GYM}')`,
      ])
        expect(await refused(tx, door)).toBe('42501');
      await as(tx, OWNER);
      for (const inner of [
        `select * from app_private.client_avatars`,
        `select app_private.choose_client_avatar('sol')`,
        `select * from app_private.wo_team_waits('${GYM}', '${OWNER}', null, null)`,
        `select app_private.any_client_avatar()`,
      ])
        expect(await refused(tx, inner)).toBe('42501');
      expect((await work(tx)).status).toBe('ok');
    });
  });

  it('an owner whose membership ended is refused at the next question', async () => {
    await inRollback(async (tx) => {
      await seed(
        tx,
        () => tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${PLATFORM_OWNER}
          where workspace_id = ${GYM} and user_id = ${OWNER} and revoked_at is null`,
      );
      await as(tx, OWNER);
      expect(await refused(tx, `select public.wo_team_work('${GYM}')`)).toBe(
        '42501',
      );
      expect((await month(tx)).status).toBe('not_permitted');
    });
  });

  it('counts what Home and Priorities count, coach by coach', async () => {
    await inRollback(async (tx) => {
      /* Only clients with a coach, so the one who loses theirs is the only one waiting without. */
      const all = (await people(tx)).filter((p) => p.coach);
      await seed(tx, async () => {
        for (const [i, p] of all.slice(0, 9).entries())
          await sent(tx, p.id, 10 + i * 9, 1);
        /* Two weeks of one client are one line. */
        await sent(tx, all[0]!.id, 2, 2);
        await tx`delete from public.client_trainer_assignments where client_id = ${all[3]!.id}`;
      });
      await as(tx, OWNER);
      const w = await work(tx);
      const [row] = await tx`
        select public.wo_home_turns(${GYM}::uuid) as home, public.read_priorities_board(${GYM}::uuid) as board`;
      const total = (g: Group) =>
        Object.values(g.kinds).reduce((n, k) => n + k.count, 0);
      const coaches = w.coaches.filter((g) => g.id);
      expect(coaches.reduce((n, g) => n + total(g), 0)).toBe(
        row!.home.coaches.waiting_total,
      );
      expect(coaches).toHaveLength(row!.home.coaches.total_coaches);
      for (const h of row!.home.coaches.items) {
        const g = coaches.find((x) => x.id === h.id)!;
        expect(total(g)).toBe(h.waiting_count);
        expect(g.clients).toBe(h.clients);
        expect(g.items[0]?.client).toBe(h.oldest_items[0]?.client_id);
      }
      type Line = { key: string; kind: string; n: number };
      const lines = (row!.board.rows as Line[]).filter((r) =>
        ['checkin', 'plan', 'swap'].includes(r.kind),
      );
      for (const r of lines) {
        const id = r.key.split(':')[1];
        const g = w.coaches.find((x) => (x.id ?? 'you') === id)!;
        expect(g.kinds[r.kind]?.count).toBe(r.n);
      }
      expect(w.coaches.reduce((n, g) => n + total(g), 0)).toBe(
        lines.reduce((n, r) => n + r.n, 0),
      );
      /* Past 24 hours, checked against the rows themselves. */
      const checkins = await work(tx, 'checkin');
      for (const g of checkins.coaches)
        expect(g.kinds.checkin?.late ?? 0).toBe(
          g.items.filter((i) => Date.now() - Date.parse(i.at) > 24 * 36e5)
            .length,
        );
      expect(checkins.coaches.find((g) => !g.id)!.items[0]!.client).toBe(
        all[3]!.id,
      );
    });
  });

  it('a client who was refunded but still has a coach counts as in Home and in the coach’s own list', async () => {
    await inRollback(async (tx) => {
      const mine = (await people(tx)).filter((p) => p.coach === COACH);
      const count = async () => {
        await as(tx, OWNER);
        const [h] = await tx`select public.wo_home_turns(${GYM}::uuid) as v`;
        const home = h!.v.coaches.items.find(
          (x: { id: string }) => x.id === COACH,
        ).clients;
        const team = (await work(tx)).coaches.find(
          (g) => g.id === COACH,
        )!.clients;
        await back(tx);
        return { home, team };
      };
      expect(await count()).toEqual({ home: mine.length, team: mine.length });
      await seed(
        tx,
        () =>
          tx`update public.clients set deactivated_at = now(), deactivation_reason = 'refund' where id = ${mine[0]!.id}`,
      );
      expect(await count()).toEqual({ home: mine.length, team: mine.length });
    });
  });

  it('tells every row past the first ones, once, for thirty coaches too', async () => {
    await inRollback(async (tx) => {
      const [first] = await people(tx);
      await as(tx, OWNER);
      const before = (await work(tx)).coaches.filter((g) => g.id).length;
      await seed(tx, async () => {
        await quiet(tx);
        await tx`insert into public.staff_profiles (user_id, role, display_name)
          select ('99940000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'trainer', 'Coach ' || chr(65 + i % 26) || chr(65 + i / 26) from generate_series(1, 30) i`;
        await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by)
          select ${GYM}, ('99940000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, ${PLATFORM_OWNER} from generate_series(1, 30) i`;
        /* 130 more clients of one coach, everybody at the same moment: the order must still be one order. */
        await tx`insert into public.clients select (jsonb_populate_record(c, jsonb_build_object('id', ('99950000-0000-4000-8000-' || lpad(i::text, 12, '0')),
            'auth_user_id', gen_random_uuid(), 'email_normalized', 'c' || i || '@e.test', 'phone_e164', '+2019' || lpad(i::text, 8, '0'),
            'username_normalized', 'c_' || i, 'name', 'Many ' || i, 'registration_link_id', null, 'client_code', translate(upper(lpad(to_hex(i + 700000), 8, '2')), '01', 'XY')))).*
          from public.clients c cross join generate_series(1, 130) i where c.id = ${first!.id}`;
        await tx`insert into public.client_trainer_assignments select (jsonb_populate_record(a, jsonb_build_object('id', gen_random_uuid(),
            'client_id', c.id, 'trainer_user_id', ${COACH}::text))).*
          from public.clients c join public.client_trainer_assignments a on a.id = (select x.id from public.client_trainer_assignments x where x.workspace_id = ${GYM} and x.ended_at is null limit 1)
          where c.id::text like '99950000%'`;
        const ids =
          await tx`select id from public.clients where id::text like '99950000%'`;
        for (const { id } of ids) await sent(tx, id as string, 30);
      });
      await as(tx, OWNER);
      const w = await work(tx, 'checkin');
      expect(w.coaches.filter((g) => g.id)).toHaveLength(before + 30);
      const g = w.coaches.find((x) => x.id === COACH)!;
      expect(g.kinds.checkin!.count).toBe(130);
      expect(g.items).toHaveLength(9);
      const seen = g.items.map((i) => i.ref);
      /* The moment to the microsecond: cut to milliseconds the same page would come for ever. */
      for (let page = 0; page < 5; page++) {
        const last = g.items.at(-1)!;
        const [r] =
          await tx`select public.wo_team_work_rows(${GYM}::uuid, ${COACH}::uuid, 'checkin', null, ${last.at}::text::timestamptz, ${last.client}::uuid, ${last.kind}) as v`;
        const more = r!.v.items as Item[];
        if (!more.length) break;
        g.items.push(...more);
        seen.push(...more.map((i) => i.ref));
      }
      expect(seen).toHaveLength(130);
      expect(new Set(seen).size).toBe(130);
      const found = await work(tx, 'checkin', { search: 'many 12' });
      /* 12 and 120 to 129 */
      expect(
        found.coaches.find((x) => x.id === COACH)!.kinds.checkin!.count,
      ).toBe(11);
    });
  });

  it('says where a check-in stands, and offers a review only where the list does', async () => {
    await inRollback(async (tx) => {
      const [a, b, c, d, e] = await people(tx);
      const id: Record<string, string> = {};
      await seed(tx, async () => {
        await quiet(tx);
        id.waiting = await sent(tx, a!.id, 100, 1);
        id.older = await sent(tx, a!.id, 5);
        id.coach = await sent(tx, b!.id, 50);
        id.platform = await sent(tx, c!.id, 50);
        id.gone = await sent(tx, d!.id, 50);
        id.disputed = await sent(tx, e!.id, 50);
        await reviewed(tx, id.coach!, COACH, 20);
        await reviewed(tx, id.platform!, PLATFORM_OWNER, 20);
        await reviewed(tx, id.gone!, randomUUID(), 20);
        await tx`insert into app_private.workforce_checkin_disputes (workspace_id, assignment_id, reason_code, actor_user_id, idempotency_key, request_hash)
          values (${GYM}, ${id.disputed!}, 'client_unreachable', ${COACH}, ${randomUUID()}, 'x')`;
      });
      await as(tx, OWNER);
      const at = async (item: string) =>
        (await work(tx, 'checkin', { item })).item;
      expect(await at(id.waiting!)).toMatchObject({ state: 'waiting' });
      expect(await at(id.older!)).toMatchObject({
        state: 'older',
        client: a!.id,
      });
      expect(await at(id.coach!)).toMatchObject({
        state: 'reviewed',
        by: 'Karim Mahmoud',
        lifter: false,
        you: false,
      });
      expect(await at(id.platform!)).toMatchObject({ by: null, lifter: true });
      /* An account that is gone has no name, and is not called LIFTER. */
      expect(await at(id.gone!)).toMatchObject({ by: null, lifter: false });
      expect(await at(id.disputed!)).toMatchObject({ state: 'closed' });
      expect(await at(randomUUID())).toBeNull();
      const rows = (await work(tx, 'checkin')).coaches.flatMap((g) => g.items);
      expect(rows.map((i) => i.ref)).toEqual([id.waiting]);

      const [saved] =
        await tx`select public.confirm_trainer_checkin_followup(${GYM}::uuid, ${id.waiting!}::uuid) as v`;
      expect(saved!.v.status).toBe('ok');
      expect(await at(id.waiting!)).toMatchObject({
        state: 'reviewed',
        you: true,
      });
      /* The next week of the same client takes its place. */
      expect(await at(id.older!)).toMatchObject({ state: 'waiting' });
    });
  });

  it('keeps seven Cairo days of reviews; one that was not accepted is never on time and never waits again', async () => {
    await inRollback(async (tx) => {
      const mine = (await people(tx)).filter((p) => p.coach === COACH);
      const id: Record<string, string> = {};
      await seed(tx, async () => {
        await quiet(tx);
        id.good = await sent(tx, mine[0]!.id, 40);
        id.late = await sent(tx, mine[1]!.id, 60);
        id.bad = await sent(tx, mine[2]!.id, 45);
        id.old = await sent(tx, mine[3]!.id, 260, 1);
        await reviewed(tx, id.good!, COACH, 30);
        await reviewed(tx, id.late!, COACH, 5);
        await reviewed(tx, id.bad!, COACH, 40);
        await reviewed(tx, id.old!, COACH, 0);
        /* One second before the first of the seven days. */
        await tx`update app_private.workforce_checkin_transitions
          set occurred_at = (((now() at time zone 'Africa/Cairo')::date - 6)::timestamp at time zone 'Africa/Cairo') - interval '1 second'
          where assignment_id = ${id.old!}`;
        await tx`insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by, outcome, reason)
          values (${GYM}, ${id.bad!}, ${PLATFORM_OWNER}, 'rejected', 'Too short')`;
      });
      await as(tx, OWNER);
      const read = async (before: Item | null = null, limit = 20) => {
        const [r] =
          await tx`select public.wo_checkins_reviewed(${GYM}::uuid, ${COACH}::uuid, ${before?.at ?? null}::text::timestamptz, ${before?.ref ?? null}::uuid, ${limit}) as v`;
        return r!.v.items as (Item & {
          state: string;
          reason: string | null;
        })[];
      };
      const list = await read();
      expect(list.map((x) => [x.ref, x.state, x.reason])).toEqual([
        [id.late, 'late', null],
        [id.good, 'onTime', null],
        [id.bad, 'rejected', 'Too short'],
      ]);
      const [one] = await read(null, 1);
      expect((await read(one)).map((x) => x.ref)).toEqual([id.good, id.bad]);
      const g = (await work(tx, 'checkin')).coaches.find(
        (x) => x.id === COACH,
      )!;
      expect([g.reviewed, g.rejected, g.items.length]).toEqual([3, 1, 0]);
    });
  });

  it('a published month: public numbers, no identity, one and the same silence for everybody who is not shown', async () => {
    await inRollback(async (tx) => {
      const all = (await people(tx)).map((p) => p.id);
      const ten = all.slice(0, 10);
      const [, hidden, , optedOut, , left] = ten;
      await seed(tx, async () => {
        await unpublish(tx);
        await tx`update public.clients set username_normalized = 'user_' || right(replace(id::text, '-', ''), 8) where id = any(${all})`;
        await publish(tx, '2026-09', ten.slice(0, 3), { days: 80 });
        await publish(tx, '2026-10', ten.slice(5, 8), { days: 60 });
        await publish(tx, '2026-10', ten.slice(0, 2), { days: 55 });
        await publish(tx, '2026-08', ten.slice(0, 2), {
          state: 'rejected',
          days: 100,
        });
        await publish(tx, '2026-11', ten, {
          rules: { 8: 'date' },
          days: 20,
          out: [
            { client_id: all[10]!, reason: 'checkin' },
            { client_id: all[11]!, reason: 'checkin' },
            { client_id: all[12]!, reason: 'days' },
            { client_id: all[13]!, reason: 'opted' },
            { client_id: all[14]!, reason: 'record' },
          ],
        });
        await publish(tx, '2026-12', ten.slice(0, 2), { state: 'pending' });
        await tx`update public.clients set username_normalized = null where id = ${hidden!}`;
        await tx`update public.clients set deactivated_at = now(), deactivation_reason = 'refund' where id = ${left!}`;
        await optOut(tx, optedOut!);
        /* Opted out later, after a reason had been kept for them. */
        await optOut(tx, all[11]!);
      });
      await as(tx, OWNER);
      const m = await month(tx);
      expect(m).toMatchObject({
        status: 'ok',
        month: '2026-11',
        months: ['2026-11', '2026-10', '2026-09'],
        current: true,
        total: 10,
        named: 7,
      });
      expect(m.places[1]).toEqual({});
      expect(m.places[3]).toEqual({});
      expect(m.places[5]).toEqual({});
      expect(m.places.flatMap((p) => p.n ?? [])).toEqual([1, 2, 3, 4, 5, 6, 7]);
      /* The place above a silence says no rule either. */
      expect(m.places[0]!.rule).toBeUndefined();
      expect(m.places[2]!.rule).toBeUndefined();
      expect(m.places[4]!.rule).toBeUndefined();
      expect(m.places[7]!.rule).toBe('date');
      expect(m.places[9]!.rule).toBeUndefined();
      expect(m.places.every((p) => !p.name || p.drawing)).toBe(true);
      expect(m.out).toEqual([
        { why: 'checkin', count: 1, named: 1, names: [expect.any(String)] },
        { why: 'days', count: 1, named: 1, names: [expect.any(String)] },
      ]);
      expect(m.hidden).toBe(3);
      const text = JSON.stringify(m);
      for (const id of all) expect(text).not.toContain(id);
      expect(text).not.toMatch(/score"?:|opted|record|pending|client/);

      /* The same numbers clients and staff read today. */
      const [s] =
        await tx`select public.staff_workspace_leaderboard_read(${GYM}::uuid) as v`;
      expect(
        m.places.flatMap((p) =>
          p.name ? [{ rank: p.n, username: p.name }] : [],
        ),
      ).toEqual(s!.v.entries);

      /* In pages, nothing twice and nothing lost. */
      const pages = [
        await month(tx, '2026-11', 0, 4),
        await month(tx, '2026-11', 4, 4),
        await month(tx, '2026-11', 8, 4),
      ];
      expect(pages.flatMap((p) => p.places)).toEqual(m.places);
      expect(pages[1]!.out).toBeUndefined();

      /* A month decided twice is its last decision; one that is not published does not exist. */
      expect(await month(tx, '2026-10')).toMatchObject({
        total: 2,
        current: false,
        out: null,
      });
      for (const no of ['2026-12', '2026-08', '2020-01'])
        expect(await month(tx, no)).toMatchObject({ status: 'no_month' });
      expect(
        await refused(
          tx,
          `select public.wo_leaderboard_month('${GYM}', '2026-13')`,
        ),
      ).toBe('22023');
    });
  });

  it('off is not the same as nothing published', async () => {
    await inRollback(async (tx) => {
      await seed(tx, () => unpublish(tx));
      await as(tx, OWNER);
      expect(await month(tx)).toEqual({ status: 'empty' });
      await seed(tx, async () => {
        await publish(
          tx,
          '2026-11',
          (await people(tx)).slice(0, 2).map((p) => p.id),
        );
        await tx`create or replace function app_private.workspace_feature_enabled(p_workspace_id uuid, p_feature_id text) returns boolean language sql stable as 'select false'`;
      });
      await as(tx, OWNER);
      expect(await month(tx)).toEqual({ status: 'off' });
    });
  });

  it('every client has a drawing, drawn once, kept, and only their own to choose', async () => {
    await inRollback(async (tx) => {
      await back(tx);
      const [n] = await tx`
        select (select count(*)::int from public.clients where deletion_state <> 'released') as clients,
          (select count(*)::int from app_private.client_avatars) as drawings,
          (select count(*)::int from app_private.client_avatars where not preset = any(app_private.client_avatar_defaults()) and chosen_at is null) as odd,
          (select count(*)::int from public.clients c left join app_private.client_avatars a on a.workspace_id = c.workspace_id and a.client_id = c.id where c.deletion_state <> 'released' and a.client_id is null) as missing_drawings,
          (select count(*)::int from app_private.client_avatars a join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id where c.deletion_state = 'released') as released_with_drawing`;
      if (
        n!.clients !== n!.drawings ||
        n!.odd !== 0 ||
        n!.missing_drawings !== 0 ||
        n!.released_with_drawing !== 0
      ) {
        const mismatched = await tx`
          select c.id, c.workspace_id, c.deletion_state, c.approval_state, c.client_code,
                 (a.client_id is not null) as has_avatar, a.preset, c.created_at
          from public.clients c
          full join app_private.client_avatars a on a.workspace_id = c.workspace_id and a.client_id = c.id
          where (c.deletion_state <> 'released' and a.client_id is null)
             or (c.deletion_state = 'released' and a.client_id is not null)
             or c.id is null
          order by c.created_at nulls last
          limit 20`;
        throw new Error(
          `client/avatar invariant mismatch: counts=${JSON.stringify(n)} mismatched=${JSON.stringify(mismatched)}`,
        );
      }
      expect(n).toEqual({
        clients: n!.clients,
        drawings: n!.clients,
        odd: 0,
        missing_drawings: 0,
        released_with_drawing: 0,
      });
      /* Drawn at random: a thousand draws reach every one of them. */
      const [d] =
        await tx`select count(distinct app_private.any_client_avatar())::int as n from generate_series(1, 1000)`;
      const [k] =
        await tx`select cardinality(app_private.client_avatar_defaults()) as n`;
      expect(d!.n).toBe(k!.n);

      const [me, other] =
        await tx`select id, auth_user_id from public.clients where workspace_id = ${GYM} and approval_state = 'approved' and deactivated_at is null order by id limit 2`;
      const of = async (id: string) =>
        (
          await tx`select preset, chosen_at is not null as chosen from app_private.client_avatars where client_id = ${id}`
        )[0];
      const before = await of(other!.id);
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: me!.auth_user_id, role: 'authenticated' })}, true)`;
      const choose = async (key: string | null) =>
        (await tx`select app_private.choose_client_avatar(${key}) as v`)[0]!.v;
      expect(await choose('nobody')).toBe(false);
      expect(await choose(null)).toBe(false);
      expect(await choose('noor')).toBe(true);
      expect(await of(me!.id)).toEqual({ preset: 'noor', chosen: true });
      expect(await of(other!.id)).toEqual(before);
      /* Staff have no drawing here to choose, not even with the function in their hands. */
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: OWNER, role: 'authenticated' })}, true)`;
      expect(await choose('noor')).toBe(false);
    });
  });
});
