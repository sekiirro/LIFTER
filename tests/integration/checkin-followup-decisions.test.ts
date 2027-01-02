import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { JSONValue } from 'postgres';
import { anonClient, sql } from './harness';
import { clientContext, graph } from './registration-approval-fixture';
import { currentTermsPolicyVersion } from './terms-policy-fixture';

/**
 * The platform owner's yes or no to a recorded follow-up (decided 2026-12-25): recording stops the 24 hours, a month
 * closes and salaries are paid meanwhile, and a rejection afterwards costs 0.5 in the first month that is still open.
 */
const db = sql();
let now: string, last: string;
let rules: Record<string, unknown>;
beforeAll(async () => {
  const [months] = await db`select t::date::text as now,
      (t - interval '1 month')::date::text as last
    from (select app_private.p7_month_for_trigger(now())::timestamp as t) x`;
  ({ now, last } = months as unknown as { now: string; last: string });
  rules = (
    await db`select
      (select starts_at from app_private.checkin_confirmation_rule) as confirmation,
      (select starts_at from app_private.p7_checkin_evaluator) as evaluator`
  )[0]!;
  // As if both rules had been there for a while.
  await db`update app_private.checkin_confirmation_rule set starts_at = now() - interval '200 days'`;
  await db`update app_private.p7_checkin_evaluator set starts_at = now() - interval '4 hours'`;
});
afterAll(async () => {
  await db`update app_private.checkin_confirmation_rule set starts_at = ${rules.confirmation as Date}`;
  await db`update app_private.p7_checkin_evaluator set starts_at = ${rules.evaluator as Date}`;
  await db.end();
});

const HOUR = 3_600_000;
/** An answered weekly check-in of a client whose coach is trainer A. `recorded` = hours after the answer, as the coach's own follow-up. */
async function checkin({
  submitted = new Date(Date.now() - 26 * HOUR),
  recorded = 2 as number | null,
  coach = true,
} = {}) {
  const f = await clientContext();
  const made = await db.begin(async (tx) => {
    const ids = await graph(tx, f);
    const [clock] =
      await tx`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today`;
    const today = clock!.today as string;
    await tx`insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id, activation_source)
      values(${f.wsA.id}, ${ids.subscription}, ((${today}::date - 7)::timestamp + interval '9 hours') at time zone 'Africa/Cairo', ${randomUUID()}, 'po_override')`;
    const formId = randomUUID();
    const question = (id: string) => ({
      id,
      sectionId: 'checkin',
      type: 'number',
      required: false,
      validation: { min: 0, max: 10, step: 1 },
    });
    const definition = {
      questions: ['workoutAdherence', 'dietAdherence'].map(question),
    };
    await tx`insert into public.forms(id, workspace_id, name) values(${formId}, ${f.wsA.id}, 'Synthetic decisions')`;
    await tx`insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
      values(${f.wsA.id}, ${formId}, 1, ${await currentTermsPolicyVersion(tx)}, ${tx.json(definition as JSONValue)}, 'published')`;
    await tx.savepoint(async (sp) => {
      await sp`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.woA.userId, role: 'authenticated' })}, true)`;
      await sp`set local role authenticated`;
      await sp`select public.configure_weekly_checkin_form(${f.wsA.id}, ${formId}, 1)`;
      await sp`reset role`;
    });
    await tx`select app_private.f23_weekly_checkin_run(${today}::date)`;
    const [sent] =
      await tx`select id from public.form_assignments where form_id = ${formId} and client_id = ${ids.client}`;
    const id = sent!.id as string;
    if (coach)
      await tx`insert into public.client_trainer_assignments(workspace_id, client_id, trainer_user_id, assigned_by, assigned_at, workspace_membership_id)
        select ${f.wsA.id}, ${ids.client}, ${f.trainerA.userId}, ${f.po.userId}, ${new Date(submitted.getTime() - 24 * HOUR)}, m.id
        from public.workspace_memberships m where m.workspace_id = ${f.wsA.id} and m.user_id = ${f.trainerA.userId}`;
    await tx`insert into public.form_answer_revisions(workspace_id, assignment_id, revision, answer_values)
      values(${f.wsA.id}, ${id}, 1, ${tx.json({ workoutAdherence: 8, dietAdherence: 5 })})`;
    await tx`insert into app_private.form_submissions(workspace_id, assignment_id, revision, submitted_at)
      values(${f.wsA.id}, ${id}, 1, ${submitted})`;
    if (recorded !== null)
      await tx`insert into app_private.workforce_checkin_transitions(workspace_id, assignment_id, status, actor_user_id, occurred_at)
        values(${f.wsA.id}, ${id}, 'Followed Up', ${f.trainerA.userId}, ${new Date(submitted.getTime() + recorded * HOUR)})`;
    return { id, client: ids.client };
  });
  return { f, ws: f.wsA.id as string, ...made };
}
type Checkin = Awaited<ReturnType<typeof checkin>>;
type Actor = Checkin['f']['po'];
type Json = Record<string, unknown>;

const call = async <T = Json>(who: Actor, name: string, args: Json) => {
  const { data, error } = await who.client.rpc(name, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
};
const reject = (
  c: Checkin,
  who = c.f.po,
  reason = 'The client was not contacted',
) =>
  call(who, 'reject_checkin_followup', {
    p_workspace_id: c.ws,
    p_assignment_id: c.id,
    p_reason: reason,
  });
const confirm = (c: Checkin) =>
  call(c.f.po, 'confirm_checkin_followups', {
    p_workspace_id: c.ws,
    p_assignment_ids: [c.id],
  });
const close = (c: Checkin, month = last) =>
  call(c.f.po, 'p7_finalize_month', { p_workspace_id: c.ws, p_month: month });
const stateOf = async (c: Checkin) =>
  (
    await db`select app_private.checkin_followup_state(${c.ws}, ${c.id}) as s`
  )[0]!.s as Json;
const entries = (c: Checkin) =>
  db`select staff_user_id, points::text as points, effective_month::text as counts_in, original_month::text as belongs_to, reason_code
    from public.p7_adjustment_entries where workspace_id = ${c.ws} and source_key = ${c.id}`;
const evaluate = async () => {
  const own = sql();
  try {
    await own`call app_private.p7_checkin_delay_run()`;
  } finally {
    await own.end();
  }
};
/** Noon in Cairo on the 10th of last month, so the 24 hours end in that month as well. */
const lastMonth = () => new Date(`${last.slice(0, 8)}10T10:00:00Z`);
const monthOf = async (c: Checkin) =>
  (
    await db`select app_private.p7_month_for_trigger(submitted_at + interval '24 hours')::text as m from app_private.form_submissions where assignment_id = ${c.id}`
  )[0]!.m as string;
const memberSince = (c: Checkin, who: string, days: number) =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.workspace_memberships set granted_at = now() - (${days} * interval '1 day') where workspace_id = ${c.ws} and user_id = ${who}`;
  });
/* A coach's points are in the same month's salary (the owner, 31 Dec 2026): last month's are paid with last month's. */
const salaryOf = async (c: Checkin, who: string, month = last) =>
  (
    await call<{ rows: Json[] }>(c.f.po, 'po_payroll_month', {
      p_month: month,
      p_employee_ids: [who],
    })
  ).rows[0]!;
const prepareSalary = async (c: Checkin, who: string) => {
  await call(c.f.po, 'p7_set_basic_salary', {
    p_employee_id: who,
    p_effective_month: last,
    p_market: 'Egypt',
    p_amount_minor: '1400000',
    p_currency: 'EGP',
    p_expected_revision: 0,
    p_idempotency_key: randomUUID(),
  });
  await call(c.f.po, 'p7_set_point_value', {
    p_employee_id: who,
    p_effective_month: last,
    p_amount_minor: 10000,
    p_currency: 'EGP',
    p_expected_revision: 0,
    p_idempotency_key: randomUUID(),
  });
};
type Snapshot = {
  id: string;
  version: number;
  amount_minor: string;
  currency: string;
};
const review = (c: Checkin, who: string) =>
  call<Snapshot>(c.f.po, 'p7_create_payroll_snapshot', {
    p_employee_id: who,
    p_effective_month: last,
    p_idempotency_key: randomUUID(),
  });
const pay = (c: Checkin, who: string, s: Snapshot) =>
  call(c.f.po, 'p7_approve_external_payroll', {
    p_employee_id: who,
    p_effective_month: last,
    p_snapshot_id: s.id,
    p_snapshot_version: s.version,
    p_amount_minor: s.amount_minor,
    p_currency: s.currency,
    p_idempotency_key: randomUUID(),
  });
/** Everything a closed month and a paid salary consist of, as stored. */
const frozen = async (c: Checkin, who: string) => ({
  months:
    await db`select * from public.p7_month_snapshots where workspace_id = ${c.ws} order by effective_month`,
  salaries:
    await db`select * from public.p7_payroll_snapshots where employee_id = ${who} order by id`,
  paid: await db`select * from public.p7_payroll_approvals where employee_id = ${who} order by id`,
});

describe('while a follow-up waits for the platform owner', () => {
  it('nothing is charged, however long it waits', async () => {
    const c = await checkin();
    await evaluate();
    await evaluate();
    expect(await entries(c)).toHaveLength(0);
    expect(await stateOf(c)).toMatchObject({ state: 'reported' });
    // Without the coach's record the same check-in is charged.
    const silent = await checkin({ recorded: null });
    await evaluate();
    expect(await entries(silent)).toMatchObject([
      { points: '-0.50', reason_code: 'checkin_delay' },
    ]);
  });

  it('the coach records it, and only a rejection starts the count again', async () => {
    const c = await checkin({
      submitted: new Date(Date.now() - 3 * HOUR),
      recorded: null,
    });
    await call(c.f.trainerA, 'confirm_trainer_checkin_followup', {
      p_workspace_id: c.ws,
      p_assignment_id: c.id,
    });
    expect(await stateOf(c)).toMatchObject({ state: 'reported' });
    // The rest of the 24 hours belongs to the coach: a rejection has to wait for their end.
    const early = await reject(c);
    expect(early).toMatchObject({ status: 'too_early' });
    expect(
      Math.abs(Date.parse(early.from as string) - Date.now() - 21 * HOUR),
    ).toBeLessThan(120_000);
    expect(await stateOf(c)).toMatchObject({ state: 'reported', reason: null });
    expect(await entries(c)).toHaveLength(0);
  });

  it('a month closes, a salary is paid, and a rejection afterwards changes neither', async () => {
    const c = await checkin({ submitted: lastMonth() });
    const who = c.f.trainerA.userId;
    await memberSince(c, who, 100);
    await prepareSalary(c, who);
    await call(c.f.po, 'p7_post_point_adjustment', {
      p_workspace_id: c.ws,
      p_staff_user_id: who,
      p_operation: 'add',
      p_points: '3.00',
      p_effective_month: last,
      p_original_entry_kind: null,
      p_original_entry_id: null,
      p_reason: 'Synthetic',
      p_idempotency_key: randomUUID(),
    });

    const closed = await close(c);
    expect(closed).toMatchObject({ status: 'finalized', waiting: 1 });
    expect(closed).not.toHaveProperty('unsettled');
    const reviewed = await review(c, who);
    expect(reviewed.amount_minor).toBe('1430000');
    await pay(c, who, reviewed);
    const before = await frozen(c, who);
    const shown = await salaryOf(c, who);

    // The value changes for what comes after. A late deduction keeps the value of its own month.
    await call(c.f.po, 'p7_set_point_value', {
      p_employee_id: who,
      p_effective_month: now,
      p_amount_minor: 50000,
      p_currency: 'EGP',
      p_expected_revision: 0,
      p_idempotency_key: randomUUID(),
    });
    expect(await reject(c)).toEqual({
      status: 'ok',
      deduction: 'deducted',
      counts_in: now,
      belongs_to: last,
    });
    expect(await entries(c)).toMatchObject([
      { staff_user_id: who, points: '-0.50', counts_in: now, belongs_to: last },
    ]);
    expect(await frozen(c, who)).toEqual(before);
    expect(await salaryOf(c, who)).toEqual(shown);
    const points = await call<{ rows: Json[] }>(c.f.po, 'po_points_pay', {
      p_points_month: now,
      p_employee_ids: [who],
      p_trial_minor: null,
    });
    expect(points.rows[0]).toMatchObject({
      net: '-0.50',
      older: [{ month: last, amount_minor: '-5000' }],
    });
    // Closing the same month again finds it closed and says nothing new.
    expect(await close(c)).toEqual({
      status: 'finalized',
      snapshot_id: closed.snapshot_id,
      effective_month: last,
    });
  });

  it('a reviewed salary that is not paid yet can still be paid after a rejection', async () => {
    const c = await checkin({ submitted: lastMonth() });
    const who = c.f.trainerA.userId;
    await memberSince(c, who, 100);
    await prepareSalary(c, who);
    await close(c);
    const reviewed = await review(c, who);
    expect(await reject(c)).toMatchObject({
      deduction: 'deducted',
      counts_in: now,
    });
    expect((await salaryOf(c, who)).snapshot).toMatchObject({ stale: false });
    await pay(c, who, reviewed);
  });

  it('a month nobody closed but somebody was paid for is left alone too', async () => {
    const c = await checkin({ submitted: lastMonth() });
    const who = c.f.trainerA.userId;
    await prepareSalary(c, who);
    await pay(c, who, await review(c, who));
    const before = await frozen(c, who);
    expect(before.months).toHaveLength(0);
    expect(before.paid).toHaveLength(1);
    expect(await reject(c)).toEqual({
      status: 'ok',
      deduction: 'deducted',
      counts_in: now,
      belongs_to: last,
    });
    expect(await frozen(c, who)).toEqual(before);
  });

  it('closing counts only what belongs to that month and has no answer', async () => {
    const c = await checkin({ submitted: lastMonth() });
    await confirm(c);
    expect(await close(c)).not.toHaveProperty('waiting');
    // Answered and recorded in this month: not last month's business.
    const other = await checkin({
      submitted: new Date(`${now.slice(0, 8)}01T10:00:00Z`),
    });
    expect(await close(other)).not.toHaveProperty('waiting');
    // Recorded late: it has already cost its half point, so no answer can change anything.
    const late = await checkin({ submitted: lastMonth(), recorded: 30 });
    expect(await stateOf(late)).toMatchObject({ state: 'reported' });
    expect(await close(late)).not.toHaveProperty('waiting');
  });

  it('closing and rejecting at the same moment never lose or double the deduction', async () => {
    for (let i = 0; i < 3; i++) {
      const c = await checkin({ submitted: lastMonth() });
      const [closed, rejected] = await Promise.all([close(c), reject(c)]);
      expect(closed).toMatchObject({ status: 'finalized' });
      expect(rejected).toMatchObject({
        status: 'ok',
        deduction: 'deducted',
        belongs_to: last,
      });
      const [entry, ...more] = await entries(c);
      expect(more).toHaveLength(0);
      expect([last, now]).toContain(entry!.counts_in);
      // In the closed month exactly when that month's frozen total has it.
      const [month] =
        await db`select totals from public.p7_month_snapshots where workspace_id = ${c.ws} and effective_month = ${last}`;
      expect(month!.totals).toEqual(
        entry!.counts_in === last ? { [c.f.trainerA.userId]: '-0.50' } : {},
      );
    }
  });
});

describe('a rejection', () => {
  it('counts in the month of the check-in while that is open, once, and shows in the history', async () => {
    const c = await checkin();
    const month = await monthOf(c);
    expect(await reject(c)).toEqual({
      status: 'ok',
      deduction: 'deducted',
      counts_in: month,
      belongs_to: month,
    });
    for (let i = 0; i < 2; i++) await evaluate();
    expect(await reject(c)).toEqual({ status: 'already_rejected' });
    expect(await entries(c)).toHaveLength(1);
    expect(await stateOf(c)).toMatchObject({
      state: 'rejected',
      confirmedAt: null,
      reason: 'The client was not contacted',
    });
    const [trail] =
      await db`select array_agg(status order by occurred_at) as s from app_private.workforce_checkin_transitions where assignment_id = ${c.id}`;
    expect(trail!.s).toEqual(expect.arrayContaining(['Followed Up', 'Late']));
    const [audit] =
      await db`select actor_user_id, workspace_id, details from public.audit_events where action = 'workforce.checkin_followup_rejected' and target_id = ${c.id}`;
    expect(audit).toEqual({
      actor_user_id: c.f.po.userId,
      workspace_id: c.ws,
      details: { reference: c.id },
    });
  });

  it('does not charge a second time when it was already recorded late', async () => {
    const c = await checkin({ recorded: null });
    await call(c.f.trainerA, 'confirm_trainer_checkin_followup', {
      p_workspace_id: c.ws,
      p_assignment_id: c.id,
    });
    expect(await entries(c)).toHaveLength(1);
    expect(await reject(c)).toMatchObject({
      status: 'ok',
      deduction: 'already_deducted',
    });
    await evaluate();
    expect(await entries(c)).toHaveLength(1);
  });

  // U3 (owner decision): a refused review costs the coach who did it (actual reviewer),
  // even when the client had no assigned coach at submission time.
  it('charges the actual reviewer under U3 even when no coach was assigned', async () => {
    const submitted = new Date(Date.now() - 26 * HOUR);
    const reportedAt = new Date(submitted.getTime() + 2 * HOUR);
    const [repMonth] =
      await db`select app_private.p7_month_for_trigger(${reportedAt})::date::text as m`;
    const c = await checkin({ coach: false, submitted });
    expect(await reject(c)).toEqual({
      status: 'ok',
      deduction: 'deducted',
      counts_in: repMonth!.m,
      belongs_to: repMonth!.m,
    });
    await evaluate();
    const reviewerEntries = await db`
      select staff_user_id, points from public.p7_adjustment_entries
      where workspace_id = ${c.ws} and staff_user_id = ${c.f.trainerA.userId} and reason_code = 'checkin_delay'
    `;
    expect(reviewerEntries).toHaveLength(1);
    expect(reviewerEntries[0]?.points).toBe('-0.50');
  });

  it('and a confirmation exclude each other, for good', async () => {
    const yes = await checkin();
    expect(await confirm(yes)).toEqual({
      status: 'ok',
      confirmed: 1,
      rejected: 0,
    });
    expect(await reject(yes)).toEqual({ status: 'already_confirmed' });
    const no = await checkin();
    await reject(no);
    expect(await confirm(no)).toEqual({
      status: 'ok',
      confirmed: 0,
      rejected: 1,
    });
    expect(await stateOf(no)).toMatchObject({ state: 'rejected' });
    await evaluate();
    expect(await entries(yes)).toHaveLength(0);
    expect(await entries(no)).toHaveLength(1);

    const both = await checkin();
    const [r] = await Promise.all([reject(both), confirm(both)]);
    const rejected = r!.status === 'ok';
    expect(await stateOf(both)).toMatchObject({
      state: rejected ? 'rejected' : 'confirmed',
    });
    expect(await entries(both)).toHaveLength(rejected ? 1 : 0);
  });

  it('goes in with its deduction or not at all', async () => {
    const c = await checkin();
    await db.unsafe(`create function public.zz_test_refuse() returns trigger language plpgsql as $$ begin
      if new.source_key = '${c.id}' then raise exception 'synthetic_failure'; end if; return new; end $$;
      create trigger zz_test_refuse before insert on public.p7_adjustment_entries for each row execute function public.zz_test_refuse();`);
    try {
      await expect(reject(c)).rejects.toThrow('synthetic_failure');
      expect(await stateOf(c)).toMatchObject({
        state: 'reported',
        reason: null,
      });
    } finally {
      await db.unsafe(
        'drop trigger zz_test_refuse on public.p7_adjustment_entries; drop function public.zz_test_refuse();',
      );
    }
    expect(await reject(c)).toMatchObject({ deduction: 'deducted' });
  });

  it('never reaches a follow-up from before the rule, or one nobody recorded', async () => {
    const c = await checkin();
    await db`update app_private.checkin_confirmation_rule set starts_at = now() + interval '1 hour'`;
    try {
      expect(await reject(c)).toEqual({ status: 'already_confirmed' });
      await evaluate();
      expect(await entries(c)).toHaveLength(0);
    } finally {
      await db`update app_private.checkin_confirmation_rule set starts_at = now() - interval '200 days'`;
    }
    const silent = await checkin({
      submitted: new Date(Date.now() - 3 * HOUR),
      recorded: null,
    });
    expect(await reject(silent)).toEqual({ status: 'not_recorded' });
  });

  it('needs a written reason and the platform owner', async () => {
    const c = await checkin();
    for (const reason of ['', ' \n\t ', 'x'.repeat(501)])
      expect(await reject(c, c.f.po, reason)).toEqual({
        status: 'invalid_input',
      });
    for (const who of [c.f.trainerA, c.f.trainerB, c.f.woA, c.f.salesA])
      await expect(reject(c, who)).rejects.toMatchObject({ code: '42501' });
    // The check-in of one workspace, asked for in another.
    expect(
      await call(c.f.po, 'reject_checkin_followup', {
        p_workspace_id: c.f.wsB.id,
        p_assignment_id: c.id,
        p_reason: 'x',
      }),
    ).toEqual({ status: 'not_recorded' });
    expect(await stateOf(c)).toMatchObject({ state: 'reported' });
    expect(await entries(c)).toHaveLength(0);
  });

  it('is told to those it concerns, with the reason', async () => {
    const c = await checkin();
    const ask = (who: Actor) =>
      call<Json[]>(who, 'rejected_checkin_followups', {
        p_workspace_id: c.ws,
        p_assignment_ids: [c.id, randomUUID()],
      });
    expect(await ask(c.f.trainerA)).toEqual([]);
    await reject(c, c.f.po, '  Nobody called them ');
    for (const who of [c.f.trainerA, c.f.woA, c.f.po])
      expect(await ask(who)).toMatchObject([
        { assignment_id: c.id, reason: 'Nobody called them' },
      ]);
    for (const who of [c.f.trainerB, c.f.salesA])
      await expect(ask(who)).rejects.toMatchObject({ code: '42501' });
    // A colleague in the same workspace who neither recorded it nor coaches the client.
    await db`insert into public.workspace_memberships(workspace_id, user_id, granted_by) values(${c.ws}, ${c.f.trainerB.userId}, ${c.f.po.userId})`;
    expect(await ask(c.f.trainerB)).toEqual([]);
  });

  it('is undone through a dispute, which gives the points back', async () => {
    const c = await checkin();
    await reject(c);
    const opened = await call(c.f.po, 'open_workforce_checkin_dispute', {
      p_workspace_id: c.ws,
      p_assignment_id: c.id,
      p_reason_code: 'recorded_time_incorrect',
      p_idempotency_key: randomUUID(),
    });
    expect(opened).toMatchObject({ status: 'ok' });
    expect(
      await call(c.f.po, 'resolve_workforce_checkin_dispute', {
        p_workspace_id: c.ws,
        p_dispute_id: opened.dispute_id,
        p_outcome: 'valid',
        p_additional_amount: null,
        p_idempotency_key: randomUUID(),
      }),
    ).toMatchObject({ status: 'ok' });
    const [sum] =
      await db`select sum(points)::text as n from public.p7_adjustment_entries where workspace_id = ${c.ws} and staff_user_id = ${c.f.trainerA.userId}`;
    expect(sum!.n).toBe('0.00');
  });
});

/** `po_performance_read`: what Team, Performance shows. It decides nothing, so it has to say exactly what the rules above wrote down. */
describe('what Performance reads', () => {
  type Row = Json & { id: string; coach?: string };
  type Read = {
    status: string;
    checkins: Row[];
    trend: Json[];
    points: Json[];
    closed: Record<string, Json>;
    workspaces: Record<string, { open: number }>;
    results: Json[];
  };
  const read = (c: Checkin, who = c.f.po, month = now, ws = c.ws) =>
    call<Read>(who, 'po_performance_read', {
      p_workspace_id: ws,
      p_month: month,
    });
  const one = async (c: Checkin, month: string) =>
    (await read(c, c.f.po, month)).checkins.find((x) => x.id === c.id);

  it('belongs to the platform owner alone', async () => {
    const c = await checkin();
    for (const who of [c.f.woA, c.f.trainerA, c.f.trainerB, c.f.salesA])
      await expect(read(c, who)).rejects.toMatchObject({ code: '42501' });
    const { error } = await anonClient().rpc('po_performance_read', {
      p_workspace_id: c.ws,
      p_month: now,
    });
    expect(error?.code).toBe('42501');
    expect(await read(c, c.f.po, now, randomUUID())).toEqual({
      status: 'not_found',
    });
  });

  it('keeps every workspace to itself, and counts the others only', async () => {
    const c = await checkin({ recorded: null });
    const month = await monthOf(c);
    const mine = await read(c, c.f.po, month);
    expect(mine.checkins.map((x) => x.id)).toEqual([c.id]);
    const other = await read(c, c.f.po, month, c.f.wsB.id as string);
    expect(other.checkins).toEqual([]);
    expect(other.points).toEqual([]);
    expect(other.workspaces[c.ws]!.open).toBe(1);
    expect(JSON.stringify(other)).not.toContain(c.id);
    expect(JSON.stringify(other)).not.toContain(c.client);
  });

  it('says of each check-in what the rules decided, and what it cost', async () => {
    const c = await checkin(),
      month = await monthOf(c),
      mark = async () =>
        (await read(c, c.f.po, month)).trend.find(
          (x) =>
            x.coach === c.f.trainerA.userId &&
            `${x.month as string}-01` === month,
        );
    expect(await one(c, month)).toMatchObject({
      coach: c.f.trainerA.userId,
      by: c.f.trainerA.userId,
      answer: 'waiting',
    });
    expect(await mark()).toMatchObject({
      in: 1,
      late: 0,
      open: 0,
      replies: 1,
      middle: 120,
    });
    await reject(c);
    const after = (await one(c, month))!,
      [entry] = await entries(c);
    expect(after).toMatchObject({
      answer: 'rejected',
      reason: 'The client was not contacted',
      cost: (entry!.counts_in as string).slice(0, 7),
    });
    // What was not accepted is late, and is no reply either.
    expect(await mark()).toMatchObject({
      in: 0,
      late: 1,
      back: 0,
      replies: 0,
      middle: null,
    });
    const { points } = await read(c, c.f.po, entry!.counts_in as string);
    expect(points).toContainEqual({
      person: c.f.trainerA.userId,
      month: (entry!.counts_in as string).slice(0, 7),
      c: -50,
    });
  });

  it('shows what still waits from a month before, whichever month is open', async () => {
    const c = await checkin({ submitted: lastMonth() });
    // A workspace is never younger than its check-ins.
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.workspaces set created_at = now() - interval '70 days' where id = ${c.ws}`;
    });
    expect(await monthOf(c)).toBe(last);
    expect(await one(c, now)).toMatchObject({ answer: 'waiting' });
    await confirm(c);
    expect(await one(c, now)).toBeUndefined();
    expect(await one(c, last)).toMatchObject({ answer: 'confirmed' });
  });

  it('writes nothing, and closing a month pays nobody', async () => {
    const c = await checkin({ submitted: lastMonth() }),
      before = await frozen(c, c.f.trainerA.userId);
    await read(c, c.f.po, last);
    expect(await frozen(c, c.f.trainerA.userId)).toEqual(before);
    await close(c);
    const { closed } = await read(c, c.f.po, last);
    expect(closed[last.slice(0, 7)]).toMatchObject({ by: c.f.po.userId });
    expect((await frozen(c, c.f.trainerA.userId)).paid).toEqual([]);
  });

  it('tells a result of zero from one that was never written', async () => {
    const c = await checkin();
    expect((await read(c)).results).toEqual([]);
    await call(c.f.po, 'record_monthly_quality', {
      p_workspace_id: c.ws,
      p_trainer_id: c.f.trainerA.userId,
      p_month: now.slice(0, 7),
      p_category: 'feedback',
      p_positive_count: 0,
      p_negative_count: 0,
      p_positive_weight: '1.00',
      p_negative_weight: '-1.00',
      p_idempotency_key: randomUUID(),
      p_expected_revision: 0,
    });
    expect((await read(c)).results).toMatchObject([
      { coach: c.f.trainerA.userId, of: 'feedback', n: 1, good: 0, bad: 0 },
    ]);
  });

  it('answers a month it cannot know with a word, not a guess', async () => {
    const c = await checkin();
    for (const month of ['2999-01-01', '2019-12-01', `${now.slice(0, 8)}02`])
      expect(await read(c, c.f.po, month)).toEqual({
        status: 'invalid_period',
      });
  });
});
