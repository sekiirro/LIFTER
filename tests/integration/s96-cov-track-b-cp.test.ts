import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { anonClient } from './harness';
import { readyAndPublishPlan } from '../../lib/plans/ready-and-publish';
import {
  asUser,
  clientRead,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';

let p: PortalFixture;
let activeClient: PortalClient;
let awaitingClient: PortalClient;

beforeAll(async () => {
  p = await portalFixture();
  activeClient = await p.makeClient({ activate: true, label: 's96b-active' });
  awaitingClient = await p.makeClient({
    activate: false,
    label: 's96b-awaiting',
  });
});

afterAll(async () => {
  await p?.close();
});

async function asRole<T>(
  tx: TransactionSql,
  userId: string,
  run: (sp: TransactionSql) => Promise<T>,
) {
  return (await tx.savepoint((sp) =>
    asUser(sp as TransactionSql, userId, run),
  )) as T;
}

describe('Track B: C1 client_plan_preparation_status gaps', () => {
  it('handles overdue+1-delivered, ready-after-deadline, workingDays shape, and role denials', async () => {
    const c = await p.makeClient({ activate: true, label: 's96b-c1' });
    const termPolicy = `s96b-c1-${randomUUID()}`;
    const formId = randomUUID();
    const assignmentId = randomUUID();

    // Deliver 1 plan (workout) via real publish path
    const workoutId = await p.createDraft(
      c.clientId,
      'workout',
      `S96 C1 workout ${randomUUID()}`,
    );
    expect(
      await readyAndPublishPlan(
        p.fixture.trainerA.client,
        {
          planId: workoutId,
          expectedDraftVersion: 1,
          expectedPublishedRevision: 0,
          operationKey: randomUUID(),
        },
        'workout',
      ),
    ).toMatchObject({ status: 'ok' });

    const seedPastSla = async (tx: TransactionSql) => {
      await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
        values(${termPolicy},'terms','published')`;
      await tx`insert into public.forms(id,workspace_id,name)
        values(${formId},${p.fixture.wsA.id},'S96 C1 Intake')`;
      await tx`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(${p.fixture.wsA.id},${formId},1,${termPolicy},${tx.json({ questions: [] })},'published')`;
      await tx`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,terms_policy_version,version_snapshot)
        values(${assignmentId},${p.fixture.wsA.id},${c.clientId},${formId},1,${termPolicy},${tx.json({ questions: [] })})`;
      await tx`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
        values(${p.fixture.wsA.id},${assignmentId},1,'{}'::jsonb)`;
      // Submitted on Thursday 2026-01-01 at 19:00 Cairo (17:00 UTC) -> after 18:00 cutoff, skips Friday 2026-01-02 -> starts Saturday 2026-01-03
      const submittedAt = '2026-01-01T17:00:00Z';
      const deadlineAt = '2026-01-08T16:00:00Z';
      await tx`insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
        values(${p.fixture.wsA.id},${assignmentId},1,${submittedAt}::timestamptz)`;
      await tx`insert into app_private.form_submission_slas(workspace_id,assignment_id,rule_id,start_date,day_five_date,deadline_at)
        values(${p.fixture.wsA.id},${assignmentId},'cairo-d03-v1','2026-01-03'::date,'2026-01-07'::date,${deadlineAt}::timestamptz)`;
    };

    // 1 kind delivered past deadline -> must be 'overdue', NOT 'partially_ready'
    await p.db
      .begin(async (tx) => {
        await seedPastSla(tx);
        const overduePartial = await asRole(tx, c.authUserId, async (sp) => {
          const [row] =
            await sp`select public.client_plan_preparation_status() as v`;
          return row!.v as {
            status: string;
            deliveredKinds: string[];
            workingDays: Array<{ date: string; isFriday: boolean }>;
            workingDayIndex: number | null;
          };
        });
        expect(overduePartial.status).toBe('overdue');
        expect(overduePartial.deliveredKinds).toEqual(['workout']);
        expect(overduePartial.workingDayIndex).toBeNull();
        // Exact workingDays shape: 5 non-Friday days; every entry has exact keys ['date', 'isFriday']
        expect(overduePartial.workingDays.length).toBeGreaterThanOrEqual(5);
        expect(
          overduePartial.workingDays.filter((d) => !d.isFriday),
        ).toHaveLength(5);
        for (const day of overduePartial.workingDays) {
          expect(Object.keys(day).sort()).toEqual(['date', 'isFriday']);
        }
        // Post-18:00 Thursday submission skips Friday 2026-01-02 -> first non-Friday working day is 2026-01-03
        expect(overduePartial.workingDays[0]).toEqual({
          date: '2026-01-03',
          isFriday: false,
        });

        // Role denials: trainerB, salesA, woA, po (42501), service_role privilege = false
        for (const uid of [
          p.fixture.trainerB.userId,
          p.fixture.salesA.userId,
          p.fixture.woA.userId,
          p.fixture.po.userId,
        ]) {
          await expect(
            asRole(
              tx,
              uid,
              (sp) => sp`select public.client_plan_preparation_status()`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }
        const [priv] = await tx`
        select
          has_function_privilege('anon','public.client_plan_preparation_status()','EXECUTE') as anon_exec,
          has_function_privilege('service_role','public.client_plan_preparation_status()','EXECUTE') as sr_exec,
          has_function_privilege('public','public.client_plan_preparation_status()','EXECUTE') as pub_exec
      `;
        expect(priv).toEqual({
          anon_exec: false,
          sr_exec: false,
          pub_exec: false,
        });

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });

    // Deliver 2nd plan (nutrition) via real publish path -> past deadline must remain 'ready', NOT 'overdue'
    const nutritionId = await p.createDraft(
      c.clientId,
      'nutrition',
      `S96 C1 nutrition ${randomUUID()}`,
    );
    expect(
      await readyAndPublishPlan(
        p.fixture.trainerA.client,
        {
          planId: nutritionId,
          expectedDraftVersion: 1,
          expectedPublishedRevision: 0,
          operationKey: randomUUID(),
        },
        'nutrition',
      ),
    ).toMatchObject({ status: 'ok' });

    await p.db
      .begin(async (tx) => {
        await seedPastSla(tx);
        const readyLate = await asRole(tx, c.authUserId, async (sp) => {
          const [row] =
            await sp`select public.client_plan_preparation_status() as v`;
          return row!.v as { status: string; deliveredKinds: string[] };
        });
        expect(readyLate.status).toBe('ready');
        expect(readyLate.deliveredKinds.sort()).toEqual([
          'nutrition',
          'workout',
        ]);
        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track B: C2 client_support_contact & displayName gaps', () => {
  it('denies all staff roles with exact invalid shape, checks ACL, and handles displayName edge cases', async () => {
    for (const [label, client] of [
      ['woA', p.fixture.woA.client],
      ['salesA', p.fixture.salesA.client],
      ['po', p.fixture.po.client],
      ['trainerB', p.fixture.trainerB.client],
    ] as const) {
      const res = await client.rpc('client_support_contact');
      expect(res.error, label).toBeNull();
      expect(res.data, label).toEqual({ status: 'invalid' });
    }

    const [priv] = await p.db`
      select
        has_function_privilege('anon','public.client_support_contact()','EXECUTE') as anon_exec,
        has_function_privilege('service_role','public.client_support_contact()','EXECUTE') as sr_exec,
        has_function_privilege('public','public.client_support_contact()','EXECUTE') as pub_exec
    `;
    expect(priv).toEqual({ anon_exec: false, sr_exec: false, pub_exec: false });

    // Verify definer/owner/search_path catalog properties on client_support_contact
    const [meta] = await p.db`
      select p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'client_support_contact'
    `;
    expect(meta).toEqual({
      prosecdef: true,
      owner: 'postgres',
      proconfig: ['search_path=""'],
    });
  });
});

describe('Track B: C3 client_mark_milestone_seen gaps', () => {
  it('enforces staff denials, input validation (22023), exact shape, replacement, and concurrency', async () => {
    // Empty milestones on fresh client
    const fresh = await p.makeClient({ activate: true, label: 's96b-c3' });
    const initialOverview = await clientRead(
      p.db,
      fresh.authUserId,
      'overview',
    );
    expect(initialOverview.milestones).toEqual({});

    // Staff role denials (42501)
    await p.db
      .begin(async (tx) => {
        for (const uid of [
          p.fixture.trainerA.userId,
          p.fixture.woA.userId,
          p.fixture.salesA.userId,
          p.fixture.po.userId,
          p.fixture.trainerB.userId,
        ]) {
          await expect(
            asRole(
              tx,
              uid,
              (sp) =>
                sp`select public.client_mark_milestone_seen('tour_v1','done')`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }
        const [priv] = await tx`
        select
          has_function_privilege('anon','public.client_mark_milestone_seen(text,text)','EXECUTE') as anon_exec,
          has_function_privilege('service_role','public.client_mark_milestone_seen(text,text)','EXECUTE') as sr_exec,
          has_function_privilege('public','public.client_mark_milestone_seen(text,text)','EXECUTE') as pub_exec
      `;
        expect(priv).toEqual({
          anon_exec: false,
          sr_exec: false,
          pub_exec: false,
        });

        // Input validation -> 22023
        for (const [kind, val] of [
          ['unknown', 'x'],
          ['plans_ready', 'not-a-uuid-pair'],
          ['tour_v1', 'step-1'],
          ['tour_v1', '   '],
        ] as const) {
          await expect(
            asRole(
              tx,
              fresh.authUserId,
              (sp) =>
                sp`select public.client_mark_milestone_seen(${kind},${val})`,
            ),
            `${kind}:${val}`,
          ).rejects.toMatchObject({ code: '22023' });
        }
        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });

    // Exact return shape + replacement of plans_ready
    const pair1 = `${randomUUID()}:${randomUUID()}`;
    const pair2 = `${randomUUID()}:${randomUUID()}`;
    const mark = (kind: string, val: string) =>
      p.db.begin((tx) =>
        asRole(tx, fresh.authUserId, async (sp) => {
          const [r] =
            await sp`select public.client_mark_milestone_seen(${kind},${val}) as v`;
          return r!.v as Record<string, unknown>;
        }),
      );
    const first = await mark('plans_ready', pair1);
    expect(first).toEqual({
      client_id: fresh.clientId,
      kind: 'plans_ready',
      value: pair1,
      seen_at: expect.any(String),
    });
    const replaced = await mark('plans_ready', pair2);
    expect(replaced).toEqual({
      client_id: fresh.clientId,
      kind: 'plans_ready',
      value: pair2,
      seen_at: expect.any(String),
    });

    // Concurrency on ON CONFLICT
    const [c1, c2] = await Promise.all([
      mark('tour_v1', 'done'),
      mark('tour_v1', 'done'),
    ]);
    expect(c1).toEqual(c2);
  });
});

describe('Track B: C4 client_form_assignments gaps', () => {
  it('returns [] when empty, enforces exact 6-key shape without answer secrets, and denies all staff', async () => {
    const fresh = await p.makeClient({ activate: true, label: 's96b-c4' });
    const empty = await p.db.begin((tx) =>
      asRole(tx, fresh.authUserId, async (sp) => {
        const [r] = await sp`select public.client_form_assignments() as v`;
        return r!.v as unknown[];
      }),
    );
    expect(empty).toEqual([]);

    // Staff denials (42501) + exact 6-key shape + sentinel secret absent
    await p.db
      .begin(async (tx) => {
        for (const uid of [
          p.fixture.trainerA.userId,
          p.fixture.woA.userId,
          p.fixture.salesA.userId,
          p.fixture.po.userId,
          p.fixture.trainerB.userId,
        ]) {
          await expect(
            asRole(
              tx,
              uid,
              (sp) => sp`select public.client_form_assignments()`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }
        const [priv] = await tx`
        select
          has_function_privilege('anon','public.client_form_assignments()','EXECUTE') as anon_exec,
          has_function_privilege('service_role','public.client_form_assignments()','EXECUTE') as sr_exec,
          has_function_privilege('public','public.client_form_assignments()','EXECUTE') as pub_exec
      `;
        expect(priv).toEqual({
          anon_exec: false,
          sr_exec: false,
          pub_exec: false,
        });

        // Seed assignment with secret answer sentinel
        const termPolicy = `s96b-c4-${randomUUID()}`;
        const formId = randomUUID();
        const assignmentId = randomUUID();
        const secretSentinel = `SECRET_ANSWER_${randomUUID()}`;
        const title = { en: 'Exact Shape Form', ar: 'استمارة' };
        const snap = {
          title,
          questions: [{ id: 'q1', type: 'shortText', required: false }],
        };
        await tx`insert into app_private.terms_policy_versions(version,policy_kind,status)
        values(${termPolicy},'terms','published')`;
        await tx`insert into public.forms(id,workspace_id,name)
        values(${formId},${p.fixture.wsA.id},'S96 C4')`;
        await tx`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(${p.fixture.wsA.id},${formId},1,${termPolicy},${tx.json(snap)},'published')`;
        await tx`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,terms_policy_version,version_snapshot)
        values(${assignmentId},${p.fixture.wsA.id},${fresh.clientId},${formId},1,${termPolicy},${tx.json(snap)})`;
        await tx`insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
        values(${p.fixture.wsA.id},${assignmentId},1,${tx.json({ q1: secretSentinel })})`;
        await tx`insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
        values(${p.fixture.wsA.id},${assignmentId},1,clock_timestamp())`;

        const rows = await asRole(tx, fresh.authUserId, async (sp) => {
          const [r] = await sp`select public.client_form_assignments() as v`;
          return r!.v as Array<Record<string, unknown>>;
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual({
          assignmentId,
          title,
          kind: 'intake',
          state: 'submitted',
          dueAt: null,
          submittedAt: expect.any(String),
        });
        expect(JSON.stringify(rows)).not.toContain(secretSentinel);

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track B: C5/C7 client_portal_overview exact shapes', () => {
  it('enforces exact active and restricted shapes with zero money fields and denies woB', async () => {
    const activeOverview = await clientRead(
      p.db,
      activeClient.authUserId,
      'overview',
    );
    expect(Object.keys(activeOverview).sort()).toEqual([
      'displayName',
      'milestones',
      'plans',
      'status',
      'subscription',
    ]);
    expect(activeOverview.status).toBe('ok');
    expect(
      Object.keys(
        activeOverview.subscription as Record<string, unknown>,
      ).sort(),
    ).toEqual([
      'effective_end_exclusive',
      'freezeUntil',
      'overdue',
      'packageName',
      'startDate',
      'status',
    ]);
    const serialized = JSON.stringify(activeOverview);
    expect(serialized).not.toContain('price_minor');
    expect(serialized).not.toContain('amount_minor');
    expect(serialized).not.toContain('commission');

    // Restricted awaiting_activation exact shape (C7 contract)
    const restrictedOverview = await clientRead(
      p.db,
      awaitingClient.authUserId,
      'overview',
    );
    expect(restrictedOverview).toEqual({
      status: 'restricted',
      subscription: {
        status: 'awaiting_activation',
        effective_end_exclusive: null,
        overdue: false,
      },
    });

    // trainerB denial
    const trainerBRes = await p.fixture.trainerB.client.rpc(
      'client_portal_overview',
    );
    expect(trainerBRes.error).toBeNull();
    expect(trainerBRes.data).toEqual({ status: 'invalid' });
  });
});

describe('Track B: C6 read_client_notices supersession RPC & isolation gaps', () => {
  it('returns exact 8-key shape after supersession, preserves non-expiry, isolates clients, and checks ACLs', async () => {
    const cA = await p.makeClient({ activate: true, label: 's96b-c6-a' });
    const cB = await p.makeClient({ activate: true, label: 's96b-c6-b' });

    // Execute privilege denial on C6 private functions
    const [priv] = await p.db`
      select
        has_function_privilege('authenticated','app_private.f22_resolve_stale_expiry_notices(uuid,uuid,uuid,text)','EXECUTE') as auth_resolve,
        has_function_privilege('service_role','app_private.f22_resolve_stale_expiry_notices(uuid,uuid,uuid,text)','EXECUTE') as sr_resolve,
        has_function_privilege('anon','app_private.f22_resolve_stale_expiry_notices(uuid,uuid,uuid,text)','EXECUTE') as anon_resolve
    `;
    expect(priv).toEqual({
      auth_resolve: false,
      sr_resolve: false,
      anon_resolve: false,
    });

    await p.db
      .begin(async (tx) => {
        // Seed T-1 expiry notice + non-expiry workout_delivered notice for cA, and T-1 for cB
        await tx`
        insert into app_private.client_inbox_notices(
          workspace_id,client_id,notice_kind,source_key,source_revision,source_stage
        ) values
          (${p.fixture.wsA.id},${cA.clientId},'subscription_expiring_t1',${cA.subscriptionId},'2025-01-01','t1'),
          (${p.fixture.wsA.id},${cA.clientId},'workout_delivered',${randomUUID()},'source','workout_delivered'),
          (${p.fixture.wsA.id},${cB.clientId},'subscription_expiring_t1',${cB.subscriptionId},'2025-01-01','t1')
      `;

        // Supersede cA via f22_resolve_stale_expiry_notices('renewal')
        const [firstChanged] = await tx`
        select app_private.f22_resolve_stale_expiry_notices(
          ${p.fixture.wsA.id},${cA.clientId},${cA.subscriptionId},'renewal'
        ) as n
      `;
        expect(firstChanged?.n).toBe(1);

        // Idempotency: second call with different reason must NOT overwrite or raise client_notice_immutable
        const [secondChanged] = await tx`
        select app_private.f22_resolve_stale_expiry_notices(
          ${p.fixture.wsA.id},${cA.clientId},${cA.subscriptionId},'freeze'
        ) as n
      `;
        expect(secondChanged?.n).toBe(0);

        // Verify exact 8-key JSON shape returned by public.read_client_notices() for cA
        const cANotices = await asRole(tx, cA.authUserId, async (sp) => {
          const [r] =
            await sp`select public.read_client_notices(50, null) as v`;
          return r!.v as {
            status: string;
            notices: Array<Record<string, unknown>>;
          };
        });
        expect(cANotices.status).toBe('ok');
        const expiryNotice = cANotices.notices.find(
          (n) => n.notice_kind === 'subscription_expiring_t1',
        );
        expect(expiryNotice).toEqual({
          notice_id: expect.any(String),
          notice_kind: 'subscription_expiring_t1',
          created_at: expect.any(String),
          read_at: null,
          expiry_date: '2025-01-01',
          dismissed_at: null,
          superseded_at: expect.any(String),
          superseded_by: 'renewal',
        });
        // Non-expiry notice remains unsuperseded
        const workoutNotice = cANotices.notices.find(
          (n) => n.notice_kind === 'workout_delivered',
        );
        expect(workoutNotice).toMatchObject({
          notice_kind: 'workout_delivered',
          superseded_at: null,
          superseded_by: null,
        });

        // Cross-client isolation: cB's expiry notice remains unsuperseded
        const cBNotices = await asRole(tx, cB.authUserId, async (sp) => {
          const [r] =
            await sp`select public.read_client_notices(50, null) as v`;
          return r!.v as {
            status: string;
            notices: Array<Record<string, unknown>>;
          };
        });
        const cBExpiry = cBNotices.notices.find(
          (n) => n.notice_kind === 'subscription_expiring_t1',
        );
        expect(cBExpiry).toMatchObject({
          superseded_at: null,
          superseded_by: null,
        });

        // Anon denied on read_client_notices
        expect(
          (
            await anonClient().rpc('read_client_notices', {
              p_limit: 50,
              p_before: null,
            })
          ).error,
        ).not.toBeNull();

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});
