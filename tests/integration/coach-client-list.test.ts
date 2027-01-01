import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { FAR_GYM as PERF_GYM, ownerGym } from './owner-gym-fixture';

/** The coach's door on the one clients list (20270331010400): the owner's answer item by item, less money and colleagues. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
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
const question = (over: J = {}) => ({
  search_tokens: [],
  filters: {},
  sort: { field: 'urgency', direction: 'asc' },
  page: { limit: 100, cursor: null },
  ...over,
});
const place = async (
  tx: Tx,
  door: 'wo' | 'coach',
  q: J = question(),
  client: string | null = null,
  page: number | null = 0,
  gym = GYM,
) =>
  (
    await tx.unsafe(
      `select public.${door}_client_place($1::uuid, $2::jsonb, $3::uuid, $4::int) as v`,
      [gym, tx.json(q as never) as never, client, page],
    )
  )[0]!.v as J;
const rows = async (tx: Tx, door: 'wo' | 'coach', ids: string[], gym = GYM) =>
  (
    await tx.unsafe(
      `select public.${door}_client_rows($1::uuid, $2::uuid[]) as v`,
      [gym, ids as never],
    )
  )[0]!.v as J;
const code = (tx: Tx, fn: (s: Tx) => Promise<unknown>) =>
  tx
    .savepoint((s) => fn(s as unknown as Tx))
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );
/** Every key name anywhere in an answer. */
const keys = (x: unknown, out = new Set<string>()) => {
  if (Array.isArray(x)) x.forEach((y) => keys(y, out));
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      out.add(k);
      keys(v, out);
    }
  return out;
};

describe('the coach’s clients list', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('is the owner’s list in the same order, with phone and without a colleague’s name', async () => {
    await inRollback(async (tx) => {
      await as(tx, OWNER);
      const owner = await place(tx, 'wo');
      await as(tx, KARIM);
      const coach = await place(tx, 'coach');
      const ids = owner.clients.map((c: J) => c.clientId);
      expect(coach.clients.map((c: J) => c.clientId)).toEqual(ids);
      expect([coach.total, coach.page, coach.start, coach.after]).toEqual([
        owner.total,
        owner.page,
        owner.start,
        owner.after,
      ]);
      for (const [i, c] of coach.clients.entries()) {
        const same = (row: J) =>
          Object.fromEntries(
            Object.entries(row).filter(
              ([k]) =>
                ![
                  'responsibleTrainerName',
                  'isAssignedToMe',
                  'phone',
                  'remainingSeconds',
                  'elapsedSeconds',
                  'urgencyRemainingSeconds',
                ].includes(k),
            ),
          );
        const { phone } = c;
        expect(same(c)).toEqual(same(owner.clients[i]));
        expect(typeof phone === 'string' || phone === null).toBe(true);
      }
      const mine = await place(
        tx,
        'coach',
        question({ filters: { trainerIds: [KARIM] } }),
      );
      expect(mine.total).toBe(
        coach.clients.filter((c: J) => c.isAssignedToMe).length,
      );
      expect(mine.total).toBeGreaterThan(0);
      const all = keys(coach);
      expect(all.has('responsibleTrainerName')).toBe(false);
    });
  });

  it('pages through everybody once, and stands the client among their neighbours', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const full = await place(tx, 'coach');
      const ids = full.clients.map((c: J) => c.clientId);
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const p = await place(
          tx,
          'coach',
          question({ page: { limit: 5, cursor } }),
          null,
          Math.floor(seen.length / 5),
        );
        seen.push(...p.clients.map((c: J) => c.clientId));
        cursor = p.after;
      } while (cursor);
      expect(seen).toEqual(ids);
      const one = await place(tx, 'coach', question(), ids[3], null);
      expect([one.position, one.prev.id, one.next.id]).toEqual([
        4,
        ids[2],
        ids[4],
      ]);
      expect(Object.keys(one.me).sort()).toEqual(['code', 'life', 'name']);
      await tx.unsafe('reset role');
      const [far] = await tx.unsafe(
        `select id from public.clients where workspace_id = '${PERF_GYM}' limit 1`,
      );
      await as(tx, KARIM);
      expect(
        (await place(tx, 'coach', question(), far!.id, null)).me,
      ).toBeNull();
    });
  });

  it('tells rows without money and without saying who reviewed or whose client it is', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const ids = (await place(tx, 'coach')).clients
        .slice(0, 50)
        .map((c: J) => c.clientId);
      const answer = await rows(tx, 'coach', ids);
      await as(tx, OWNER);
      const owner = await rows(tx, 'wo', ids);
      expect(answer.rows.map((r: J) => r.id)).toEqual(
        owner.rows.map((r: J) => r.id),
      );
      const all = keys(answer);
      for (const k of [
        'price',
        'cur',
        'extra',
        'payments',
        'coach',
        'by',
        'open',
        'minor',
        'look',
      ])
        expect([k, all.has(k)]).toEqual([k, false]);
      for (const [i, r] of answer.rows.entries()) {
        const o = owner.rows[i];
        expect([r.from, r.ice, r.line, r.mine]).toEqual([
          o.from,
          o.ice,
          o.line,
          o.coach?.id === KARIM,
        ]);
        expect(r.weeks.map((w: J) => [w.id, w.sent, w.seen, w.by_me])).toEqual(
          o.weeks.map((w: J) => [w.id, w.sent, w.seen, w.by === KARIM]),
        );
        if (!r.mine) expect(r.weeks.filter((w: J) => w.why)).toEqual([]);
      }
    });
  });

  it('refuses other coaches’ filters, other gyms and everybody who is not a working coach', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      for (const filters of [
        { trainerIds: [OMAR] },
        { includeUnassigned: true },
        { workspaceIds: [GYM] },
      ])
        expect((await place(tx, 'coach', question({ filters }))).status).toBe(
          'invalid_input',
        );
      expect(
        (await place(tx, 'coach', question({ search_tokens: ['omar'] }))).total,
      ).toBeLessThan((await place(tx, 'coach')).total);
      expect(
        await code(tx, (s) => place(s, 'coach', question(), null, 0, PERF_GYM)),
      ).toBe('42501');
      expect(await code(tx, (s) => rows(s, 'coach', [], PERF_GYM))).toBe(
        '42501',
      );
      for (const who of [OWNER, null]) {
        await as(tx, who);
        expect(await code(tx, (s) => place(s, 'coach'))).toBe('42501');
        expect(await code(tx, (s) => rows(s, 'coach', []))).toBe('42501');
      }
    });
  });
});
