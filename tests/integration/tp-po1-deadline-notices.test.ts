/* TP-PO-1 (TP-BG-07): time-based Trainer notices on isolated fixtures. The producer
 * is always scoped to this run's workspace; nothing else in the database is touched. */
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseStaffNotices } from '../../lib/progress-coaching/food-replacement/notice-projection';
import { admin, createStaff } from './harness';
import { portalFixture, type PortalFixture } from './client-portal-fixture';
import { seedSubmittedIntake } from './f17-plan-publish-fixture';
import { localSupabaseContainer } from './local-docker';

type Staff = Awaited<ReturnType<typeof createStaff>>;
const HOUR = 3_600_000;
const rollback = new Error('rollback');

let p: PortalFixture;
let ws: string;
let other: Staff;
let leaver: Staff;
let foreign: Staff;
let now: Date;
const client: Record<string, string> = {};
const source: Record<string, string> = {};

const at = (hours: number) => new Date(now.getTime() + hours * HOUR);

async function trainer(label: string, workspaceId: string) {
  const staff = await createStaff('trainer', label);
  const membership = await admin().from('workspace_memberships').insert({
    workspace_id: workspaceId,
    user_id: staff.userId,
    granted_by: p.fixture.po.userId,
  });
  expect(membership.error).toBeNull();
  return staff;
}

async function assign(clientId: string, trainerId: string) {
  const result = await p.fixture.po.client.rpc(
    'assign_client_responsible_trainer',
    {
      p_workspace_id: ws,
      p_client_id: clientId,
      p_trainer_user_id: trainerId,
    },
  );
  expect(result.error).toBeNull();
}

async function sla(assignmentId: string, deadline: Date) {
  await p.db`insert into app_private.form_submission_slas(
      workspace_id,assignment_id,rule_id,start_date,day_five_date,deadline_at)
    values(${ws},${assignmentId},'cairo-d03-v1',current_date - 5,current_date,${deadline.toISOString()})`;
}

async function addClient(key: string, trainerId: string) {
  client[key] = (
    await p.makeClient({ activate: true, label: `tp ${key}` })
  ).clientId;
  await assign(client[key]!, trainerId);
}

async function planClient(key: string, hours: number, trainerId: string) {
  await addClient(key, trainerId);
  source[key] = (await p.db.begin((tx) =>
    seedSubmittedIntake(tx, ws, client[key]!),
  )) as string;
  await sla(source[key]!, at(hours));
}

/** Weekly check-ins (one policy per workspace), each submitted `hoursAgo`;
 * the Trainer follow-up is due 24h after submission. */
async function checkinClients(entries: [string, number][]) {
  for (const [key] of entries) await addClient(key, p.fixture.trainerA.userId);
  const formId = randomUUID();
  const policyId = randomUUID();
  const audience = entries.map(([key]) => client[key]!);
  const definition = {
    questions: [{ id: 'q1', sectionId: 'intake', type: 'shortText' }],
  };
  await p.db.begin(async (tx) => {
    const [terms] =
      await tx`select version from app_private.terms_policy_versions
        where policy_kind='terms' and status='published' order by created_at desc limit 1`;
    const [workspace] =
      await tx`select created_by from public.workspaces where id=${ws}`;
    const occurrence = `weekly_checkin:${p.run}`;
    await tx`insert into public.forms(id,workspace_id,name)
      values(${formId},${ws},'TP synthetic check-in')`;
    await tx`insert into public.form_versions(
      workspace_id,form_id,version_number,terms_policy_version,definition,status
    ) values (${ws},${formId},1,${terms!.version},${tx.json(definition)},'published')`;
    await tx`insert into app_private.form_assignment_policies(
      id,workspace_id,form_id,version_number,audience_kind,specific_client_ids,
      trigger_kind,timing,stop_conditions,configured_by
    ) values (${policyId},${ws},${formId},1,'specific_clients',
      ${audience}::uuid[],'weekly_checkin','{}'::jsonb,
      '{"frozen":true,"inactive":true}'::jsonb,${workspace!.created_by})`;
    await tx`insert into app_private.form_assignment_occurrences(
      workspace_id,policy_id,occurrence_key,snapshot_at,audience_client_ids,
      version_number,trigger_kind,created_by
    ) values (${ws},${policyId},${occurrence},clock_timestamp(),
      ${audience}::uuid[],1,'weekly_checkin',${workspace!.created_by})`;
    for (const [key, hoursAgo] of entries) {
      const id = randomUUID();
      await tx`insert into public.form_assignments(
        id,workspace_id,client_id,form_id,version_number,terms_policy_version,
        version_snapshot,occurrence_key,audience_snapshot_at,client_deadline_at,
        policy_id,configured_by
      ) values (${id},${ws},${client[key]!},${formId},1,${terms!.version},
        ${tx.json(definition)},${occurrence},clock_timestamp(),
        clock_timestamp()+interval '3 days',${policyId},${workspace!.created_by})`;
      await tx`insert into public.form_answer_revisions(
        workspace_id,assignment_id,revision,answer_values
      ) values (${ws},${id},1,'{"q1":"submitted"}'::jsonb)`;
      await tx`insert into app_private.form_submissions(
        workspace_id,assignment_id,revision,submitted_at
      ) values (${ws},${id},1,${at(-hoursAgo).toISOString()})`;
      source[key] = id;
    }
  });
}

async function run(when = now, workspaceId = ws) {
  const [row] = await p.db`select app_private.tp_deadline_notices_run(
    ${when.toISOString()}::timestamptz, ${workspaceId}::uuid, 1000) as total`;
  return row!.total as number;
}

/** Exercise the public service_role entrypoint through the selected local stack. */
function scanAsServiceRole() {
  const output = execFileSync(
    'docker',
    [
      'exec',
      localSupabaseContainer('db'),
      'psql',
      '-U',
      'postgres',
      '-X',
      '-A',
      '-t',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `select set_config('request.jwt.claims','{"role":"service_role"}',false); select public.run_trainer_deadline_notices();`,
    ],
    { encoding: 'utf8' },
  );
  return Number(output.trim().split(/\r?\n/).at(-1));
}

/** `key:kind` for every deadline notice stored for this workspace and recipient. */
async function stored(userId: string) {
  const rows = await p.db`select client_id,notice_kind
    from app_private.staff_inbox_notices
    where workspace_id=${ws} and recipient_user_id=${userId}
      and notice_kind in ('plan_due_soon','plan_overdue','checkin_due_soon','checkin_overdue')`;
  const names = Object.entries(client);
  return rows
    .map(
      (row) =>
        `${names.find(([, v]) => v === row.client_id)![0]}:${row.notice_kind}`,
    )
    .sort();
}

async function read(actor: Staff) {
  const { data, error } = await actor.client.rpc('read_staff_notices', {
    p_limit: 100,
  });
  expect(error).toBeNull();
  const result = parseStaffNotices(data);
  if (result.status !== 'ok') throw new Error('notices rejected');
  return result.notices.filter((n) => n.dueAt);
}

const firstRun = [
  'checkinBoundaryInside:checkin_due_soon',
  'checkinLate:checkin_overdue',
  'checkinSoon:checkin_due_soon',
  'late:plan_overdue',
  'soon:plan_due_soon',
];

beforeAll(async () => {
  p = await portalFixture();
  ws = p.fixture.wsA.id;
  const mine = p.fixture.trainerA.userId;
  other = await trainer('tp-deadline-other', ws);
  leaver = await trainer('tp-deadline-leaver', ws);
  foreign = await trainer('tp-deadline-foreign', p.fixture.wsB.id);
  const [clock] = await p.db`select clock_timestamp() as now`;
  now = clock!.now as Date;

  await planClient('soon', 10, mine);
  await planClient('late', -2, mine);
  await planClient('far', 48, mine);
  await planClient('stale', -8 * 24, mine);
  await planClient('theirs', -2, other.userId);
  await planClient('leaving', -2, leaver.userId);

  await addClient('delivered', mine);
  for (const kind of ['workout', 'nutrition'] as const) {
    const plan = await p.createDraft(client.delivered!, kind, `tp ${kind}`);
    await p.publish(plan, 1, 0);
  }
  const [intake] = await p.db`select id from public.form_assignments
    where workspace_id=${ws} and client_id=${client.delivered!} and occurrence_key='initial'`;
  await sla(intake!.id as string, at(-2));

  await checkinClients([
    ['checkinFresh', 1],
    ['checkinSoon', 20],
    ['checkinLate', 30],
    ['checkinDone', 30],
    ['checkinBoundaryInside', 18 + 1 / 60],
    ['checkinBoundaryOutside', 18 - 1 / 60],
  ]);
  await p.db`insert into app_private.workforce_checkin_transitions(
      workspace_id,assignment_id,status,actor_user_id,occurred_at)
    values(${ws},${source.checkinDone!},'Followed Up',${mine},clock_timestamp())`;

  const revoked = await admin()
    .from('workspace_memberships')
    .update({
      revoked_at: new Date().toISOString(),
      revoked_by: p.fixture.po.userId,
    })
    .eq('workspace_id', ws)
    .eq('user_id', leaver.userId);
  expect(revoked.error).toBeNull();
}, 240_000);

afterAll(async () => p?.close());

describe('deadline notice producer', () => {
  it('notifies the responsible trainer for due and overdue work only, once', async () => {
    expect(await stored(p.fixture.trainerA.userId)).toEqual([]);
    expect(await stored(other.userId)).toEqual([]);
    expect(scanAsServiceRole()).toBe(6);
    expect(await stored(p.fixture.trainerA.userId)).toEqual(firstRun);
    expect(await stored(p.fixture.trainerA.userId)).not.toContain(
      'checkinBoundaryOutside:checkin_due_soon',
    );
    expect(await stored(other.userId)).toEqual(['theirs:plan_overdue']);
    expect(await stored(leaver.userId)).toEqual([]);
    expect(await stored(p.fixture.woA.userId)).toEqual([]);
    const created = await p.db`select notice_kind,recipient_user_id
      from app_private.staff_inbox_notices where workspace_id=${ws}
        and notice_kind in ('plan_due_soon','plan_overdue','checkin_due_soon','checkin_overdue')
      order by notice_kind,recipient_user_id`;
    expect(
      created
        .map((row) => `${row.notice_kind}:${row.recipient_user_id}`)
        .sort(),
    ).toEqual(
      [
        `checkin_due_soon:${p.fixture.trainerA.userId}`,
        `checkin_due_soon:${p.fixture.trainerA.userId}`,
        `checkin_overdue:${p.fixture.trainerA.userId}`,
        `plan_due_soon:${p.fixture.trainerA.userId}`,
        `plan_overdue:${p.fixture.trainerA.userId}`,
        `plan_overdue:${other.userId}`,
      ].sort(),
    );
    expect(scanAsServiceRole()).toBe(0);
  });

  it('reads with the deadline and lab target, without health data', async () => {
    const notices = await read(p.fixture.trainerA);
    expect(notices.map((n) => n.kind).sort()).toEqual([
      'checkin_due_soon',
      'checkin_due_soon',
      'checkin_overdue',
      'plan_due_soon',
      'plan_overdue',
    ]);
    const soon = notices.find((n) => n.kind === 'plan_due_soon')!;
    expect(soon).toMatchObject({
      clientId: client.soon,
      clientName: `${p.run} tp soon`,
      requestId: source.soon,
      planTab: 'workout',
    });
    expect(Date.parse(soon.dueAt!)).toBe(at(10).getTime());
    const late = notices.find((n) => n.kind === 'checkin_overdue')!;
    expect(Date.parse(late.dueAt!)).toBe(at(-30 + 24).getTime());
    expect(JSON.stringify(notices)).not.toContain('submitted');
    expect(await read(foreign)).toEqual([]);
    expect(await read(leaver)).toEqual([]);
  });

  it('adds the overdue stage after the deadline, without repeating', async () => {
    await run(at(12));
    expect(await stored(p.fixture.trainerA.userId)).toEqual(
      [
        ...firstRun,
        'checkinBoundaryInside:checkin_overdue',
        'checkinBoundaryOutside:checkin_overdue',
        'checkinSoon:checkin_overdue',
        'soon:plan_overdue',
      ].sort(),
    );
    expect(await run(at(12))).toBe(0);
  });

  it('follows reassignment without resetting the deadline', async () => {
    await assign(client.late!, other.userId);
    expect(await run()).toBe(1);
    expect(await stored(other.userId)).toEqual([
      'late:plan_overdue',
      'theirs:plan_overdue',
    ]);
    const [mine, theirs] = [await read(p.fixture.trainerA), await read(other)];
    expect(mine.map((n) => n.clientId)).not.toContain(client.late);
    expect(
      Date.parse(theirs.find((n) => n.clientId === client.late)!.dueAt!),
    ).toBe(at(-2).getTime());
  });

  it('exposes only the service-role wrapper', async () => {
    for (const actor of [p.fixture.trainerA, p.fixture.woA])
      expect(
        (await actor.client.rpc('run_trainer_deadline_notices')).error?.code,
      ).toBe('42501');
    const [grants] = await p.db`select
      has_function_privilege('service_role','public.run_trainer_deadline_notices()','execute') as wrapper,
      has_function_privilege('authenticated','public.run_trainer_deadline_notices()','execute') as client_wrapper,
      has_function_privilege('service_role','app_private.tp_deadline_notices_run(timestamptz,uuid,integer)','execute') as inner`;
    expect(grants).toEqual({
      wrapper: true,
      client_wrapper: false,
      inner: false,
    });
    await expect(
      p.db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims','{"role":"service_role"}',true)`;
        await tx`select public.run_trainer_deadline_notices()`;
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
