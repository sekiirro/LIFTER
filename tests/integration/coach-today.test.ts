import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { settle } from '../../components/po/clients/model';
import { coachFileFrom, type CoachMore } from '../../lib/client-file/coach';
import { checkinItems, weeksOf } from '../../lib/trainer-portal/coach-today';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The coach's Today (20270331010600/010700): one number on every read, whole lists, and nothing that is not the coach's. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const OMAR = 'd5d79724-9a68-4c82-8efe-603f8694a811';
type Tx = TransactionSql;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string | null) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
};
const call = async (tx: Tx, text: string, args: unknown[] = []) =>
  (await tx.unsafe(`select ${text} as v`, args as never))[0]!.v as J;
const today = (tx: Tx, people = 60, marks = 120, gym = GYM) =>
  call(tx, 'public.coach_today($1::uuid,$2::int,$3::int,null)', [
    gym,
    people,
    marks,
  ]);
const list = (tx: Tx, bands: string[], over: J = {}) =>
  call(
    tx,
    `public.coach_work_list($1::uuid,$2::text[],$3,null,null,null,$4,$5::int,$6,$7::timestamptz,$8::timestamptz)`,
    [
      GYM,
      bands,
      over.by ?? 'item',
      over.after ?? null,
      over.limit ?? 30,
      over.focus ?? null,
      over.from ?? null,
      over.to ?? null,
    ],
  );
const rows = (tx: Tx, ids: string[]) =>
  call(tx, 'public.coach_client_rows($1::uuid,$2::uuid[])', [GYM, ids]);
const NOTHING: CoachMore = {
  goal: null,
  near: null,
  notes: [],
  moreNotes: false,
  notesFailed: false,
  workout: null,
  nutrition: null,
  plansFailed: false,
  intake: { state: 'none', form: null, choices: [], failed: false },
  events: [],
  eventsFailed: false,
  sub: null,
};
const OPEN = ['late', 'today', 'later', 'undated'];
/**
 * A sent weekly check-in of one of Karim's clients, made here: `daysAgo` old, so that two days and more is late. Returns
 * its id. Rolled back with everything else.
 */
const sentCheckin = async (
  tx: Tx,
  answers: J,
  daysAgo = 3,
  nth = 0,
): Promise<string> => {
  await tx.unsafe('reset role');
  await tx.unsafe('set local session_replication_role = replica');
  const questions = Object.entries(answers).map(([id, v]) => ({
    id,
    type: typeof v === 'number' ? 'number' : 'shortText',
    label: { en: id, ar: id },
  }));
  const day = new Date(Date.UTC(2001, 0, 1) + (daysAgo + nth * 40) * 864e5)
    .toISOString()
    .slice(0, 10);
  const [made] = await tx`
    with who as (select client_id from public.client_trainer_assignments
      where workspace_id = ${GYM} and trainer_user_id = ${KARIM} and ended_at is null order by client_id offset ${nth} limit 1),
    a as (insert into public.form_assignments (workspace_id, client_id, form_id, version_number, terms_policy_version,
        version_snapshot, occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select p.workspace_id, who.client_id, p.form_id, p.version_number, 'test', ${tx.json({ questions })},
        ${`weekly_checkin:${day}`}, now(), p.id, p.configured_by, now() - ${daysAgo + 1} * interval '1 day'
      from app_private.form_assignment_policies p, who
      where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin' limit 1 returning id),
    s as (insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at)
      select ${GYM}, id, 1, now() - ${daysAgo} * interval '1 day' from a)
    insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values)
    select ${GYM}, id, 1, ${tx.json(answers)} from a returning assignment_id as id`;
  await tx.unsafe('set local session_replication_role = origin');
  return made!.id as string;
};
const every = async (tx: Tx, by: 'item' | 'client', limit = 3) => {
  const rows: J[] = [];
  let after: string | null = null;
  let first: J | null = null;
  do {
    const page: J = await list(tx, OPEN, { by, limit, after });
    first ??= page;
    const named = page.rows.map((r: J) => r.client);
    expect(Object.keys(page.clients).sort()).toEqual(
      [...new Set(named)].sort(),
    );
    rows.push(...page.rows);
    after = page.next;
  } while (after);
  return { rows, first: first! };
};
const sum = (x: J) =>
  Object.values(x).reduce((a: number, n) => a + Number(n), 0);
const refused = (tx: Tx, fn: (s: Tx) => Promise<unknown>) =>
  tx
    .savepoint((s) => fn(s as unknown as Tx))
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );
const counted = async (tx: Tx, table: string) => {
  await tx.unsafe('reset role');
  return Number((await tx.unsafe(`select count(*) as n from ${table}`))[0]!.n);
};

describe('the coach’s Today', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('has one number for the work on every read', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      const gym = (await call(tx, 'public.coach_work_summary()')).gyms.find(
        (g: J) => g.ws === GYM,
      );
      const month = await call(
        tx,
        `public.coach_my_work($1::uuid, date_trunc('month', now() at time zone 'Africa/Cairo')::date)`,
        [GYM],
      );
      const pages = await call(
        tx,
        `public.coach_checkin_page($1::uuid,true,'all',null,'urgent',1,0)`,
        [GYM],
      );
      expect(t.totals.open).toBeGreaterThan(0);
      expect([gym.open, gym.late]).toEqual([t.totals.open, t.totals.band.late]);
      expect(month.open).toMatchObject({
        checkin: t.totals.kind.checkin,
        plan: t.totals.kind.plan,
        swap: t.totals.kind.food,
      });
      expect(pages.open.mine).toBe(t.totals.kind.checkin);
      expect(sum(t.totals.band)).toBe(t.totals.open);
      expect(sum(t.totals.kind)).toBe(t.totals.open);
      for (const band of OPEN)
        expect(sum(t.totals.cross[band])).toBe(t.totals.band[band]);
      const missed = t.hours.reduce((a: number, h: J) => a + h.missed, 0);
      expect(missed + t.ring.before).toBe(t.totals.band.late);
      const open = t.marks.filter((m: J) => m.state === 'open').length;
      expect(open + t.ring.before + t.ring.after + t.totals.band.undated).toBe(
        t.totals.open,
      );
    });
  });

  it('pages to the end with every item once, and every client once', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      const items = await every(tx, 'item');
      const ids = items.rows.map((r) => `${r.kind}:${r.ref}`);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(t.totals.open);
      const clients = await every(tx, 'client');
      expect(clients.rows.length).toBe(clients.first.heads);
      expect(clients.first.heads).toBe(t.heads.open);
      expect(clients.rows.reduce((a, r) => a + 1 + sum(r.others), 0)).toBe(
        t.totals.open,
      );
      expect(t.people.map((p: J) => p.client)).toEqual(
        clients.rows.slice(0, 60).map((r) => r.client),
      );
      const last = items.rows.at(-1)!;
      const deep = await list(tx, OPEN, {
        limit: 3,
        focus: `${last.kind}:${last.ref}`,
      });
      expect(deep.focus).toMatchObject({ state: 'open', index: ids.length });
      expect(deep.rows.map((r: J) => r.ref)).toContain(last.ref);
    });
  });

  it('gives every check-in its own day', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      const items = [
        ...(await every(tx, 'item', 30)).rows,
        ...checkinItems(t.people).map((i) => i.item),
      ];
      const checkins = items.filter((i) => i.kind === 'checkin');
      expect(checkins.length).toBeGreaterThan(0);
      await tx.unsafe('reset role');
      for (const i of checkins) {
        const [a] = await tx.unsafe(
          'select occurrence_key from public.form_assignments where id = $1::uuid',
          [i.ref as string],
        );
        expect(a!.occurrence_key).toBe(`weekly_checkin:${String(i.on)}`);
      }
    });
  });

  it('keeps everything a client owes beside the asked band', async () => {
    await inRollback(async (tx) => {
      await sentCheckin(tx, { bodyWeight: 70 });
      await as(tx, KARIM);
      const items = (await every(tx, 'item', 30)).rows;
      const late = await list(tx, ['late'], { by: 'client' });
      expect(late.rows.length).toBeGreaterThan(0);
      for (const row of late.rows) {
        const owed = items.filter((i) => i.client === row.client);
        expect(1 + sum(row.others)).toBe(owed.length);
        expect(row.lead.band).toBe('late');
      }
      expect(late.total).toBe(items.filter((i) => i.band === 'late').length);
    });
  });

  it('gives each check-in the week number of the client’s own file', async () => {
    await inRollback(async (tx) => {
      await tx.unsafe('reset role');
      const gym = await tx.unsafe(
        'select id from public.clients where workspace_id = $1::uuid',
        [GYM],
      );
      await as(tx, KARIM);
      let numberedOnes = 0;
      for (const { id: client } of gym) {
        let read = await rows(tx, [client as string]);
        const row = read.rows?.[0];
        if (!row) continue;
        // The fixture dates its check-ins today, off the weekly count: move each back to the day the count asked.
        if (row.term?.start && row.weeks.length) {
          await tx.unsafe('reset role');
          await tx.unsafe('set local session_replication_role = replica');
          for (const w of row.weeks as J[])
            await tx.unsafe(
              `update public.form_assignments a set occurrence_key = 'weekly_checkin:' || x.day
               from (select $3::date + (($2::date - $3::date) / 7) * 7 as day) x
               where a.id = $1::uuid and not exists (select 1 from public.form_assignments o
                 where o.workspace_id = a.workspace_id and o.client_id = a.client_id
                   and o.occurrence_key = 'weekly_checkin:' || x.day)`,
              [w.id, w.on, row.term.start],
            );
          await tx.unsafe('set local session_replication_role = origin');
          await as(tx, KARIM);
          read = await rows(tx, [client as string]);
        }
        const file = coachFileFrom(
          await call(tx, 'public.coach_client_file($1::uuid,$2::uuid)', [
            GYM,
            client,
          ]),
          KARIM,
          NOTHING,
        );
        if (!file) continue;
        const inFile = new Map(
          settle(file as never).terms.flatMap((t) =>
            t.checkins.map((c) => [c.id, c.k] as const),
          ),
        );
        for (const [id, week] of weeksOf(read)) {
          numberedOnes += 1;
          expect(week.k).toBe(inFile.get(id));
        }
      }
      expect(numberedOnes).toBeGreaterThan(0);
    });
  });

  it('answers one hour of the day with the items of that hour', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      await tx.unsafe('reset role');
      const [day] = await tx.unsafe(
        `select app_private.f23_cairo_date_start((now() at time zone 'Africa/Cairo')::date) as at`,
      );
      await as(tx, KARIM);
      for (let h = 0; h < 24; h++) {
        const at = (n: number) =>
          new Date(new Date(day!.at).getTime() + n * 3_600_000).toISOString();
        const page = await list(tx, ['late', 'today'], {
          from: at(h),
          to: at(h + 1),
        });
        expect(page.total).toBe(t.hours[h].open + t.hours[h].missed);
      }
    });
  });

  it('says a part it could not read, never zero', async () => {
    await inRollback(async (tx) => {
      await tx.unsafe(
        'alter table public.food_replacement_requests rename to food_gone',
      );
      await as(tx, KARIM);
      const t = await today(tx);
      expect(t.sources.food).toBe('failed');
      expect(t.at_least).toBe(true);
      expect(t.totals.kind.food).toBeNull();
      expect(t.totals.cross.late.food).toBeNull();
      expect(t.heads.open).toBeNull();
      const gym = (await call(tx, 'public.coach_work_summary()')).gyms.find(
        (g: J) => g.ws === GYM,
      );
      expect([gym.food, gym.open, gym.sources.food]).toEqual([
        null,
        null,
        'failed',
      ]);
    });
  });

  it('previews at most three answers, viewed but never opened', async () => {
    await inRollback(async (tx) => {
      const made = await sentCheckin(tx, { bodyWeight: 70 });
      await as(tx, KARIM);
      const items = await every(tx, 'item', 30);
      const one = items.rows.find((r) => r.ref === made)!;
      const opens = await counted(tx, 'app_private.checkin_answer_opens');
      const views = await counted(tx, 'public.audit_events');
      await as(tx, KARIM);
      const got = await call(
        tx,
        'public.coach_checkin_preview($1::uuid,$2::uuid)',
        [GYM, one.ref],
      );
      expect(got.status).toBe('ok');
      expect(got.answers.length).toBeGreaterThan(0);
      expect(got.answers.length).toBeLessThanOrEqual(3);
      expect(got.answers.filter((a: J) => 'delta' in a).length).toBeLessThan(2);
      expect(await counted(tx, 'app_private.checkin_answer_opens')).toBe(opens);
      expect(await counted(tx, 'public.audit_events')).toBeGreaterThan(views);
    });
  });

  it('records the earlier answers as viewed only when a difference from them is sent', async () => {
    for (const [earlier, later, records] of [
      [{ bodyWeight: 71.5 }, { bodyWeight: 68 }, 2],
      [{ bodyWeight: 'seventy one and a half' }, { bodyWeight: 68 }, 1],
    ] as const)
      await inRollback(async (tx) => {
        await sentCheckin(tx, earlier, 9);
        const now = await sentCheckin(tx, later, 2);
        const views = () =>
          counted(
            tx,
            `public.audit_events where action = 'form.answer_viewed' and actor_user_id = '${KARIM}'`,
          );
        const before = await views();
        await as(tx, KARIM);
        const got = await call(
          tx,
          'public.coach_checkin_preview($1::uuid,$2::uuid)',
          [GYM, now],
        );
        expect((await views()) - before).toBe(records);
        if (records === 2) expect(got.answers[0].delta).toBe('-3.5');
        else {
          expect(got.answers[0]).not.toHaveProperty('delta');
          expect(JSON.stringify(got.answers)).not.toMatch(/seventy|71/);
        }
      });
  });

  it('judges a refused review and an open dispute as the lists do', async () => {
    await inRollback(async (tx) => {
      const [po] =
        await tx`select user_id from public.staff_profiles where role = 'platform_owner' limit 1`;
      await sentCheckin(tx, { bodyWeight: 70 }, 3, 0);
      await sentCheckin(tx, { bodyWeight: 80 }, 4, 1);
      await as(tx, KARIM);
      const rows = (await every(tx, 'item', 30)).rows.filter(
        (r) => r.kind === 'checkin',
      );
      const [refusedOne, disputed] = rows;
      await call(
        tx,
        'public.confirm_trainer_checkin_followup($1::uuid,$2::uuid)',
        [GYM, refusedOne!.ref],
      );
      await as(tx, po!.user_id as string);
      await call(
        tx,
        `public.reject_checkin_followup($1::uuid,$2::uuid,'Nobody was called')`,
        [GYM, refusedOne!.ref],
      );
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`insert into app_private.workforce_checkin_disputes
        (workspace_id, assignment_id, reason_code, actor_user_id, idempotency_key, request_hash)
        values (${GYM}, ${disputed!.ref as string}, 'recorded_time_incorrect', ${po!.user_id as string}, gen_random_uuid(), 'x')`;
      await tx.unsafe('set local session_replication_role = origin');
      await as(tx, KARIM);
      const listed = (await every(tx, 'item', 30)).rows.map((r) => r.ref);
      const preview = (ref: unknown) =>
        call(tx, 'public.coach_checkin_preview($1::uuid,$2::uuid)', [GYM, ref]);
      expect((await preview(refusedOne!.ref)).status).toBe(
        listed.includes(refusedOne!.ref) ? 'ok' : 'answered',
      );
      expect(listed).not.toContain(disputed!.ref);
      expect((await preview(disputed!.ref)).status).toBe('gone');
    });
  });

  it('says where a focused item is, outside the asked band too', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const other = (await every(tx, 'item', 30)).rows.find(
        (r) => r.band !== 'late',
      )!;
      const got = await list(tx, ['late'], {
        focus: `${String(other.kind)}:${String(other.ref)}`,
      });
      expect(got.focus).toMatchObject({
        state: 'open',
        band: other.band,
        index: null,
      });
    });
  });

  it('gives the counts after a review, and the same words on a second one', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const before = await today(tx);
      const items = await every(tx, 'item', 30);
      const one = items.rows.find((r) => r.kind === 'checkin')!;
      await call(
        tx,
        'public.confirm_trainer_checkin_followup($1::uuid,$2::uuid)',
        [GYM, one.ref],
      );
      const after = await call(
        tx,
        'public.coach_after_task($1::uuid,$2::uuid)',
        [GYM, one.client],
      );
      expect(after.totals.open).toBe(before.totals.open - 1);
      expect(after.day.count).toBe(before.totals.done + 1);
      expect(after.client.items.map((i: J) => i.ref)).not.toContain(one.ref);
      const gone = await list(tx, OPEN, { focus: `checkin:${one.ref}` });
      expect(gone.focus.state).toBe('done_by_me');
      expect(
        (
          await call(tx, 'public.coach_checkin_preview($1::uuid,$2::uuid)', [
            GYM,
            one.ref,
          ])
        ).status,
      ).toBe('answered');
    });
  });

  it('carries no money and no colleague, and refuses everybody else', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      const text = JSON.stringify(t);
      expect(text).not.toContain(OMAR);
      expect(text).not.toContain(KARIM);
      expect(text).not.toMatch(/"(price|minor|amount|salary|phone)/);
      for (const who of [null, '00000000-0000-4000-8000-0000000000ff']) {
        await as(tx, who);
        expect(await refused(tx, (s) => today(s))).toBe('42501');
        expect(
          await refused(tx, (s) =>
            call(s, 'public.coach_after_task($1::uuid,$2::uuid)', [GYM, KARIM]),
          ),
        ).toBe('42501');
      }
      await as(tx, KARIM);
      expect(
        await refused(tx, (s) =>
          today(s, 30, 40, '5b000000-0000-4000-8000-000000000001'),
        ),
      ).toBe('42501');
      expect(await refused(tx, (s) => list(s, ['late', 'done']))).toBe('22023');
    });
  });
});
