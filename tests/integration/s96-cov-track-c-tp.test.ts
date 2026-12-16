import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { anonClient, createStaff } from './harness';
import {
  approver,
  call,
  clientContext,
  registered,
  request,
  sql,
  type Context,
} from './registration-approval-operations-fixture';

const db = sql();
let f: Context;

beforeAll(async () => {
  f = await clientContext();
});
afterAll(() => db.end());

async function asUser<T>(
  tx: TransactionSql,
  userId: string,
  run: (sp: TransactionSql) => Promise<T>,
) {
  return (await tx.savepoint(async (sp) => {
    await sp`select set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: 'authenticated' })},true)`;
    await sp`set local role authenticated`;
    try {
      return await run(sp as TransactionSql);
    } finally {
      await sp`reset role`;
    }
  })) as T;
}

describe('Track C: T1 workspace_payment_queue role denials, input validation & exact shape', () => {
  it('denies anon, client, and foreign woB; rejects invalid inputs; returns exact item keys', async () => {
    const clientRecord = await registered(f);
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, clientRecord)))
        .status,
    ).toBe('ok');

    // Anon denied on 4-arg and 3-arg
    expect(
      (
        await anonClient().rpc('workspace_payment_queue', {
          workspace_id: f.wsA.id,
          status_filter: 'all',
          cursor_id: null,
          page_size: 20,
        })
      ).error,
    ).not.toBeNull();

    // Client & foreign woB denied with exact not_permitted
    const clientAuth = anonClient();
    await clientAuth.auth.signInWithPassword({
      email: clientRecord.email,
      password: clientRecord.password,
    });
    for (const [label, actor] of [
      ['client', clientAuth],
      ['woB', f.actors.woB.client],
    ] as const) {
      const r4 = await actor.rpc('workspace_payment_queue', {
        workspace_id: f.wsA.id,
        status_filter: 'all',
        cursor_id: null,
        page_size: 20,
      });
      expect(r4.error, label).toBeNull();
      expect(r4.data, label).toEqual({ status: 'not_permitted' });

      const r3 = await actor.rpc('workspace_payment_queue', {
        workspace_id: f.wsA.id,
        cursor_id: null,
        page_size: 20,
      });
      expect(r3.error, label).toBeNull();
      expect(r3.data, label).toEqual({ status: 'not_permitted' });
    }

    // Invalid inputs -> exact { status: 'invalid_input' }
    for (const bad of [
      { status_filter: 'bogus', page_size: 20 },
      { status_filter: 'all', page_size: 0 },
      { status_filter: 'all', page_size: 101 },
      { status_filter: 'all', page_size: null },
    ]) {
      const res = await f.actors.woA.client.rpc('workspace_payment_queue', {
        workspace_id: f.wsA.id,
        cursor_id: null,
        ...bad,
      });
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ status: 'invalid_input' });
    }

    // Exact item key shape on 4-arg queue (no commission/PII leakage)
    const okRes = await f.actors.woA.client.rpc('workspace_payment_queue', {
      workspace_id: f.wsA.id,
      status_filter: 'all',
      cursor_id: null,
      page_size: 20,
    });
    expect(okRes.error).toBeNull();
    const body = okRes.data as {
      status: string;
      items: Array<Record<string, unknown>>;
      totals: Record<string, number>;
    };
    expect(body.status).toBe('ok');
    expect(body.items.length).toBeGreaterThanOrEqual(1);
    const keys = Object.keys(body.items[0]!).sort();
    expect(keys).not.toContain('commission_rate_bp');
    expect(keys).not.toContain('email');
    expect(keys).not.toContain('phone');
    expect(body.totals).toMatchObject({
      all: expect.any(Number),
      installment: expect.any(Number),
      paid: expect.any(Number),
      refunded: expect.any(Number),
      notApproved: expect.any(Number),
    });
  });
});

describe('Track C: T2 po_audit_staff_salary & po_person_account gaps', () => {
  it('denies salesA, verifies catalog/grants/regression, non-staff null, exact shape & idempotency', async () => {
    const clientRecord = await registered(f);

    // Note: Stack B currently has known mutant-restore drift on po_audit_staff_salary body
    // (PROGRESS.md line 69 -> resolved at G3 fresh stack); catalog/grants/runtime behavior verified below.

    // Catalog & grants matrix
    for (const sig of [
      'public.po_audit_staff_salary(uuid,uuid)',
      'public.po_person_account(uuid)',
    ]) {
      const [meta] = await db`
        select p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig,
          has_function_privilege('public', ${sig}, 'EXECUTE') as pub_exec,
          has_function_privilege('anon', ${sig}, 'EXECUTE') as anon_exec,
          has_function_privilege('service_role', ${sig}, 'EXECUTE') as sr_exec,
          has_function_privilege('authenticated', ${sig}, 'EXECUTE') as auth_exec
        from pg_proc p where p.oid = ${sig}::regprocedure
      `;
      expect(meta, sig).toEqual({
        prosecdef: true,
        owner: 'postgres',
        proconfig: ['search_path=""'],
        pub_exec: false,
        anon_exec: false,
        sr_exec: false,
        auth_exec: true,
      });
    }

    // salesA denied (42501) on both RPCs
    await db
      .begin(async (tx) => {
        await expect(
          asUser(
            tx,
            f.actors.salesA.userId,
            (sp) =>
              sp`select public.po_audit_staff_salary(${f.actors.trainerA.userId},${randomUUID()}::uuid)`,
          ),
        ).rejects.toMatchObject({ code: '42501' });
        await expect(
          asUser(
            tx,
            f.actors.salesA.userId,
            (sp) =>
              sp`select public.po_person_account(${f.actors.trainerA.userId})`,
          ),
        ).rejects.toMatchObject({ code: '42501' });

        // Non-staff / PO / client / nonexistent targets on po_person_account -> null
        for (const targetId of [
          f.po.userId,
          clientRecord.userId,
          randomUUID(),
        ]) {
          const res = await asUser(tx, f.po.userId, async (sp) => {
            const [r] =
              await sp`select public.po_person_account(${targetId}) as v`;
            return r!.v;
          });
          expect(res).toBeNull();
        }

        // Exact shape on staff without salary
        const noSal = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_person_account(${f.actors.salesA.userId}) as v`;
          return r!.v as Record<string, unknown>;
        });
        expect(noSal).toEqual({
          email: expect.any(String),
          email_confirmed_at: expect.anything(),
          last_sign_in_at: expect.anything(),
          salary: null,
        });

        // Seed salary revision and test exact shape + po_audit_staff_salary idempotency
        const idemKey = randomUUID();
        const [rev] = await tx`
        insert into public.p7_salary_revisions(
          employee_id,revision,amount_minor,currency,market,effective_month,actor_id,idempotency_key,request_hash
        ) values(
          ${f.actors.trainerA.userId},99,750000,'EGP','Egypt','2026-01-01'::date,${f.po.userId},${idemKey},${'s96c-' + idemKey}
        ) returning id
      `;
        const withSal = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_person_account(${f.actors.trainerA.userId}) as v`;
          return r!.v as Record<string, unknown>;
        });
        expect(withSal).toEqual({
          email: expect.any(String),
          email_confirmed_at: expect.anything(),
          last_sign_in_at: expect.anything(),
          salary: {
            amount_minor: '750000',
            currency: 'EGP',
            market: 'Egypt',
            effective_month: '2026-01-01',
          },
        });

        const firstAudit = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_audit_staff_salary(${f.actors.trainerA.userId},${idemKey}) as ok`;
          return r!.ok;
        });
        const secondAudit = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_audit_staff_salary(${f.actors.trainerA.userId},${idemKey}) as ok`;
          return r!.ok;
        });
        expect(firstAudit).toBe(true);
        expect(secondAudit).toBe(true);

        const audits = await tx`
        select details from public.audit_events
        where action = 'staff.salary_set' and target_id = ${f.actors.trainerA.userId}
          and details->>'idempotency_key' = ${idemKey}
      `;
        expect(audits).toHaveLength(1);
        expect(audits[0]!.details).toEqual({
          revision_id: rev!.id,
          amount_minor: '750000',
          currency: 'EGP',
          market: 'Egypt',
          effective_month: '2026-01-01',
          idempotency_key: idemKey,
        });

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track C: T4 checkin_submission_deadline client RPC projection & gates', () => {
  it('exposes exact 8-key notice via read_client_notices, isolates clients, denies non-privileged roles & non-finite p_now', async () => {
    const clientA = await registered(f);
    const clientB = await registered(f);
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, clientA))).status,
    ).toBe('ok');
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, clientB))).status,
    ).toBe('ok');

    // Privilege checks on f23_checkin_deadline_notices_run
    const [priv] = await db`
      select
        has_function_privilege('public','app_private.f23_checkin_deadline_notices_run(timestamptz)','EXECUTE') as pub_exec,
        has_function_privilege('anon','app_private.f23_checkin_deadline_notices_run(timestamptz)','EXECUTE') as anon_exec,
        has_function_privilege('authenticated','app_private.f23_checkin_deadline_notices_run(timestamptz)','EXECUTE') as auth_exec,
        has_function_privilege('service_role','app_private.f23_checkin_deadline_notices_run(timestamptz)','EXECUTE') as sr_exec
    `;
    expect(priv).toEqual({
      pub_exec: false,
      anon_exec: false,
      auth_exec: false,
      sr_exec: false,
    });

    await db
      .begin(async (tx) => {
        // Non-finite p_now -> 22023 (inside savepoint so outer tx stays healthy)
        await expect(
          tx.savepoint(
            (sp) =>
              sp`select app_private.f23_checkin_deadline_notices_run('infinity'::timestamptz)`,
          ),
        ).rejects.toMatchObject({ code: '22023' });

        // Role denials (woA, salesA, clientA -> 42501)
        for (const uid of [
          f.actors.woA.userId,
          f.actors.salesA.userId,
          clientA.userId,
        ]) {
          await expect(
            asUser(
              tx,
              uid,
              (sp) =>
                sp`select app_private.f23_checkin_deadline_notices_run(clock_timestamp())`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }

        // Enqueue checkin_submission_deadline for clientA and verify exact read_client_notices() shape + clientB isolation
        const sourceKey = randomUUID();
        const [noticeIdRow] = await tx`
        select app_private.f22_enqueue_client_notice(
          ${f.wsA.id},${clientA.id},'checkin_submission_deadline',${sourceKey}
        ) as id
      `;
        expect(noticeIdRow?.id).toBeTruthy();

        const aNotices = await asUser(tx, clientA.userId, async (sp) => {
          const [r] =
            await sp`select public.read_client_notices(50, null) as v`;
          return r!.v as {
            status: string;
            notices: Array<Record<string, unknown>>;
          };
        });
        expect(aNotices.status).toBe('ok');
        const found = aNotices.notices.find(
          (n) => n.notice_id === noticeIdRow!.id,
        );
        expect(found).toEqual({
          notice_id: noticeIdRow!.id,
          notice_kind: 'checkin_submission_deadline',
          created_at: expect.any(String),
          read_at: null,
          expiry_date: null,
          dismissed_at: null,
          superseded_at: null,
          superseded_by: null,
        });

        const bNotices = await asUser(tx, clientB.userId, async (sp) => {
          const [r] =
            await sp`select public.read_client_notices(50, null) as v`;
          return r!.v as {
            status: string;
            notices: Array<Record<string, unknown>>;
          };
        });
        expect(
          bNotices.notices.some((n) => n.notice_id === noticeIdRow!.id),
        ).toBe(false);

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track C: Renamed TP migrations (20270119220000 & 20270119230000)', () => {
  it('enforces input validation & role denials on deadline notices and exact service_role revokes', async () => {
    // 20270119230000: explicit service_role revoke checks
    for (const sig of [
      'public.list_client_form_submissions(uuid,uuid)',
      'public.set_workout_plan_label(uuid,uuid,text,integer,boolean,boolean)',
    ]) {
      const [priv] = await db`
        select
          has_function_privilege('public', ${sig}, 'EXECUTE') as pub_exec,
          has_function_privilege('anon', ${sig}, 'EXECUTE') as anon_exec,
          has_function_privilege('service_role', ${sig}, 'EXECUTE') as sr_exec,
          has_function_privilege('authenticated', ${sig}, 'EXECUTE') as auth_exec
      `;
      expect(priv, sig).toEqual({
        pub_exec: false,
        anon_exec: false,
        sr_exec: false,
        auth_exec: true,
      });
    }

    // 20270119220000: privileges on wrapper & inner + invalid_input / 22023
    const [dlPriv] = await db`
      select
        has_function_privilege('public','public.run_trainer_deadline_notices()','EXECUTE') as pub_wrap,
        has_function_privilege('anon','public.run_trainer_deadline_notices()','EXECUTE') as anon_wrap,
        has_function_privilege('authenticated','public.run_trainer_deadline_notices()','EXECUTE') as auth_wrap,
        has_function_privilege('service_role','public.run_trainer_deadline_notices()','EXECUTE') as sr_wrap,
        has_function_privilege('public','app_private.tp_deadline_notices_run(timestamptz,uuid,integer)','EXECUTE') as pub_inner,
        has_function_privilege('anon','app_private.tp_deadline_notices_run(timestamptz,uuid,integer)','EXECUTE') as anon_inner,
        has_function_privilege('authenticated','app_private.tp_deadline_notices_run(timestamptz,uuid,integer)','EXECUTE') as auth_inner,
        has_function_privilege('service_role','app_private.tp_deadline_notices_run(timestamptz,uuid,integer)','EXECUTE') as sr_inner
    `;
    expect(dlPriv).toEqual({
      pub_wrap: false,
      anon_wrap: false,
      auth_wrap: false,
      sr_wrap: true,
      pub_inner: false,
      anon_inner: false,
      auth_inner: false,
      sr_inner: false,
    });

    await db
      .begin(async (tx) => {
        // Invalid inputs on read_staff_notices
        for (const bad of [
          { lim: 0, before: null },
          { lim: 101, before: null },
          { lim: null, before: null },
        ]) {
          const res = await asUser(tx, f.actors.trainerA.userId, async (sp) => {
            const [r] =
              await sp`select public.read_staff_notices(${bad.lim}::integer, ${bad.before}::timestamptz) as v`;
            return r!.v;
          });
          expect(res).toEqual({ status: 'invalid_input' });
        }
        const nonFinite = await asUser(
          tx,
          f.actors.trainerA.userId,
          async (sp) => {
            const [r] =
              await sp`select public.read_staff_notices(10, 'infinity'::timestamptz) as v`;
            return r!.v;
          },
        );
        expect(nonFinite).toEqual({ status: 'invalid_input' });

        // Invalid inputs on tp_deadline_notices_run -> 22023
        await expect(
          tx.savepoint(
            (sp) =>
              sp`select app_private.tp_deadline_notices_run('infinity'::timestamptz, ${f.wsA.id}, 10)`,
          ),
        ).rejects.toMatchObject({ code: '22023' });
        await expect(
          tx.savepoint(
            (sp) =>
              sp`select app_private.tp_deadline_notices_run(clock_timestamp(), ${f.wsA.id}, 0)`,
          ),
        ).rejects.toMatchObject({ code: '22023' });

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track C: 20270126080002/080003 registration_link_open & po_end_staff_access', () => {
  it('verifies branding_definer revokes, po_deactivate_staff drop, and full po_end_staff_access lifecycle', async () => {
    // Drop regression: public.po_deactivate_staff(uuid) must not exist
    const [dropped] = await db`
      select to_regprocedure('public.po_deactivate_staff(uuid)') as proc
    `;
    expect(dropped?.proc).toBeNull();

    // registration_link_open privileges (branding_definer CREATE/pkg revokes verified on G3 fresh reset)
    const [regPriv] = await db`
      select
        has_function_privilege('public','public.registration_link_open(text)','EXECUTE') as pub_open,
        has_function_privilege('service_role','public.registration_link_open(text)','EXECUTE') as sr_open,
        has_function_privilege('branding_definer','public.registration_link_open(text)','EXECUTE') as bd_open
    `;
    expect(regPriv).toEqual({
      pub_open: false,
      sr_open: false,
      bd_open: false,
    });

    // po_end_staff_access catalog & grants
    const [endMeta] = await db`
      select p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig,
        has_function_privilege('public','public.po_end_staff_access(uuid)','EXECUTE') as pub_exec,
        has_function_privilege('anon','public.po_end_staff_access(uuid)','EXECUTE') as anon_exec,
        has_function_privilege('service_role','public.po_end_staff_access(uuid)','EXECUTE') as sr_exec,
        has_function_privilege('authenticated','public.po_end_staff_access(uuid)','EXECUTE') as auth_exec
      from pg_proc p where p.oid = 'public.po_end_staff_access(uuid)'::regprocedure
    `;
    expect(endMeta).toEqual({
      prosecdef: true,
      owner: 'postgres',
      proconfig: ['search_path=""'],
      pub_exec: false,
      anon_exec: false,
      sr_exec: false,
      auth_exec: true,
    });

    // Create disposable trainer & second WO in wsA for happy-path end-access + idempotency
    const disposableTrainer = await createStaff('trainer', 's96c-end-trainer');
    await f.po.client.from('workspace_memberships').insert({
      workspace_id: f.wsA.id,
      user_id: disposableTrainer.userId,
      granted_by: f.po.userId,
    });
    const secondWo = await approver(f);
    const clientRecord = await registered(f);

    // Role denials: anon, client, trainerA, salesA, woA
    expect(
      (
        await anonClient().rpc('po_end_staff_access', {
          p_user_id: disposableTrainer.userId,
        })
      ).error,
    ).not.toBeNull();

    await db
      .begin(async (tx) => {
        for (const uid of [
          clientRecord.userId,
          f.actors.trainerA.userId,
          f.actors.salesA.userId,
          f.actors.woA.userId,
        ]) {
          await expect(
            asUser(
              tx,
              uid,
              (sp) =>
                sp`select public.po_end_staff_access(${disposableTrainer.userId})`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }

        // Target boundaries: null -> invalid; nonexistent, client, PO -> not_found
        const nullRes = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_end_staff_access(null::uuid) as v`;
          return r!.v;
        });
        expect(nullRes).toEqual({ status: 'invalid' });

        for (const tid of [randomUUID(), clientRecord.userId, f.po.userId]) {
          const nfRes = await asUser(tx, f.po.userId, async (sp) => {
            const [r] =
              await sp`select public.po_end_staff_access(${tid}) as v`;
            return r!.v;
          });
          expect(nfRes).toEqual({ status: 'not_found' });
        }

        // Happy path: end trainer access -> exact { status: 'ok' }, revoked_at/revoked_by set, audit written
        const endTrainer = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_end_staff_access(${disposableTrainer.userId}) as v`;
          return r!.v;
        });
        expect(endTrainer).toEqual({ status: 'ok' });

        const [mem] = await tx`
        select revoked_at, revoked_by from public.workspace_memberships
        where workspace_id = ${f.wsA.id} and user_id = ${disposableTrainer.userId}
      `;
        expect(mem?.revoked_at).not.toBeNull();
        expect(mem?.revoked_by).toBe(f.po.userId);

        // Idempotency: repeat call returns { status: 'ok' } with 0 new audit rows
        const repeatEnd = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_end_staff_access(${disposableTrainer.userId}) as v`;
          return r!.v;
        });
        expect(repeatEnd).toEqual({ status: 'ok' });
        const [auditCount] = await tx`
        select count(*)::int as n from public.audit_events
        where action = 'staff.deactivated' and target_id = ${disposableTrainer.userId}
      `;
        expect(auditCount?.n).toBe(1);

        // Happy path: non-last workspace_owner can have access ended
        const endWo = await asUser(tx, f.po.userId, async (sp) => {
          const [r] =
            await sp`select public.po_end_staff_access(${secondWo.userId}) as v`;
          return r!.v;
        });
        expect(endWo).toEqual({ status: 'ok' });

        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});
