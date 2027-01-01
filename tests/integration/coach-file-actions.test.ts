import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as a from '../../app/(app)/coach-file-actions';
import { keep } from './coach-restore';
import { admin, anonClient, sql } from './harness';
import {
  COACH,
  FAR_GYM as OTHER_GYM,
  GYM,
  OWNER,
  ownerGym,
} from './owner-gym-fixture';
import { currentTermsPolicyVersion } from './terms-policy-fixture';

/** Every coach action against the database, as the signed-in coach (20270331010500). Commits: a throwaway database only, and puts it back. */
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => session.client,
}));

const db = sql();
/** A second gym the coach works in for this file only: it has its own clients. */
const COLLEAGUE = '2bc0d8c9-180e-44ca-bb2b-49bb8d5c0218';
let coach: SupabaseClient;
let mine: string, other: string, abroad: string, colleagueNote: string;
let checkin: string, taken: string;
let putBack: (() => Promise<void>) | undefined;
/**
 * What a gym built from nothing lacks: a weight question on the weekly check-in, so that a reading can be recorded, and an
 * intake form under the current terms, so that one can be chosen. A gym that has them is left as it is.
 */
const readingAndIntake = () =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.form_versions v set definition = v.definition || ${tx.json({ questions: [{ id: 'bodyWeight', type: 'number', label: { en: 'Weight', ar: 'الوزن' }, unit: { en: 'kg', ar: 'كجم' } }] })}
      from app_private.form_assignment_policies p
      where p.workspace_id = ${GYM} and p.trigger_kind = 'weekly_checkin' and v.workspace_id = p.workspace_id
        and v.form_id = p.form_id and v.version_number = p.version_number
        and not coalesce(v.definition->'questions', '[]'::jsonb) @> '[{"id":"bodyWeight"}]'`;
    const current = await currentTermsPolicyVersion(tx);
    const [there] = await tx`select 1 from public.form_versions v
      where v.workspace_id = ${GYM} and v.status = 'published' and app_private.f15_current_terms_policy(v.terms_policy_version)
        and not exists (select 1 from app_private.form_assignment_policies w
          where w.workspace_id = v.workspace_id and w.form_id = v.form_id and w.trigger_kind = 'weekly_checkin') limit 1`;
    if (there) return;
    const [form] =
      await tx`insert into public.forms (workspace_id, name) values (${GYM}, 'Intake for coach actions') returning id`;
    await tx`insert into public.form_versions (workspace_id, form_id, version_number, terms_policy_version, definition, status, published_at)
      values (${GYM}, ${form!.id}, 1, ${current}, ${tx.json({ title: { en: 'Intake', ar: 'استمارة' }, questions: [] })}, 'published', now())`;
  });
/** A note written by somebody else, placed as the database's owner: the app itself creates notes only for their author. */
const noteBy = (client: string, author: string, body: string) =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const [n] =
      await tx`insert into public.client_notes (workspace_id, client_id, author_user_id, body, idempotency_key)
      values (${GYM}, ${client}, ${author}, ${body}, gen_random_uuid()) returning id`;
    return n!.id as string;
  });

beforeAll(async () => {
  await ownerGym();
  putBack = await keep(db, GYM, [COACH, OWNER]);
  await readingAndIntake();
  await db`update auth.users set confirmation_token = coalesce(confirmation_token, ''), recovery_token = coalesce(recovery_token, ''),
    email_change = coalesce(email_change, ''), email_change_token_new = coalesce(email_change_token_new, '') where id = ${COACH}`;
  const password = `It-${randomUUID()}-aA1!`;
  const [u] = await db`select email from auth.users where id = ${COACH}`;
  const set = await admin().auth.admin.updateUserById(COACH, {
    password,
    email_confirm: true,
  });
  if (set.error) throw new Error(set.error.message);
  coach = anonClient();
  const signed = await coach.auth.signInWithPassword({
    email: u!.email as string,
    password,
  });
  if (signed.error) throw new Error(signed.error.message);
  session.client = coach;
  /* A colleague's client whose subscription runs. What an earlier run did to them is cleared, so that the same database serves again. */
  const [fresh] =
    await db`select c.id, s.id as sub from public.clients c join public.subscriptions s on s.client_id = c.id
    join public.subscription_activations x on x.subscription_id = s.id and x.activated_at > now() - interval '29 days'
    where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deletion_state = 'active'
      and not exists (select 1 from public.client_trainer_assignments m where m.client_id = c.id and m.trainer_user_id = ${COACH})
    order by c.id limit 1`;
  expect(fresh, 'no running client of a colleague').toBeDefined();
  mine = fresh!.id as string;
  /* The sign-in service cannot read a row with these left empty, as a fixture's are; a recovery link reads it. */
  await db`update auth.users set confirmation_token = coalesce(confirmation_token, ''), recovery_token = coalesce(recovery_token, ''),
    email_change = coalesce(email_change, ''), email_change_token_new = coalesce(email_change_token_new, '')
    where id = (select auth_user_id from public.clients where id = ${mine})`;
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from public.subscription_freeze_events where subscription_id = ${fresh!.sub}`;
    await tx`delete from public.subscription_freezes where subscription_id = ${fresh!.sub}`;
    await tx`delete from public.payment_events where obligation_id in (select id from public.subscription_installments where subscription_id = ${fresh!.sub} and renewal_id is not null)`;
    await tx`delete from public.subscription_installments where subscription_id = ${fresh!.sub} and renewal_id is not null`;
    await tx`delete from public.subscription_renewals where predecessor_subscription_id = ${fresh!.sub}`;
    await tx`delete from app_private.subscription_entitlement_projection where subscription_id = ${fresh!.sub}`;
  });
  const [next] =
    await db`select c.id from public.clients c join public.subscriptions s on s.client_id = c.id
    where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deletion_state = 'active' and c.id <> ${mine}
    order by c.id limit 1`;
  other = next!.id as string;
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`delete from app_private.progress_measurement_corrections where measurement_id in (select id from public.progress_measurements where client_id = ${mine} and recorded_on >= current_date - 1)`;
    await tx`delete from public.progress_measurements where client_id = ${mine} and recorded_on >= current_date - 1`;
  });
  await db`insert into public.workspace_memberships (workspace_id, user_id, granted_by)
    select ${OTHER_GYM}, ${COACH}, ${OWNER} where not exists (select 1 from public.workspace_memberships where workspace_id = ${OTHER_GYM} and user_id = ${COACH})`;
  const [far] =
    await db`select id from public.clients where workspace_id <> ${GYM} and workspace_id = ${OTHER_GYM} limit 1`;
  abroad = (far?.id as string) ?? mine;
  /* A check-in nobody has answered yet, so that a repeat on the same database has one. */
  [checkin, taken] = [randomUUID(), randomUUID()];
  for (const id of [checkin, taken]) {
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.form_assignments (id, workspace_id, client_id, form_id, version_number, terms_policy_version, version_snapshot, occurrence_key, client_deadline_at, policy_id, configured_by, created_at)
      select ${id}, workspace_id, ${mine}, form_id, version_number, terms_policy_version, version_snapshot, 'weekly_checkin:' || to_char(date '2001-01-01' + floor(random() * 6000)::int, 'YYYY-MM-DD'), now() + interval '1 day', policy_id, configured_by, now() - interval '1 day'
      from public.form_assignments where workspace_id = ${GYM} and occurrence_key like 'weekly_checkin:%' order by created_at, id limit 1`;
      await tx`insert into app_private.form_submissions (workspace_id, assignment_id, revision, submitted_at) values (${GYM}, ${id}, 1, now() - interval '1 hour')`;
      await tx`insert into public.form_answer_revisions (workspace_id, assignment_id, revision, answer_values) values (${GYM}, ${id}, 1, '{"bodyWeight":70}')`;
    });
  }
  /* A colleague answers the second one before this coach does. */
  await db.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: COLLEAGUE, role: 'authenticated' })}, true)`;
    await tx.unsafe('set local role authenticated');
    await tx`select public.confirm_trainer_checkin_followup(${GYM}, ${taken})`;
  });
  colleagueNote = await noteBy(other, OWNER, 'a colleague wrote this');
});
afterAll(async () => {
  await putBack?.();
  await db.end();
});

const t = () => ({ ws: GYM, id: mine });

describe('the coach’s actions on the database', () => {
  it('reads the file, its later parts and the list', async () => {
    const file = await a.readCoachClientAction(t());
    console.log(
      'file',
      file && {
        sub: file.sub,
        intake: file.intake.state,
        choices: file.intake.choices.length,
        asked: file.asked.map((x) => x.type),
        weeks: file.weeks.length,
        goal: file.goal,
      },
    );
    expect(file?.id).toBe(mine);
    expect(file?.coach).toBeNull();
    expect(JSON.stringify(file)).not.toContain('"payments"');
    expect(await a.coachReadingsAction(t(), '2100-01-01', null)).not.toBeNull();
    const term = file!.terms.at(-1)!.id;
    expect(await a.coachTermsAction(t(), term)).not.toBeNull();
    const sent = file!.weeks.filter((w) => w.sent).map((w) => w.id);
    expect(await a.coachAnswersAction(t(), sent)).not.toBeNull();
  });

  it('does each write once in the coach’s own gym', async () => {
    const file = (await a.readCoachClientAction(t()))!;
    const s = file.sub!;
    const day = new Date().toISOString().slice(0, 10);
    const said: Record<string, unknown> = {};
    const added = await a.coachAddNoteAction(t(), 'first', randomUUID(), true);
    said.add = added;
    said.edit = await a.coachEditNoteAction(t(), added.id!, 'second');
    said.pin = await a.coachPinNoteAction(t(), added.id!, false);
    said.search = (await a.coachSearchNotesAction(t(), 'second'))?.length;
    said.older = await a.coachOlderNotesAction(t(), {
      on: new Date().toISOString(),
      id: added.id!,
    });
    said.goal = await a.coachGoalAction(t(), 'muscle_gain');
    const type = file.asked[0]?.type ?? 'bodyWeight';
    said.reading = await a.coachAddReadingAction(t(), type, 71, day);
    const [r] =
      await db`select id, updated_at::text as stamp from public.progress_measurements where client_id = ${mine} and measurement_type = ${type} order by recorded_on desc limit 1`;
    said.correct = await a.coachCorrectReadingAction(
      t(),
      r!.id as string,
      72,
      r!.stamp as string,
    );
    said.reviewed = await a.coachReviewedAction(t(), checkin);
    said.twice = await a.coachReviewedAction(t(), checkin);
    said.taken = await a.coachReviewedAction(t(), taken);
    said.renew = await a.coachRenewAction(t(), {
      subscription: s.id,
      revision: s.renewRev,
      key: randomUUID(),
      offer: s.offers[0]!.id,
    });
    const freezeKey = randomUUID();
    said.freeze = await a.coachFreezeAction(t(), 'apply', {
      subscription: s.id,
      revision: (await a.readCoachClientAction(t()))!.sub!.freezeRev,
      key: freezeKey,
      days: 2,
    });
    const now = (await a.readCoachClientAction(t()))!;
    const f = now.terms.flatMap((x) => x.freezes).at(-1);
    if (f)
      said.stop = await a.coachFreezeAction(t(), 'stop', {
        subscription: s.id,
        revision: now.sub!.freezeRev,
        key: randomUUID(),
        freeze: f.id,
      });
    const form = file.intake.choices[0];
    if (form)
      said.intake = await a.coachIntakeAction(t(), form.id, form.version);
    const link = await a.coachRecoveryLinkAction(t());
    said.recovery = link.ok ? { ok: true } : link;
    console.log('own', JSON.stringify(said));
    for (const k of [
      'add',
      'edit',
      'pin',
      'goal',
      'reading',
      'correct',
      'reviewed',
      'freeze',
      'renew',
    ])
      expect([k, (said[k] as { ok: boolean }).ok]).toEqual([k, true]);
    /* A second link within minutes is refused by the rate limit, which is right too. */
    if (!link.ok) expect(link.why).toBe('limited');
    expect(said.stop).toEqual({ ok: true });
    /* The same press again is the same review, not a second one. */
    expect(said.twice).toEqual({
      ok: true,
      result: 'done',
      after: expect.any(Object),
    });
    expect(said.taken).toEqual({
      ok: false,
      why: 'changed',
      result: 'already_answered',
      after: expect.any(Object),
    });
    /* This client has sent their intake form already, so nothing may be chosen over it. */
    if (file.intake.state === 'sent' && said.intake)
      expect(said.intake).toEqual({ ok: false, why: 'changed' });
  });

  it('will not renew a frozen subscription', async () => {
    const s = (await a.readCoachClientAction(t()))!.sub!;
    const said = await a.coachRenewAction(t(), {
      subscription: s.id,
      revision: s.renewRev,
      key: randomUUID(),
      offer: s.offers[0]!.id,
    });
    expect(said.ok).toBe(false);
  });

  it('refuses the client of one gym under the id of another, for every read and write', async () => {
    expect(abroad).not.toBe(mine);
    const mineNow = (await a.readCoachClientAction(t()))!;
    const s = mineNow.sub!;
    const [r] =
      await db`select id, updated_at::text as stamp from public.progress_measurements where client_id = ${mine} order by recorded_on desc limit 1`;
    const [n] =
      await db`select id from public.client_notes where client_id = ${mine} and author_user_id = ${COACH} limit 1`;
    for (const far of [
      { ws: OTHER_GYM, id: mine },
      { ws: GYM, id: abroad },
    ]) {
      const freeze = {
        subscription: s.id,
        revision: s.freezeRev,
        key: randomUUID(),
      };
      const said = {
        add: await a.coachAddNoteAction(far, 'x', randomUUID(), false),
        edit: await a.coachEditNoteAction(far, n!.id as string, 'x'),
        pin: await a.coachPinNoteAction(far, n!.id as string, true),
        goal: await a.coachGoalAction(far, 'fat_loss'),
        reading: await a.coachAddReadingAction(
          far,
          'bodyWeight',
          70,
          '2026-12-01',
        ),
        correct: await a.coachCorrectReadingAction(
          far,
          r!.id as string,
          70,
          r!.stamp as string,
        ),
        reviewed: await a.coachReviewedAction(far, checkin),
        freeze: await a.coachFreezeAction(far, 'apply', { ...freeze, days: 2 }),
        stop: await a.coachFreezeAction(far, 'stop', {
          ...freeze,
          freeze: randomUUID(),
        }),
        remove: await a.coachFreezeAction(far, 'remove', {
          ...freeze,
          freeze: randomUUID(),
        }),
        renew: await a.coachRenewAction(far, {
          subscription: s.id,
          revision: s.renewRev,
          key: randomUUID(),
          offer: s.offers[0]!.id,
        }),
        intake: await a.coachIntakeAction(far, randomUUID(), 1),
        recovery: await a.coachRecoveryLinkAction(far),
      };
      expect(Object.entries(said).filter(([, v]) => v.ok)).toEqual([]);
      expect(await a.readCoachClientAction(far)).toBeNull();
      expect(
        (await a.coachSearchNotesAction(far, 'colleague'))?.length ?? 0,
      ).toBe(0);
    }
  });

  it('chooses an intake form, and takes back a freeze made today', async () => {
    const running =
      await db`select c.id from public.clients c join public.subscriptions s on s.client_id = c.id
      join public.subscription_activations x on x.subscription_id = s.id and x.activated_at > now() - interval '29 days'
      where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deletion_state = 'active' and c.id <> ${mine} order by c.id`;
    const said: Record<string, unknown> = {};
    for (const { id } of running) {
      const who = { ws: GYM, id: id as string };
      const file = await a.readCoachClientAction(who);
      if (!file) continue;
      if (!said.apply && file.sub?.known) {
        const applied = await a.coachFreezeAction(who, 'apply', {
          subscription: file.sub.id,
          revision: file.sub.freezeRev,
          key: randomUUID(),
          days: 2,
        });
        if (!applied.ok) continue;
        said.apply = applied;
        const after = (await a.readCoachClientAction(who))!;
        const made = after.terms.flatMap((x) => x.freezes).at(-1)!;
        said.remove = await a.coachFreezeAction(who, 'remove', {
          subscription: file.sub.id,
          revision: after.sub!.freezeRev,
          key: randomUUID(),
          freeze: made.id,
        });
      }
      if (said.remove) break;
    }
    /* The same choice made again is accepted, so an earlier run's choice serves; on a new database somebody has none yet. */
    const approved =
      await db`select c.id, s.form_id, s.version_number from public.clients c
      left join app_private.form_assignment_selections s on s.workspace_id = c.workspace_id and s.client_id = c.id
      where c.workspace_id = ${GYM} and c.approval_state = 'approved' and c.deletion_state = 'active'
      order by (s.form_id is null), c.id`;
    for (const row of approved) {
      const who = { ws: GYM, id: row.id as string };
      const file = await a.readCoachClientAction(who);
      const form = row.form_id
        ? { id: row.form_id as string, version: row.version_number as number }
        : file?.intake.choices[0];
      if (!form || file?.intake.state === 'sent') continue;
      const got = await a.coachIntakeAction(who, form.id, form.version);
      said.intake = got;
      if (got.ok) break;
    }
    console.log('later', JSON.stringify(said));
    expect(said).toEqual({
      intake: { ok: true },
      apply: { ok: true },
      remove: { ok: true },
    });
  });

  it('refuses a colleague’s note, and an item of another client', async () => {
    const owners = await noteBy(mine, OWNER, 'owner on mine');
    expect((await a.coachEditNoteAction(t(), owners, 'changed')).ok).toBe(
      false,
    );
    const own = await noteBy(other, COACH, 'mine on other');
    await a.coachAddReadingAction(
      { ws: GYM, id: other },
      'bodyWeight',
      66,
      '2026-11-01',
    );
    const [r] =
      await db`select id, updated_at::text as stamp from public.progress_measurements where client_id = ${other} order by recorded_on desc limit 1`;
    const [c] =
      await db`select f.id from public.form_assignments f where f.client_id <> ${mine} and f.workspace_id = ${GYM} and f.occurrence_key like 'weekly_checkin:%' limit 1`;
    const said = {
      colleague: (await a.coachEditNoteAction(t(), colleagueNote, 'changed'))
        .ok,
      edit: (await a.coachEditNoteAction(t(), own, 'changed')).ok,
      pin: (await a.coachPinNoteAction(t(), own, true)).ok,
      correct: (
        await a.coachCorrectReadingAction(
          t(),
          r!.id as string,
          99,
          r!.stamp as string,
        )
      ).ok,
      reviewed: (await a.coachReviewedAction(t(), c!.id as string)).ok,
    };
    expect(said).toEqual({
      colleague: false,
      edit: false,
      pin: false,
      correct: false,
      reviewed: false,
    });
  });
});
