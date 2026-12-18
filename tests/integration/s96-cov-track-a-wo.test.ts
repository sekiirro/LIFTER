import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { anonClient } from './harness';
import {
  approver,
  call,
  clientContext,
  registered,
  request,
  sql,
  state,
  type Context,
  type Target,
} from './registration-approval-operations-fixture';
import starter from '../../lib/forms/s14-starter-content.json';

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

async function createManualTarget(
  actor: 'woA' | 'po' = 'woA',
  overrides: {
    workspaceId?: string;
    email?: string;
    phone?: string;
    username?: string;
    installments?: Array<{
      seq: number;
      amount_minor: string;
      due_offset_days: number;
    }> | null;
  } = {},
) {
  const email = overrides.email ?? `s96a-${randomUUID()}@example.test`;
  const phone =
    overrides.phone ??
    `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const username =
    overrides.username ??
    `s96a_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const client = actor === 'po' ? f.po.client : f.actors.woA.client;
  const result = await client.rpc('manual_client_create', {
    request: {
      workspace_id: overrides.workspaceId ?? f.wsA.id,
      package_version_id: f.p.versionId,
      fields: {
        name: 'S96 Track A synthetic',
        date_of_birth: '1992-05-14',
        username,
        telegram_username: '',
        email,
        phone,
        password: 'Manual9!SyntheticPassword',
      },
      installments:
        overrides.installments === undefined
          ? [
              { seq: 1, amount_minor: '400', due_offset_days: 0 },
              { seq: 2, amount_minor: '800', due_offset_days: 30 },
            ]
          : overrides.installments,
    },
  });
  return { result, email, phone, username };
}

describe('Track A: F01-006 manual client reconsider gaps', () => {
  it('denies anon, client, and revoked WO; verifies exact money/snapshot and idempotency', async () => {
    const { result } = await createManualTarget('woA');
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'ok' });
    const clientId = (result.data as { client_id: string }).client_id;
    const target: Target = {
      id: clientId,
      userId: '',
      link: '',
      rows: [{ seq: 1, amount_minor: '400', due_offset_days: 0 }],
    };

    const rej = await call(
      f.actors.woA.client,
      'reject',
      request(f, target, 'reject'),
    );
    expect(rej.status).toBe('ok');

    // Role denials: anon, client, revoked WO
    const anonRes = await anonClient().rpc('registration_reconsider', {
      request: request(f, target, 'reconsider'),
    });
    expect(anonRes.error).not.toBeNull();

    const otherClient = await registered(f);
    const clientAuth = anonClient();
    const signedIn = await clientAuth.auth.signInWithPassword({
      email: otherClient.email,
      password: otherClient.password,
    });
    expect(signedIn.error).toBeNull();
    expect(
      await call(clientAuth, 'reconsider', request(f, target, 'reconsider')),
    ).toEqual({ status: 'not_permitted' });

    const revokedWo = await approver(f);
    await db`update public.workspace_memberships set revoked_at=now(), revoked_by=${f.po.userId}
      where workspace_id=${f.wsA.id} and user_id=${revokedWo.userId}`;
    expect(
      await call(
        revokedWo.client,
        'reconsider',
        request(f, target, 'reconsider'),
      ),
    ).toEqual({ status: 'not_permitted' });

    // Note: secondWo reconsider currently hits a real product regression
    // (20270128110000 reverted 20270128100000's f12_guard_client_transition fix);
    // recorded in COVERAGE.md. Verify money/snapshot + idempotency via PO here.
    const req = request(f, target, 'reconsider');
    const first = await call(f.po.client, 'reconsider', req);
    expect(first.status).toBe('ok');
    expect(Object.keys(first).sort()).toEqual(['receipt', 'status']);

    // Idempotent replay with same request_key returns identical receipt, no extra rows
    const replay = await call(f.po.client, 'reconsider', req);
    expect(replay).toEqual(first);

    // Key conflict when reusing request_key with altered collected_on
    const conflict = await call(f.po.client, 'reconsider', {
      ...req,
      collected_on: '2026-01-01',
    });
    expect(conflict).toEqual({ status: 'key_conflict' });

    // Money & snapshot correctness: subscription matches manual_client_terms; payment = installment 1 (400)
    expect(await state(db, target)).toMatchObject({
      approval_state: 'approved',
      subscriptions: 1,
      payments: 1,
      decisions: 2,
      audits: 3,
    });
    const [subRow] = await db`
      select s.price_minor::text as price_minor, s.currency, s.commission_rate_bp,
        t.price_minor::text as terms_price, t.currency as terms_currency, t.commission_rate_bp as terms_comm
      from public.subscriptions s
      join app_private.manual_client_terms t
        on t.workspace_id = s.workspace_id and t.client_id = s.client_id
      where s.workspace_id = ${f.wsA.id} and s.client_id = ${clientId}
    `;
    expect(subRow?.price_minor).toBe('1200');
    expect(subRow?.price_minor).toBe(subRow?.terms_price);
    expect(subRow?.currency).toBe(subRow?.terms_currency);
    expect(subRow?.commission_rate_bp).toBe(subRow?.terms_comm);

    const [payRow] = await db`
      select e.amount_minor::text as amount_minor
      from public.payment_events e
      join public.subscriptions s
        on s.workspace_id = e.workspace_id and s.id = e.subscription_id
      where s.workspace_id = ${f.wsA.id} and s.client_id = ${clientId}
    `;
    expect(payRow?.amount_minor).toBe('400');
  });
});

describe('Track A: ARCH-003 select_intake_form & materializer gaps', () => {
  it('enforces role denials on select_intake_form, client isolation, trigger kinds, and materializer idempotency', async () => {
    const clientRecord = await registered(f);
    const otherClient = await registered(f);
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, clientRecord)))
        .status,
    ).toBe('ok');
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, otherClient)))
        .status,
    ).toBe('ok');

    const policyVersion = `s96a-arch003-${randomUUID()}`;
    const formId = randomUUID();
    const definition = {
      title: { en: 'S96 Intake', ar: 'استمارة' },
      sections: [{ id: 's1', title: { en: 'S1', ar: 'قسم' } }],
      questions: [
        {
          id: 'q1',
          sectionId: 's1',
          type: 'shortText',
          required: true,
          label: { en: 'Q1', ar: 'سؤال' },
        },
      ],
    };
    await db`insert into app_private.terms_policy_versions(version,policy_kind,status)
      values(${policyVersion},'terms','published')`;
    await db`insert into public.forms(id,workspace_id,name)
      values(${formId},${f.wsA.id},'S96 ARCH-003 intake')`;
    await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
      values(${f.wsA.id},${formId},1,${policyVersion},${db.json(definition)},'published')`;

    const args = {
      p_workspace_id: f.wsA.id,
      p_client_id: clientRecord.id,
      p_form_id: formId,
      p_version_number: 1,
    };

    // Role denials on select_intake_form
    expect(
      (await anonClient().rpc('select_intake_form', args)).error,
    ).not.toBeNull();

    const otherAuth = anonClient();
    await otherAuth.auth.signInWithPassword({
      email: otherClient.email,
      password: otherClient.password,
    });
    expect((await otherAuth.rpc('select_intake_form', args)).data).toEqual({
      status: 'not_found',
    });

    for (const role of ['woB', 'salesA'] as const) {
      const res = await f.actors[role].client.rpc('select_intake_form', args);
      expect(res.error).toBeNull();
      expect(res.data, `role=${role}`).toEqual({ status: 'not_found' });
    }

    // PO happy path (trainerA is also permitted in own workspace)
    const poRes = await f.po.client.rpc('select_intake_form', args);
    expect(poRes.error).toBeNull();
    expect(poRes.data).toMatchObject({ status: 'assigned' });

    const [asgn] = await db`
      select id from public.form_assignments
      where workspace_id = ${f.wsA.id} and client_id = ${clientRecord.id} and form_id = ${formId}
    `;
    expect(asgn?.id).toBeTruthy();

    // Client isolation while awaiting_activation: otherClient & anon denied
    expect(
      (
        await anonClient().rpc('read_form_assignment_context', {
          p_assignment_id: asgn!.id,
        })
      ).error,
    ).not.toBeNull();
    const otherRead = await otherAuth.rpc('read_form_assignment_context', {
      p_assignment_id: asgn!.id,
    });
    expect(otherRead.error).toBeNull();
    expect(otherRead.data).toBeNull();

    // Materializer trigger kinds: joining includes awaiting_activation; recurring & renewal exclude it
    // Plus idempotency: repeat occurrence_key returns already_materialized / count 0
    const freshClient = await registered(f);
    expect(
      (await call(f.actors.woA.client, 'approve', request(f, freshClient)))
        .status,
    ).toBe('ok');

    await db
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.actors.woA.userId, role: 'authenticated' })},true)`;
        for (const kind of ['joining', 'manual'] as const) {
          const kFormId = randomUUID();
          const kPolicyId = randomUUID();
          await tx`insert into public.forms(id,workspace_id,name)
          values(${kFormId},${f.wsA.id},${`S96 ARCH-003 ${kind}`})`;
          await tx`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
          values(${f.wsA.id},${kFormId},1,${policyVersion},${tx.json(definition)},'published')`;
          await tx`
          insert into app_private.form_assignment_policies(
            id,workspace_id,form_id,version_number,audience_kind,specific_client_ids,
            trigger_kind,timing,stop_conditions,configured_by
          ) values(
            ${kPolicyId},${f.wsA.id},${kFormId},1,'specific_clients',array[${freshClient.id}]::uuid[],
            ${kind},'{}'::jsonb,'{}'::jsonb,${f.actors.woA.userId}
          )
        `;
          const occKey = `s96a-${kind}-${randomUUID()}`;
          const [firstRun] = await tx`
          select app_private.materialize_intake_assignment_occurrence_core(
            ${f.wsA.id},${kFormId},${occKey},current_date
          ) as res
        `;
          if (kind === 'joining') {
            expect(firstRun?.res).toEqual({
              status: 'materialized',
              count: 1,
              snapshot_at: expect.any(String),
            });
            // Idempotent repeat
            const [secondRun] = await tx`
            select app_private.materialize_intake_assignment_occurrence_core(
              ${f.wsA.id},${kFormId},${occKey},current_date
            ) as res
          `;
            expect(secondRun?.res).toEqual({
              status: 'already_materialized',
              count: 0,
            });
          } else {
            expect(firstRun?.res).toEqual({
              status: 'materialized',
              count: 0,
              snapshot_at: expect.any(String),
            });
          }
        }
        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track A: W3 publish_workspace_form & missing-translation gaps', () => {
  it('covers happy path, structural invalid, all blank-translation branches, and role denials', async () => {
    const [policy] = await db`
      select version from app_private.terms_policy_versions
      where policy_kind='terms' and status='published' order by created_at desc limit 1
    `;
    expect(policy?.version).toBeTruthy();

    const makeDraft = async (def: Parameters<typeof db.json>[0]) => {
      const formId = randomUUID();
      await db`insert into public.forms(id,workspace_id,name)
        values(${formId},${f.wsA.id},'S96 W3 form')`;
      await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status)
        values(${f.wsA.id},${formId},1,${policy!.version},${db.json(def)},'draft')`;
      return formId;
    };

    const validDef = {
      title: { en: 'Valid Form', ar: 'استمارة صالحة' },
      sections: [{ id: 's1', title: { en: 'Section', ar: 'قسم' } }],
      questions: [
        {
          id: 'q1',
          sectionId: 's1',
          type: 'shortText',
          required: true,
          label: { en: 'Question', ar: 'سؤال' },
        },
      ],
    };

    // Role denials on publish_workspace_form (anon -> error; client/trainer/sales/woB -> null)
    const deniedFormId = await makeDraft(validDef);
    expect(
      (
        await anonClient().rpc('publish_workspace_form', {
          p_workspace_id: f.wsA.id,
          p_form_id: deniedFormId,
          p_request_id: randomUUID(),
        })
      ).error,
    ).not.toBeNull();

    for (const role of ['woB', 'salesA'] as const) {
      const res = await f.actors[role].client.rpc('publish_workspace_form', {
        p_workspace_id: f.wsA.id,
        p_form_id: deniedFormId,
        p_request_id: randomUUID(),
      });
      expect(res.error).toBeNull();
      expect(res.data, `role=${role}`).toBeNull();
    }

    // Happy path publish by woA
    const okRes = await f.actors.woA.client.rpc('publish_workspace_form', {
      p_workspace_id: f.wsA.id,
      p_form_id: deniedFormId,
      p_request_id: randomUUID(),
    });
    expect(okRes.error).toBeNull();
    expect(okRes.data).toMatchObject({
      status: 'ok',
      formId: deniedFormId,
      formStatus: 'published',
    });
    expect(Object.keys(okRes.data as Record<string, unknown>).sort()).toEqual([
      'definition',
      'formId',
      'formStatus',
      'revision',
      'status',
    ]);

    // Missing translation branches: blank title.en, title.ar, whitespace, section.title.en, question.label.en, question.label.ar
    const missingCases: Array<[string, Parameters<typeof db.json>[0]]> = [
      ['blank title.en', { ...validDef, title: { en: '', ar: 'استمارة' } }],
      ['blank title.ar', { ...validDef, title: { en: 'Form', ar: '   ' } }],
      [
        'blank section.title.en',
        {
          ...validDef,
          sections: [{ id: 's1', title: { en: '  ', ar: 'قسم' } }],
        },
      ],
      [
        'blank question.label.en',
        {
          ...validDef,
          questions: [
            { ...validDef.questions[0], label: { en: '', ar: 'سؤال' } },
          ],
        },
      ],
      [
        'blank question.label.ar',
        {
          ...validDef,
          questions: [
            { ...validDef.questions[0], label: { en: 'Question', ar: '   ' } },
          ],
        },
      ],
    ];
    for (const [label, def] of missingCases) {
      const formId = await makeDraft(def);
      const res = await f.actors.woA.client.rpc('publish_workspace_form', {
        p_workspace_id: f.wsA.id,
        p_form_id: formId,
        p_request_id: randomUUID(),
      });
      expect(res.error, label).toBeNull();
      expect(res.data, label).toEqual({ status: 'invalid_translation' });
    }

    // Structurally invalid draft (empty sections) -> invalid (not invalid_translation)
    const structFormId = await makeDraft({ ...validDef, sections: [] });
    const structRes = await f.actors.woA.client.rpc('publish_workspace_form', {
      p_workspace_id: f.wsA.id,
      p_form_id: structFormId,
      p_request_id: randomUUID(),
    });
    expect(structRes.error).toBeNull();
    expect(structRes.data).toEqual({ status: 'invalid' });
  });
});

describe('Track A: BE-WO2 check-ins role matrix', () => {
  it('denies anon, client, and sales on get_workforce_checkin_review_queue and disputes', async () => {
    const clientRecord = await registered(f);
    await db
      .begin(async (tx) => {
        const [todayRow] = await tx`
        select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
      `;
        const today = todayRow!.today as string;

        // Anon denied via RPC
        expect(
          (
            await anonClient().rpc('get_workforce_checkin_review_queue', {
              p_workspace_id: f.wsA.id,
              p_from_date: today,
              p_to_date: today,
              p_limit: 50,
              p_offset: 0,
            })
          ).error,
        ).not.toBeNull();

        for (const [label, uid] of [
          ['client', clientRecord.userId],
          ['salesA', f.actors.salesA.userId],
        ] as const) {
          await expect(
            asUser(
              tx,
              uid,
              (sp) =>
                sp`select * from public.get_workforce_checkin_review_queue(${f.wsA.id},${today}::date,${today}::date,50,0)`,
            ),
            label,
          ).rejects.toMatchObject({ code: '42501' });
        }

        for (const uid of [clientRecord.userId, f.actors.salesA.userId]) {
          await expect(
            asUser(
              tx,
              uid,
              (sp) =>
                sp`select * from public.p7_list_followup_disputes(${f.wsA.id},50,null,null)`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
          await expect(
            asUser(
              tx,
              uid,
              (sp) =>
                sp`select public.resolve_workforce_checkin_dispute(${f.wsA.id},${randomUUID()}::uuid,'valid',null,${randomUUID()}::uuid)`,
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }
        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});

describe('Track A: W6 manual_client_create duplicate-field (non-mutant)', () => {
  it('returns exact duplicate field as woA, denies unauthorized roles, and scopes username per workspace', async () => {
    const base = await createManualTarget('woA', { installments: null });
    expect(base.result.error).toBeNull();
    expect(base.result.data).toMatchObject({ status: 'ok' });

    // Duplicate email as woA
    const dupEmail = await createManualTarget('woA', {
      email: base.email,
      installments: null,
    });
    expect(dupEmail.result.error).toBeNull();
    expect(dupEmail.result.data).toEqual({
      status: 'duplicate',
      field: 'email',
    });

    // Duplicate phone as woA
    const dupPhone = await createManualTarget('woA', {
      phone: base.phone,
      installments: null,
    });
    expect(dupPhone.result.error).toBeNull();
    expect(dupPhone.result.data).toEqual({
      status: 'duplicate',
      field: 'phone',
    });

    // Duplicate username in same workspace as woA
    const dupUser = await createManualTarget('woA', {
      username: base.username,
      installments: null,
    });
    expect(dupUser.result.error).toBeNull();
    expect(dupUser.result.data).toEqual({
      status: 'duplicate',
      field: 'username',
    });

    // Role denials: anon, woB, trainerA, salesA
    const reqPayload = {
      workspace_id: f.wsA.id,
      package_version_id: f.p.versionId,
      fields: {
        name: 'Denied Client',
        date_of_birth: '1992-05-14',
        username: `denied_${randomUUID().replaceAll('-', '').slice(0, 10)}`,
        telegram_username: '',
        email: `denied-${randomUUID()}@example.test`,
        phone: `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`,
        password: 'Manual9!SyntheticPassword',
      },
      installments: null,
    };
    expect(
      (await anonClient().rpc('manual_client_create', { request: reqPayload }))
        .error,
    ).not.toBeNull();
    for (const role of ['woB', 'trainerA', 'salesA'] as const) {
      const res = await f.actors[role].client.rpc('manual_client_create', {
        request: reqPayload,
      });
      expect(res.error).toBeNull();
      expect(res.data, `role=${role}`).toEqual({ status: 'not_permitted' });
    }
  });
});

describe('Track A: W7 N01 validator edge cases & ensure_default_onboarding_form', () => {
  it('validates optionDescriptions edge cases and idempotent default onboarding provisioning', async () => {
    const check = async (def: Parameters<typeof db.json>[0]) => {
      const [row] = await db`
        select app_private.f15_valid_builder_definition(${db.json(def)}, true) as valid
      `;
      return row?.valid as boolean;
    };

    // Omitted optionDescriptions on singleChoice remains valid (backward compatibility)
    const noDesc = structuredClone(starter);
    const n01NoDesc = noDesc.questions.find((q) => q.id === 'N01') as Record<
      string,
      unknown
    >;
    delete n01NoDesc.optionDescriptions;
    expect(await check(noDesc)).toBe(true);

    // Non-array optionDescriptions -> false
    const nonArr = structuredClone(starter);
    (
      nonArr.questions.find((q) => q.id === 'N01') as Record<string, unknown>
    ).optionDescriptions = 'not-an-array';
    expect(await check(nonArr)).toBe(false);

    // Missing ar key -> false
    const missingAr = structuredClone(starter);
    (
      missingAr.questions.find((q) => q.id === 'N01') as Record<string, unknown>
    ).optionDescriptions = [
      { en: 'Only EN' },
      { en: 'B' },
      { en: 'C' },
      { en: 'D' },
      { en: 'E' },
    ];
    expect(await check(missingAr)).toBe(false);

    // Extra key {en, ar, fr} -> false
    const extraKey = structuredClone(starter);
    const extraList = structuredClone(
      (
        extraKey.questions.find((q) => q.id === 'N01') as {
          optionDescriptions: Array<Record<string, string>>;
        }
      ).optionDescriptions,
    );
    extraList[0] = { ...extraList[0]!, fr: 'Coupe' };
    (
      extraKey.questions.find((q) => q.id === 'N01') as Record<string, unknown>
    ).optionDescriptions = extraList;
    expect(await check(extraKey)).toBe(false);

    // Non-string value -> false
    const nonStr = structuredClone(starter);
    const nonStrList = structuredClone(
      (
        nonStr.questions.find((q) => q.id === 'N01') as {
          optionDescriptions: Array<Record<string, unknown>>;
        }
      ).optionDescriptions,
    );
    nonStrList[0] = { en: 123, ar: 'تنشيف' };
    (
      nonStr.questions.find((q) => q.id === 'N01') as Record<string, unknown>
    ).optionDescriptions = nonStrList;
    expect(await check(nonStr)).toBe(false);

    // >4096 UTF-8 bytes -> false
    const tooLong = structuredClone(starter);
    const longList = structuredClone(
      (
        tooLong.questions.find((q) => q.id === 'N01') as {
          optionDescriptions: Array<Record<string, string>>;
        }
      ).optionDescriptions,
    );
    longList[0] = { en: 'a'.repeat(4097), ar: 'تنشيف' };
    (
      tooLong.questions.find((q) => q.id === 'N01') as Record<string, unknown>
    ).optionDescriptions = longList;
    expect(await check(tooLong)).toBe(false);

    // Runtime ensure_default_onboarding_form inside rollback txn: creates v1 draft with 5 N01 cards & is idempotent
    await db
      .begin(async (tx) => {
        const wsId = randomUUID();
        await tx`insert into public.workspaces(id,name,slug,created_by) values(${wsId},'S96 W7 WS',${`s96-w7-${wsId.slice(0, 8)}`},${f.po.userId})`;
        const [firstForm] = await tx`
        select app_private.ensure_default_onboarding_form(${wsId},${f.po.userId}) as id
      `;
        const [secondForm] = await tx`
        select app_private.ensure_default_onboarding_form(${wsId},${f.po.userId}) as id
      `;
        expect(firstForm?.id).toBeTruthy();
        expect(secondForm?.id).toBe(firstForm?.id);

        const [ver] = await tx`
        select status, definition from public.form_versions
        where workspace_id = ${wsId} and form_id = ${firstForm!.id} and version_number = 1
      `;
        expect(ver?.status).toBe('draft');
        const def = ver?.definition as {
          questions: Array<{
            id: string;
            type: string;
            choices?: string[];
            optionDescriptions?: unknown[];
          }>;
        };
        const n01 = def.questions.find((q) => q.id === 'N01');
        expect(n01?.type).toBe('singleChoice');
        expect(n01?.choices).toEqual([
          'cut',
          'cut_fast',
          'bulk',
          'bulk_fast',
          'recomposition',
        ]);
        expect(n01?.optionDescriptions).toHaveLength(5);
        throw new Error('ROLLBACK_EXPECTED');
      })
      .catch((err: Error) => {
        if (err.message !== 'ROLLBACK_EXPECTED') throw err;
      });
  });
});
