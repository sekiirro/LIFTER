import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** A coach's published months (20270331010200), and the owner's answer unchanged by the shared body. Always taken back. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const PERF_GYM = '99990000-0000-4000-8000-000000010000';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const PLATFORM_OWNER = '926bf3d6-d98e-4531-ac27-325aa4c04534';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
type Tx = TransactionSql;
type Coach = {
  status: string;
  named: number;
  next: number | null;
  places: { n: number; name: string; drawing?: string }[];
};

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

/** The owner's function exactly as it stood before this migration, under another name. */
async function before(tx: Tx) {
  const text = readFileSync(
    'supabase/migrations/20270330020000_coaches_work_and_published_months.sql',
    'utf8',
  );
  const start = text.indexOf('create function public.wo_leaderboard_month(');
  const body = text.slice(start, text.indexOf('end $$;', start) + 7);
  await tx.unsafe('reset role');
  await tx.unsafe(
    body.replace('public.wo_leaderboard_month(', 'public.lb_before('),
  );
  await tx.unsafe(
    'revoke all on function public.lb_before(uuid,text,integer,integer) from public, anon, service_role',
  );
  await tx.unsafe(
    'grant execute on function public.lb_before(uuid,text,integer,integer) to authenticated',
  );
}
/** The answer of a function as text, or its error code. */
const told = (
  tx: Tx,
  fn: string,
  ws: string,
  m: string | null,
  after: number,
  limit: number,
) =>
  tx
    .savepoint((s) =>
      s.unsafe(
        `select public.${fn}($1::uuid, $2::text, $3::int, $4::int)::text as v`,
        [ws, m, after, limit],
      ),
    )
    .then(
      (r) => (r as unknown as { v: string }[])[0]!.v,
      (e: { code: string }) => e.code,
    );
const coach = async (tx: Tx, m: string | null = null, after = 0, limit = 60) =>
  JSON.parse(
    await told(tx, 'coach_leaderboard_month', GYM, m, after, limit),
  ) as Coach;

/** Six people of the gym, a month decided twice, a newer one with people left out, and one still waiting. */
async function months(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  for (const t of [
    'leaderboard_current_publications',
    'leaderboard_entries',
    'leaderboard_publications',
    'client_leaderboard_opt_outs',
  ])
    await tx.unsafe(`delete from public.${t} where workspace_id = '${GYM}'`);
  const people = (
    await tx<
      { id: string }[]
    >`select id from public.clients where workspace_id = ${GYM} and approval_state = 'approved'
      and deactivated_at is null order by id limit 6`
  ).map((r) => r.id);
  const publish = async (
    m: string,
    ids: string[],
    state: string,
    days: number,
    out: unknown = null,
  ) => {
    const id = randomUUID();
    await tx`insert into public.leaderboard_publications (id, workspace_id, period_month, state, operation_key, created_by,
        created_at, decided_by, decided_at, decision_audit_event_id, left_out)
      values (${id}, ${GYM}, ${`${m}-01`}, ${state}, ${randomUUID()}, ${PLATFORM_OWNER}, now() - ${days + 1} * interval '1 day',
        ${state === 'pending' ? null : PLATFORM_OWNER}, ${state === 'pending' ? null : tx`now() - ${days} * interval '1 day'`},
        ${state === 'pending' ? null : 1}, ${out ? tx.json(out as never) : null})`;
    for (const [i, c] of ids.entries())
      await tx`insert into public.leaderboard_entries (workspace_id, publication_id, client_id, rank, ahead_by)
        values (${GYM}, ${id}, ${c}, ${i + 1}, ${i < ids.length - 1 ? 'score' : null})`;
    return id;
  };
  await publish('2026-09', people.slice(0, 3), 'approved', 60);
  await publish('2026-09', [...people.slice(0, 3)].reverse(), 'approved', 55);
  const current = await publish('2026-10', people.slice(0, 5), 'approved', 20, [
    { client_id: people[5], reason: 'checkin' },
  ]);
  await publish('2026-11', people.slice(0, 2), 'pending', 1);
  await tx`insert into public.leaderboard_current_publications (workspace_id, publication_id) values (${GYM}, ${current})`;
  await tx.unsafe('set local session_replication_role = origin');
  return people;
}
const hide = (tx: Tx, c: string) =>
  tx`insert into public.client_leaderboard_opt_outs (workspace_id, client_id, actor_user_id, audit_event_id) values (${GYM}, ${c}, ${c}, 1)`;

describe('published months', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('answers the owner, the Platform Owner, a coach and nobody exactly as before', async () => {
    await inRollback(async (tx) => {
      const people = await months(tx);
      await before(tx);
      let compared = 0;
      const same = async () => {
        for (const who of [OWNER, PLATFORM_OWNER, KARIM, null])
          for (const ws of [GYM, PERF_GYM])
            for (const [m, after, limit] of [
              [null, 0, 60],
              [null, 0, 1],
              [null, 2, 2],
              [null, 4, 100],
              ['2026-10', 0, 60],
              ['2026-09', 0, 60],
              ['2026-11', 0, 60],
              ['2019-01', 0, 60],
              ['bad', 0, 60],
              [null, -1, 60],
              [null, 0, 0],
            ] as const) {
              await as(tx, who);
              expect([
                who,
                ws,
                m,
                after,
                limit,
                await told(tx, 'wo_leaderboard_month', ws, m, after, limit),
              ]).toEqual([
                who,
                ws,
                m,
                after,
                limit,
                await told(tx, 'lb_before', ws, m, after, limit),
              ]);
              compared++;
            }
      };
      await same();
      for (const gone of [people[0]!, people[2]!, people[4]!]) {
        await tx.unsafe('reset role');
        await hide(tx, gone);
        await same();
      }
      expect(compared).toBe(4 * 4 * 2 * 11);
    });
  });

  it('gives a coach visible places only, paged by their number, and hiding one changes nothing else', async () => {
    await inRollback(async (tx) => {
      const people = await months(tx);
      await as(tx, KARIM);
      const full = await coach(tx);
      expect(full.places.map((p) => p.n)).toEqual([1, 2, 3, 4, 5]);
      expect(Object.keys(full).sort()).toEqual([
        'current',
        'month',
        'months',
        'named',
        'next',
        'places',
        'status',
        'ws',
      ]);
      for (const p of full.places)
        expect(
          Object.keys(p).filter((k) => !['n', 'name', 'drawing'].includes(k)),
        ).toEqual([]);
      await tx.unsafe('reset role');
      await hide(tx, people[0]!);
      await hide(tx, people[2]!);
      await as(tx, KARIM);
      const less = await coach(tx);
      expect(less.places.map((p) => p.name)).toEqual(
        [1, 3, 4].map((i) => full.places[i]!.name),
      );
      expect(less.places.map((p) => p.n)).toEqual([1, 2, 3]);
      expect(less.named).toBe(3);
      const one = await coach(tx, null, 0, 2);
      const two = await coach(tx, null, one.next!, 2);
      expect([...one.places, ...two.places]).toEqual(less.places);
      expect(two.next).toBeNull();
    });
  });

  it('hides one person and changes nothing else, in every coach answer', async () => {
    await inRollback(async (tx) => {
      const people = await months(tx);
      const asked = [null, '2026-09', '2026-10', '2026-11'].flatMap((m) =>
        [1, 2, 60].map((limit) => [m, limit] as const),
      );
      /** Every answer, pages joined. */
      const all = async () => {
        await as(tx, KARIM);
        const out: (Coach & { joined: Coach['places'] })[] = [];
        for (const [m, limit] of asked) {
          const first = await coach(tx, m, 0, limit);
          const joined = [...(first.places ?? [])];
          for (let p = first; p.next;)
            joined.push(...(p = await coach(tx, m, p.next, limit)).places);
          out.push({ ...first, joined });
        }
        await tx.unsafe('reset role');
        return out;
      };
      const full = await all();
      for (const gone of people) {
        await tx.unsafe('savepoint one');
        const [u] =
          await tx`select app_private.f24_visible_username(${GYM}, ${gone}) as name`;
        await hide(tx, gone);
        const now = await all();
        for (const [i, was] of full.entries()) {
          const left = was.joined
            .filter((x) => x.name !== u!.name)
            .map((x, k) => ({ ...x, n: k + 1 }));
          const strip = (a: Coach & { joined: unknown }) => ({
            ...a,
            joined: undefined,
            places: undefined,
            next: undefined,
            named: undefined,
          });
          expect(strip(now[i]!)).toEqual(strip(was));
          expect(now[i]!.joined).toEqual(left);
          if (was.status === 'ok') expect(now[i]!.named).toBe(left.length);
        }
        await tx.unsafe('rollback to savepoint one');
      }
    });
  });

  it('refuses a coach of another gym, the owner and somebody signed out at the coach’s door, and hides the shared body', async () => {
    await inRollback(async (tx) => {
      await months(tx);
      await as(tx, KARIM);
      expect(
        await told(tx, 'coach_leaderboard_month', PERF_GYM, null, 0, 60),
      ).toBe('42501');
      await expect(
        tx.savepoint(
          (s) =>
            s`select app_private.leaderboard_month(${GYM}, null, 0, 60, false)`,
        ),
      ).rejects.toMatchObject({ code: '42501' });
      for (const who of [OWNER, null]) {
        await as(tx, who);
        expect(
          await told(tx, 'coach_leaderboard_month', GYM, null, 0, 60),
        ).toBe('42501');
      }
    });
  });
});
