import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calculateCairoD03Deadline } from '../../lib/forms/cairo-deadline';
import { readyAndPublishPlan } from '../../lib/plans/ready-and-publish';
import { anonClient } from './harness';
import {
  asUser,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';
import { seedSubmittedIntake } from './f17-plan-publish-fixture';

let p: PortalFixture;
let client: PortalClient;
let other: PortalClient;
let lateClient: PortalClient;
beforeAll(async () => {
  p = await portalFixture();
  client = await p.makeClient({ activate: false, label: 'CP status' });
  other = await p.makeClient({ activate: false, label: 'CP other' });
  lateClient = await p.makeClient({ activate: false, label: 'CP late' });
});
afterAll(async () => p?.close());

async function status(userId: string) {
  return p.db.begin((tx) =>
    asUser(tx, userId, async (inner) => {
      const [row] =
        await inner`select public.client_plan_preparation_status() as value`;
      return row!.value as Record<string, unknown>;
    }),
  );
}
async function intake(deadlineAt: Date, target: PortalClient = client) {
  await p.db.begin(async (tx) => {
    const assignment = await seedSubmittedIntake(
      tx,
      p.fixture.wsA.id,
      target.clientId,
    );
    const [submitted] =
      await tx`select submitted_at from app_private.form_submissions where assignment_id=${assignment}`;
    const submittedAt = submitted!.submitted_at as Date;
    const d = calculateCairoD03Deadline(submittedAt.toISOString());
    await tx`insert into app_private.form_submission_slas(workspace_id,assignment_id,rule_id,start_date,day_five_date,deadline_at)
      values(${p.fixture.wsA.id},${assignment},'cairo-d03-v1',${d.startDate}::date,${d.dayFiveDate}::date,${deadlineAt})`;
  });
}
async function deliver(kind: 'workout' | 'nutrition') {
  const id = await p.createDraft(
    client.clientId,
    kind,
    `CP ${kind} ${randomUUID()}`,
  );
  const result = await readyAndPublishPlan(
    p.fixture.trainerA.client,
    {
      planId: id,
      expectedDraftVersion: 1,
      expectedPublishedRevision: 0,
      operationKey: randomUUID(),
    },
    kind,
  );
  expect(result).toMatchObject({ status: 'ok' });
}

describe('client plan preparation status CP-BG-01/02', () => {
  it('returns own status, Cairo working days, all delivery states, Friday crossing, and denies other roles', async () => {
    const early = await status(client.authUserId);
    expect(early.status).toBe('preparing');
    const [submitted] =
      await p.db`select submitted_at from app_private.form_submissions s join public.form_assignments a on a.id=s.assignment_id where a.client_id=${client.clientId} limit 1`;
    expect(submitted).toBeUndefined();
    await intake(new Date(Date.now() + 86400000));
    let value = await status(client.authUserId);
    expect(value.status).toBe('preparing');
    const cairoParts = new Intl.DateTimeFormat('en', {
      timeZone: 'Africa/Cairo',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const cairoHour = Number(
      cairoParts.find((part) => part.type === 'hour')?.value,
    );
    const cairoWeekday = cairoParts.find(
      (part) => part.type === 'weekday',
    )?.value;
    if (cairoHour >= 18 || cairoWeekday === 'Fri') {
      expect(value.workingDayIndex).toBeNull();
    } else {
      expect(value.workingDayIndex).toBeGreaterThanOrEqual(1);
    }
    expect(value.firstSubmittedAt).toBeTruthy();
    await deliver('workout');
    value = await status(client.authUserId);
    expect(value.status).toBe('partially_ready');
    await deliver('nutrition');
    value = await status(client.authUserId);
    expect(value.status).toBe('ready');
    expect(value.deliveredKinds).toEqual(['nutrition', 'workout']);
    for (const staff of [
      p.fixture.trainerA,
      p.fixture.woA,
      p.fixture.salesA,
      p.fixture.po,
      p.fixture.trainerB,
    ])
      expect(
        (await staff.client.rpc('client_plan_preparation_status')).error,
      ).not.toBeNull();
    await p.db.begin(async (tx) => {
      await tx`set local session_replication_role=replica`;
      await tx`update public.clients set deletion_state='deletion_pending'
        where id=${client.clientId}::uuid`;
    });
    await expect(status(client.authUserId)).rejects.toThrow();
    await p.db.begin(async (tx) => {
      await tx`set local session_replication_role=replica`;
      await tx`update public.clients set deletion_state='active'
        where id=${client.clientId}::uuid`;
    });
    await p.db`update public.workspaces set suspended_at=clock_timestamp()
      where id=${p.fixture.wsA.id}::uuid`;
    await expect(status(client.authUserId)).rejects.toThrow();
    await p.db`update public.workspaces set suspended_at=null
      where id=${p.fixture.wsA.id}::uuid`;
    expect(
      (await anonClient().rpc('client_plan_preparation_status')).error,
    ).not.toBeNull();
    const ownOther = await status(other.authUserId);
    expect(ownOther.firstSubmittedAt).toBeNull();
    expect(ownOther.deliveredKinds).toEqual([]);
  });

  it('marks elapsed SLA overdue unless both kinds are delivered and matches documented Cairo Friday cases', async () => {
    const fridayCase = calculateCairoD03Deadline('2026-10-30T10:00:00.000Z');
    expect(fridayCase).toMatchObject({
      startDate: '2026-10-31',
      dayFiveDate: '2026-11-04',
    });
    const saturday = calculateCairoD03Deadline('2026-10-29T12:00:00.000Z');
    expect(saturday.dayFiveDate).toBe('2026-11-03');
    await intake(new Date(Date.now() - 86400000), lateClient);
    const value = await status(lateClient.authUserId);
    expect(value.status).toBe('overdue');
  });
});
