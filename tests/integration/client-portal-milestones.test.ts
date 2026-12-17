import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { anonClient } from './harness';
import {
  asUser,
  clientRead,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';
import { installClientMilestonesMigration } from './client-milestones-fixture';

let p: PortalFixture;
let active: PortalClient;
let other: PortalClient;

beforeAll(async () => {
  p = await portalFixture();
  await installClientMilestonesMigration(p.db);
  active = await p.makeClient({ activate: true, label: 'milestones-active' });
  other = await p.makeClient({ activate: true, label: 'milestones-other' });
});
afterAll(async () => p?.close());

async function mark(userId: string, kind: string, value: string) {
  return p.db.begin((tx) =>
    asUser(tx, userId, async (inner) => {
      const [row] = await inner`
        select public.client_mark_milestone_seen(${kind}, ${value}) as value`;
      return row!.value as {
        client_id: string;
        kind: string;
        value: string;
        seen_at: string;
      };
    }),
  );
}

describe('CP-BG-04/05 client milestones', () => {
  it('is idempotent for repeated values and projects both allowed kinds', async () => {
    const plansReadyValue = `${randomUUID()}:${randomUUID()}`;
    const first = await mark(active.authUserId, 'plans_ready', plansReadyValue);
    const repeated = await mark(
      active.authUserId,
      'plans_ready',
      plansReadyValue,
    );
    expect(repeated).toEqual(first);

    const tour = await mark(active.authUserId, 'tour_v1', 'done');
    expect(tour).toMatchObject({ kind: 'tour_v1', value: 'done' });
    const overview = await clientRead(p.db, active.authUserId, 'overview');
    expect(overview.milestones).toEqual({
      plans_ready: { value: plansReadyValue, seenAt: first.seen_at },
      tour_v1: { value: 'done', seenAt: tour.seen_at },
    });
  });

  it('keeps other clients from reading or writing milestone rows', async () => {
    const isolated = await p.makeClient({
      activate: true,
      label: 'milestones-isolation',
    });
    const activeValue = `${randomUUID()}:${randomUUID()}`;
    await mark(isolated.authUserId, 'plans_ready', activeValue);
    await mark(other.authUserId, 'tour_v1', 'done');
    expect(
      (await clientRead(p.db, isolated.authUserId, 'overview')).milestones,
    ).toEqual({
      plans_ready: { value: activeValue, seenAt: expect.any(String) },
    });
    expect(
      (await clientRead(p.db, other.authUserId, 'overview')).milestones,
    ).toEqual({
      tour_v1: { value: 'done', seenAt: expect.any(String) },
    });

    const foreignReadDenied = await p.db
      .begin((tx) =>
        asUser(tx, other.authUserId, async (inner) => {
          await inner`select count(*)::int from app_private.client_milestones`;
        }),
      )
      .then(
        () => false,
        () => true,
      );
    expect(foreignReadDenied).toBe(true);

    const foreignWriteDenied = await p.db
      .begin((tx) =>
        asUser(tx, other.authUserId, async (inner) => {
          await inner`insert into app_private.client_milestones(client_id,kind,value)
            values (${isolated.clientId}::uuid,'tour_v1','done')`;
        }),
      )
      .then(
        () => false,
        () => true,
      );
    expect(foreignWriteDenied).toBe(true);
  });

  it('rejects invalid kinds and unauthenticated writes', async () => {
    const invalid = await p.db
      .begin((tx) =>
        asUser(tx, active.authUserId, async (inner) => {
          await inner`select public.client_mark_milestone_seen('unknown', 'x')`;
        }),
      )
      .then(
        () => false,
        () => true,
      );
    expect(invalid).toBe(true);

    const anon = await anonClient().rpc('client_mark_milestone_seen', {
      p_kind: 'tour_v1',
      p_value: 'done',
    });
    expect(anon.error).not.toBeNull();
  });
});
