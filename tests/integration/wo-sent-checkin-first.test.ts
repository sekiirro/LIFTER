import { afterAll, describe, expect, it } from 'vitest';
import { sql } from './harness';

/** A weekly check-in that was sent and waits for a review is never hidden by one the client did not send. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const STATUSES = ['expired', 'awaiting_activation'];

type Tx = ReturnType<typeof sql>;
type Case = {
  client: string;
  status: string;
  missed: number;
  sent: string | null;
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
async function build(tx: Tx): Promise<Case[]> {
  const cases: Case[] = [];
  await tx`set local session_replication_role = replica`;
  await tx`delete from public.form_assignments a using app_private.form_assignment_policies p
    where p.id = a.policy_id and p.trigger_kind = 'weekly_checkin' and a.workspace_id = ${GYM}::uuid`;
  const [policy] =
    await tx`select id, form_id, version_number, configured_by from app_private.form_assignment_policies
    where workspace_id = ${GYM}::uuid and trigger_kind = 'weekly_checkin' limit 1`;
  const all: Omit<Case, 'client' | 'sent' | 'status'>[] = [];
  for (const coach of ['own', 'none', 'owner'])
    for (const missed of [0, 1, 57]) all.push({ missed, coach });
  for (const status of STATUSES) {
    const free = await tx`
      select s.client_id as id from app_private.client_entitlements(array[${GYM}]::uuid[], (now() at time zone 'Africa/Cairo')::date) s
      join public.clients c on c.id = s.client_id and c.approval_state = 'approved' and c.deletion_state = 'active'
      join public.client_trainer_assignments t on t.client_id = s.client_id and t.ended_at is null
      where s.status = ${status} order by 1 limit 18`;
    let i = 0;
    for (const answered of [true, false])
      for (const one of all) {
        const client = free[i++]?.id as string | undefined;
        if (!client) continue;
        await tx`
          insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
            occurrence_key, client_deadline_at, policy_id, configured_by)
          select ${GYM}::uuid, ${client}::uuid, ${policy!.form_id}::uuid, ${policy!.version_number}::int, 'test', '{}'::jsonb,
            'weekly:' || to_char(now() - n * interval '7 days', 'IYYY"-W"IW'), now() - n * interval '7 days' - interval '2 days', ${policy!.id}::uuid, ${policy!.configured_by}::uuid
          from generate_series(1, ${one.missed}::int) n`;
        let sent: string | null = null;
        if (answered) {
          const [a] = await tx`
            insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot,
              occurrence_key, client_deadline_at, policy_id, configured_by)
            values (${GYM}::uuid, ${client}::uuid, ${policy!.form_id}::uuid, ${policy!.version_number}::int, 'test', '{}'::jsonb,
              'weekly:' || to_char(now(), 'IYYY"-W"IW'), now() + interval '1 day', ${policy!.id}::uuid, ${policy!.configured_by}::uuid) returning id`;
          sent = a!.id as string;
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
        cases.push({ client, status, sent, ...one });
      }
  }
  await tx`set local session_replication_role = origin`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: OWNER, role: 'authenticated' })}, true)`;
  return cases;
}
async function listed(tx: Tx, who: 'older' | 'owner') {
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
      who === 'older'
        ? await tx`select public.staff_client_directory_v2(${GYM}::uuid, ${tx.json(q as never)}::jsonb) as v`
        : await tx`select public.wo_client_place(${GYM}::uuid, ${tx.json(q as never)}::jsonb, null, ${page}::int) as v`;
    const v = r!.v as {
      clients: Listed[];
      next_cursor?: string | null;
      after?: string | null;
    };
    for (const c of v.clients) out.set(c.clientId, c);
    cursor = (who === 'older' ? v.next_cursor : v.after) ?? null;
    if (!cursor) return out;
  }
}

afterAll(() => db.end());

describe('a sent check-in comes before the ones that were never sent (20270330005100)', () => {
  it('in Priorities and in both lists, whatever was missed, whoever coaches', async () => {
    await inRollback(async (tx) => {
      const cases = await build(tx);
      expect(cases.filter((c) => c.sent).length).toBeGreaterThanOrEqual(9);
      const feed =
        await tx`select client_id, vkind, event_key from app_private.wo_priorities_feed(${GYM}::uuid, ${OWNER}::uuid, false) where vkind in ('plan', 'review')`;
      const older = await listed(tx, 'older'),
        own = await listed(tx, 'owner');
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
        for (const [list, rows] of [
          ['older list', older],
          ["owner's list", own],
        ] as const) {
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
      await build(tx);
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
