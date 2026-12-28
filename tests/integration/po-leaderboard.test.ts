import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  publicOf,
  visibleOf,
  waitingOf,
} from '../../components/po/leaderboard/model';
import { ledgerFrom, overviewFrom } from '../../lib/platform-owner/leaderboard';
import { anonClient, sql } from './harness';
import {
  leaderboardClient,
  leaderboardContext,
  type LeaderboardClient,
  type LeaderboardContext,
} from './leaderboard-fixture';

// The Platform Owner's own reads (history, rule per place, clients left out, every workspace) and the promise that the
// names an approval shows are the names clients get. Synthetic data only.
let f: LeaderboardContext;
let people: LeaderboardClient[];
const db = sql();

beforeAll(async () => {
  f = await leaderboardContext();
  people = await Promise.all(
    Array.from({ length: 7 }, () => leaderboardClient(f)),
  );
}, 120_000);
afterAll(() => db.end());

const ledger = async () => {
  const r = await f.po.client.rpc('po_leaderboard_ledger', {
    p_workspace_id: f.wsA.id,
  });
  expect(r.error).toBeNull();
  return ledgerFrom(r.data)!.ledger;
};
const create = (more: Record<string, unknown> = {}) =>
  f.po.client.rpc('create_leaderboard_candidate', {
    p_workspace_id: f.wsA.id,
    p_client_ids: people.slice(0, 6).map((p) => p.clientId),
    p_operation_key: randomUUID(),
    ...more,
  });
const RULES = ['score', 'adherence', 'date', 'registration', 'kept', null];
const decide = (id: string, decision: string, shown?: string[]) =>
  f.po.client.rpc('decide_leaderboard_candidate', {
    p_publication_id: id,
    p_decision: decision,
    ...(shown ? { p_public: shown } : {}),
  });
const feature = (on: boolean) =>
  db`insert into public.workspace_features(workspace_id, feature_id, enabled, updated_by) values (${f.wsA.id}, 'leaderboard', ${on}, ${f.po.userId})
    on conflict (workspace_id, feature_id) do update set enabled = excluded.enabled`;

describe('Platform Owner leaderboard', () => {
  it('answers nobody but the Platform Owner', async () => {
    for (const who of [
      f.woA.client,
      f.trainerA.client,
      f.salesA.client,
      people[0]!.client,
      anonClient(),
    ]) {
      for (const [name, args] of [
        ['po_leaderboard_ledger', { p_workspace_id: f.wsA.id }],
        ['po_leaderboard_overview', undefined],
      ] as const) {
        const r = await who.rpc(name, args);
        expect(r.data).toBeNull();
        expect(r.error).not.toBeNull();
      }
    }
  });

  it('refuses reasons that do not fit the order they explain', async () => {
    const other = people[6]!.clientId;
    for (const wrong of [
      { p_ahead_by: ['score'] },
      { p_ahead_by: ['score', 'date', 'date', 'date', 'date', 'date'] },
      { p_ahead_by: ['score', 'why', 'date', 'date', 'date', null] },
      { p_left_out: { client_id: other } },
      { p_left_out: [{ client_id: people[0]!.clientId, reason: 'goal' }] },
      { p_left_out: [{ client_id: randomUUID(), reason: 'goal' }] },
      { p_left_out: [{ client_id: other, reason: 'weight 84kg' }] },
      { p_left_out: [{ client_id: other, reason: 'goal', score: 0.4 }] },
    ]) {
      const r = await create(wrong);
      expect(r.data, JSON.stringify(wrong)).toEqual({
        status: 'invalid_input',
      });
    }
  });

  it('keeps every month, its reasons and who was left out, and approves exactly what was shown', async () => {
    expect((await ledger()).results).toEqual([]);
    const made = await create({
      p_ahead_by: RULES,
      p_left_out: [{ client_id: people[6]!.clientId, reason: 'days', days: 9 }],
    });
    expect(made.data).toMatchObject({ status: 'created' });
    const id = made.data.publication_id as string;

    let wait = waitingOf(await ledger())!;
    expect(wait.entries.map((e) => [e.id, e.name, e.tie])).toEqual(
      people
        .slice(0, 6)
        .map((p, i) => [
          p.clientId,
          p.username,
          i && RULES[i] ? RULES[i] : undefined,
        ]),
    );
    expect(wait.out).toEqual([
      {
        id: people[6]!.clientId,
        name: people[6]!.username,
        why: 'days',
        days: 9,
      },
    ]);
    const shown = publicOf(wait).map((e) => e.name!);

    // Somebody leaves while the page is open: nothing is approved under names that are no longer right.
    expect(
      (await people[1]!.client.rpc('client_leaderboard_opt_out')).data,
    ).toEqual({ status: 'opted_out' });
    expect((await decide(id, 'approve', shown)).data).toEqual({
      status: 'names_changed',
    });
    wait = waitingOf(await ledger())!;
    expect(wait.entries[1]).toMatchObject({ rank: 2, name: null });
    const now = publicOf(wait);
    // The sixth moved up into the public five.
    expect(now.map((e) => e.rank)).toEqual([1, 3, 4, 5, 6]);

    // Switched off: approving says so instead of failing.
    await feature(false);
    expect(
      (
        await decide(
          id,
          'approve',
          now.map((e) => e.name!),
        )
      ).data,
    ).toEqual({
      status: 'feature_disabled',
    });
    expect((await create()).data).toEqual({ status: 'feature_disabled' });
    expect((await ledger()).on).toBe(false);
    await feature(true);

    expect(
      (
        await decide(
          id,
          'approve',
          now.map((e) => e.name!),
        )
      ).data,
    ).toEqual({
      status: 'approved',
    });
    const seen = await people[0]!.client.rpc('client_leaderboard_read');
    expect(seen.data).toMatchObject({
      status: 'available',
      entries: now.map((e, i) => ({ rank: i + 1, username: e.name })),
    });
    // What clients receive carries neither a reason nor an id.
    expect(Object.keys(seen.data.entries[0]).sort()).toEqual([
      'rank',
      'username',
    ]);
    const book = await ledger();
    expect(visibleOf(book)!.id).toBe(id);
    expect(book.results[0]!.decided).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
  });

  it('shows a month without reasons as such, and history survives a rejection', async () => {
    const made = await f.po.client.rpc('create_leaderboard_candidate', {
      p_workspace_id: f.wsA.id,
      p_client_ids: [people[2]!.clientId, people[0]!.clientId],
      p_operation_key: randomUUID(),
    });
    const id = made.data.publication_id as string;
    const wait = waitingOf(await ledger())!;
    expect(wait).toMatchObject({ reasons: false, out: null });

    const all = await f.po.client.rpc('po_leaderboard_overview');
    const row = overviewFrom(all.data)!.rows.find((r) => r.id === f.wsA.id)!;
    // One stays from second place, one from first; the other three leave.
    expect(row).toMatchObject({
      kind: 'wait',
      moves: { from: [1, 0], lost: [2, 3, 4], had: 5 },
    });
    expect((await decide(id, 'reject')).data).toEqual({ status: 'rejected' });
    const book = await ledger();
    expect(book.results.map((r) => r.state)).toEqual(['approved', 'rejected']);
    expect(visibleOf(book)!.id).not.toBe(id);
  });

  it('never lets a kept reason be rewritten', async () => {
    await expect(
      db`update public.leaderboard_entries set ahead_by = 'score' where workspace_id = ${f.wsA.id}`,
    ).rejects.toThrow('leaderboard_entry_immutable');
    await expect(
      db`update public.leaderboard_publications set left_out = '[]' where workspace_id = ${f.wsA.id}`,
    ).rejects.toThrow('leaderboard_publication_immutable');
  });
});
