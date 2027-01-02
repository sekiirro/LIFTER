import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/**
 * A weekly check-in that was sent and waits for a review is never hidden by one the client did not send, and one nobody sent
 * is history once its deadline has passed: for both owners and the coach, in every list, and only there.
 */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const COACH = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const STATUSES = ['expired', 'awaiting_activation'];

type Tx = ReturnType<typeof sql>;
type Case = {
  client: string;
  status: string;
  missed: number;
  sent: string | null;
  /** This week, not sent, with a day left. */
  open: string | null;
  coach: string;
};
type Listed = {
  clientId: string;
  urgencyKind: string | null;
  urgencySourceAssignmentId: string | null;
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

/** One person for every status, number of missed weeks, answer and coach. The answer is always newer than the missed weeks. */
async function build(
  tx: Tx,
  thisWeek: 'sent' | 'open' | 'none',
): Promise<Case[]> {
  const cases: Case[] = [];
  await tx`set local session_replication_role = replica`;
  await tx`delete from public.form_assignments a using app_private.form_assignment_policies p
    where p.id = a.policy_id and p.trigger_kind = 'weekly_checkin' and a.workspace_id = ${GYM}::uuid`;
  const [policy] =
    await tx`select id, form_id, version_number, configured_by from app_private.form_assignment_policies
    where workspace_id = ${GYM}::uuid and trigger_kind = 'weekly_checkin' limit 1`;
  const all: Omit<Case, 'client' | 'sent' | 'open' | 'status'>[] = [];
  for (const coach of ['own', 'none', 'owner'])
    for (const missed of [0, 1, 57]) all.push({ missed, coach });
  for (const status of STATUSES) {
    const free = await tx`
      select s.client_id as id from app_private.client_entitlements(array[${GYM}]::uuid[], (now() at time zone 'Africa/Cairo')::date) s
      join public.clients c on c.id = s.client_id and c.approval_state = 'approved' and c.deletion_state = 'active'
      join public.client_trainer_assignments t on t.client_id = s.client_id and t.ended_at is null
      where s.status = ${status} order by 1 limit 9`;
    for (const [i, one] of all.entries()) {
      const client = free[i]?.id as string | undefined;
      if (!client) continue;
      await tx`
          insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
            occurrence_key, client_deadline_at, policy_id, configured_by)
          select ${GYM}::uuid, ${client}::uuid, ${policy!.form_id}::uuid, ${policy!.version_number}::int, 'test', '{}'::jsonb,
            'weekly_checkin:' || to_char(now() - n * interval '7 days', 'YYYY-MM-DD'), now() - n * interval '7 days' - interval '2 days', ${policy!.id}::uuid, ${policy!.configured_by}::uuid
          from generate_series(1, ${one.missed}::int) n`;
      let sent: string | null = null;
      let open: string | null = null;
      if (thisWeek !== 'none') {
        const [a] = await tx`
            insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
              occurrence_key, client_deadline_at, policy_id, configured_by)
            values (${GYM}::uuid, ${client}::uuid, ${policy!.form_id}::uuid, ${policy!.version_number}::int, 'test', '{}'::jsonb,
              'weekly_checkin:' || to_char(now(), 'YYYY-MM-DD'), now() + interval '1 day', ${policy!.id}::uuid, ${policy!.configured_by}::uuid) returning id`;
        if (thisWeek === 'sent') sent = a!.id as string;
        else open = a!.id as string;
      }
      if (sent) {
        await tx`
            insert into public.form_answer_revisions
            select (jsonb_populate_record(null::public.form_answer_revisions, to_jsonb(r) || jsonb_build_object(
              'id', gen_random_uuid(), 'workspace_id', ${GYM}::text, 'assignment_id', ${sent}::text, 'revision', 1))).*
            from (select * from public.form_answer_revisions limit 1) r`;
        await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
            values (${GYM}::uuid, ${sent}::uuid, 1, now() - interval '3 hours')`;
      }
      if (one.coach === 'none')
        await tx`delete from public.client_trainer_assignments where client_id = ${client}::uuid and ended_at is null`;
      if (one.coach === 'owner')
        await tx`update public.client_trainer_assignments set trainer_user_id = ${OWNER}::uuid where client_id = ${client}::uuid and ended_at is null`;
      cases.push({ client, status, sent, open, ...one });
    }
  }
  await tx`set local session_replication_role = origin`;
  await as(tx, OWNER);
  return cases;
}
const as = (tx: Tx, user: string) =>
  tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
/** The gym as each of them sees it: the older read, the owner's list, the Platform Owner's, the coach's. */
async function listed(tx: Tx, who: 'older' | 'owner' | 'platform' | 'coach') {
  await as(
    tx,
    { older: OWNER, owner: OWNER, platform: PLATFORM_OWNER, coach: COACH }[who],
  );
  const out = new Map<string, Listed>();
  let cursor: string | null = null;
  for (let page = 0; ; page += 1) {
    const q = {
      search_tokens: [],
      filters: {},
      sort: { field: 'urgency', direction: 'asc' },
      page: { limit: 100, cursor },
    };
    const [r] =
      who === 'older' || who === 'coach'
        ? await tx`select public.staff_client_directory_v2(${GYM}::uuid, ${tx.json(q as never)}::jsonb) as v`
        : who === 'platform'
          ? await tx`select public.po_client_place(${tx.json({ ...q, filters: { workspaceIds: [GYM] } } as never)}::jsonb, null, ${page}::int) as v`
          : await tx`select public.wo_client_place(${GYM}::uuid, ${tx.json(q as never)}::jsonb, null, ${page}::int) as v`;
    const v = r!.v as {
      clients: Listed[];
      next_cursor?: string | null;
      after?: string | null;
    };
    for (const c of v.clients) out.set(c.clientId, c);
    cursor =
      (who === 'older' || who === 'coach' ? v.next_cursor : v.after) ?? null;
    if (!cursor) {
      await as(tx, OWNER);
      return out;
    }
  }
}

const everywhere = async (tx: Tx) => {
  const out: [string, Map<string, Listed>][] = [];
  for (const who of ['older', 'owner', 'platform', 'coach'] as const)
    out.push([who, await listed(tx, who)]);
  return out;
};
const feedOf = (tx: Tx) =>
  tx`select client_id, vkind, event_key from app_private.wo_priorities_feed(${GYM}::uuid, ${OWNER}::uuid, false) where vkind in ('plan', 'review')`;

beforeAll(ownerGym);
afterAll(() => db.end());

describe('a sent check-in comes before the ones that were never sent (20270330005100)', () => {
  it('in Priorities and in both lists, whatever was missed, whoever coaches', async () => {
    await inRollback(async (tx) => {
      const cases = await build(tx, 'sent');
      expect(cases.filter((c) => c.sent).length).toBeGreaterThanOrEqual(9);
      const feed = await feedOf(tx);
      const lists = await everywhere(tx);
      const wrong: string[] = [];
      for (const c of cases.filter((x) => x.sent)) {
        const name = `${c.status}, ${c.missed} missed, coach ${c.coach}`;
        const f = feed.find((x) => x.client_id === c.client);
        if (
          !f ||
          (f.vkind === 'review' &&
            !f.event_key.startsWith(`review:${c.sent}:`)) ||
          f.event_key.endsWith(':none')
        )
          wrong.push(`Priorities: ${name}: ${f?.event_key}`);
        for (const [list, rows] of lists) {
          const l = rows.get(c.client);
          if (
            l?.urgencyKind !== 'plan' &&
            l?.urgencySourceAssignmentId !== c.sent
          )
            wrong.push(`${list}: ${name}`);
        }
      }
      expect(wrong).toEqual([]);
    });
  });

  it('and the numbers stay those of Home, who counts only what was sent', async () => {
    await inRollback(async (tx) => {
      await build(tx, 'sent');
      const [r] = await tx`select public.wo_home_turns(${GYM}::uuid) as home,
        public.read_priorities_summary(${GYM}::uuid) as menu, public.read_priorities_board(${GYM}::uuid) as board`;
      const kinds = Object.values(
        r!.menu.owner_kind_counts as Record<string, number>,
      ).reduce((a, b) => a + b, 0);
      const rows = r!.board.rows as { hands: string; n: number }[];
      const sum = (hands: string) =>
        rows.filter((x) => x.hands === hands).reduce((a, b) => a + b.n, 0);
      expect({
        menu: r!.menu.your_turn,
        kinds,
        board: sum('you'),
        coaches: sum('coach'),
      }).toEqual({
        menu: r!.home.you.count,
        kinds: r!.home.you.count,
        board: r!.home.you.count,
        coaches: r!.home.coaches.waiting_total,
      });
    });
  });
});

describe('a week nobody sent, after its deadline (20270330014000)', () => {
  it('is in no list and no count, for both owners and the coach, and stays in the history', async () => {
    await inRollback(async (tx) => {
      const missed = (await build(tx, 'none')).filter((c) => c.missed);
      expect(missed.length).toBeGreaterThanOrEqual(4);
      const feed = await feedOf(tx),
        lists = await everywhere(tx);
      const [r] =
        await tx`select public.read_priorities_board(${GYM}::uuid) as board, public.read_priorities(${GYM}::uuid, null, 100) as bell`;
      expect(JSON.stringify(r!.board)).not.toContain('unsent');
      const theirs = new Set(missed.map((c) => `/clients/${c.client}`));
      expect(
        (r!.bell.items as { kind: string; display: { href: string } }[]).filter(
          (x) => x.kind === 'review' && theirs.has(x.display.href),
        ),
      ).toEqual([]);
      const wrong: string[] = [];
      for (const c of missed) {
        const name = `${c.status}, ${c.missed} missed, coach ${c.coach}`;
        if (feed.some((f) => f.client_id === c.client && f.vkind === 'review'))
          wrong.push(`Priorities: ${name}`);
        for (const [list, rows] of lists) {
          expect(rows.has(c.client), `${list}: ${name}`).toBe(true);
          if (rows.get(c.client)!.urgencyKind === 'review')
            wrong.push(`${list}: ${name}`);
        }
        const [h] =
          await tx`select app_private.client_weeks(${GYM}::uuid, ${c.client}::uuid, null, null) as v`;
        const weeks = h!.v as { sent: string | null }[];
        if (weeks.length !== c.missed || weeks.some((w) => w.sent))
          wrong.push(`history: ${name}: ${weeks.length}`);
      }
      expect(wrong).toEqual([]);
    });
  });

  it('and before it the lists say it is still to come', async () => {
    await inRollback(async (tx) => {
      const open = (await build(tx, 'open')).filter((c) => c.open);
      expect(open.length).toBeGreaterThanOrEqual(7);
      const feed = await feedOf(tx),
        lists = await everywhere(tx);
      const wrong: string[] = [];
      for (const c of open) {
        const name = `${c.status}, ${c.missed} missed, coach ${c.coach}`;
        /* Nobody owes a review of it yet, so neither the page nor the bell speaks of it (20270330032000). */
        if (feed.some((x) => x.client_id === c.client && x.vkind === 'review'))
          wrong.push(`Priorities: ${name}`);
        for (const [list, rows] of lists) {
          const l = rows.get(c.client);
          /* Both owners' Clients say it for a running subscription only (20270327000000). */
          const said =
            list === 'older' || list === 'coach' || c.status === 'active';
          if (l?.urgencyKind === 'plan') continue;
          if ((l?.urgencySourceAssignmentId ?? null) !== (said ? c.open : null))
            wrong.push(`${list}: ${name}`);
        }
      }
      expect(wrong).toEqual([]);
    });
  });
});
