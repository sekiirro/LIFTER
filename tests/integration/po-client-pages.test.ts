import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { JSONValue } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient, checked, createStaff, sql } from './harness';
import {
  call,
  registered,
  request,
  type Context,
} from './registration-approval-operations-fixture';
import { publish } from './registration-links-fixture';
import { createSynthetic } from './packages-fixture';
import {
  activate,
  clientContext,
  pay,
  paymentRequest,
  type Purchase,
} from './registration-approval-payment-fixture';

const db = sql();
type Raw = Record<string, unknown>;

type Term = {
  id: string;
  how: string;
  start: string | null;
  end: string | null;
  contract: string | null;
  price: number;
  cur: string;
  pack: {
    id: string;
    version: string;
    name: string;
    days: number;
    tier: number;
  } | null;
  freezes: {
    id: string;
    on: string;
    days: number;
    held: number;
    stopped: string | null;
    removed: boolean;
  }[];
  payments: {
    id: string;
    n: number;
    of: number;
    minor: number;
    due: string;
    paid: string | null;
    seq: number;
    upgrade?: boolean;
    back: number;
  }[];
  was: { name: string; on: string }[];
};

type ClientFile = {
  status: string;
  today: string;
  now: string;
  life: string;
  client: {
    id: string;
    ws: string;
    name: string;
    approval: string;
    closed: boolean;
  };
  terms: Term[];
  weeks: {
    id: string;
    on: string;
    sent: string | null;
    seen: string | null;
    by: string | null;
  }[];
  refund: { on: string; minor: number; cur: string } | null;
  readings: {
    id: string;
    type: string;
    value: number;
    on: string;
    from: string;
    by: string | null;
    stamp: string;
    was: { value: number; at: string; by: string }[] | null;
  }[];
  asked: { type: string; min: number | null; max: number | null }[];
};

let f: Context;
let today: string;
let offer30Id: string;
let version30Id: string;
let offerAltId: string;
let versionAltId: string;
let offerUpgradeId: string;
let weeklyFormId: string;
let wsBClientId: string;
let pendingClientId: string;
let awaitingClientId: string;
let outsiders: Record<string, SupabaseClient>;

const plusDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

const diffDays = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000,
  );

const ask = async <T = Raw>(
  name: string,
  args: Raw,
  who: SupabaseClient = f.po.client,
): Promise<T> => {
  const r = await who.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as T;
};

const dirQuery = (patch: Raw = {}) => ({
  search_tokens: [],
  filters: { workspaceIds: [f.wsA.id] },
  sort: { field: 'status', direction: 'asc' },
  page: { limit: 50, cursor: null },
  ...patch,
});

async function makeOffer(
  wsId: string,
  pkgId: string,
  patch: Raw,
): Promise<{ offerId: string; versionId: string }> {
  const ctx = wsId === f.wsA.id ? f : { ...f, wsA: { ...f.wsA, id: wsId } };
  const versionId = checked(
    await publish(ctx, pkgId, {
      tier_rank: 1,
      duration_days: 30,
      price_minor: '1000',
      currency: 'EGP',
      commission_rate_bp: 1000,
      ...patch,
    }),
  ) as string;
  const offer = checked(
    await f.po.client
      .from('package_offers')
      .select('id')
      .eq('current_version_id', versionId)
      .single(),
  ) as { id: string };
  checked(
    await f.po.client.rpc('set_package_offer_available', {
      workspace_id: wsId,
      offer_id: offer.id,
      available: true,
    }),
  );
  return { offerId: offer.id, versionId };
}

async function makeClient(
  opts: {
    activateAt?: string | 'now' | null;
    amounts?: string[];
    versionId?: string;
    currency?: string;
  } = {},
): Promise<{
  purchase: Purchase;
  clientId: string;
  sid: string;
  userId: string;
}> {
  const amounts = opts.amounts ?? ['1000'];
  const versionId = opts.versionId ?? version30Id;
  const currency = opts.currency ?? 'EGP';
  const own = { ...f, p: { ...f.p, versionId } } as Context;
  const rows = amounts.map((amount_minor, i) => ({
    seq: i + 1,
    amount_minor,
    due_offset_days: i * 15,
  }));
  const t = await registered(own, rows);
  const approved = await call(
    f.po.client,
    'approve',
    request(own, t, 'approve', { currency }),
  );
  if (approved.status !== 'ok') {
    throw new Error(`approve failed: ${JSON.stringify(approved)}`);
  }
  const sid = approved.receipt!.subscription_id as string;
  const inst =
    await db`select id, seq from public.subscription_installments where subscription_id = ${sid} order by seq`;
  const purchase: Purchase = { t, approved, sid, rows: inst };
  if (opts.activateAt === 'now' || opts.activateAt === undefined) {
    await db.begin((tx) => activate(tx, own, purchase));
  } else if (opts.activateAt !== null) {
    await db`
      insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id, activation_source)
      values (${f.wsA.id}, ${sid}, ${opts.activateAt}::timestamptz, ${randomUUID()}, 'po_override')
    `;
  }
  return { purchase, clientId: t.id, sid, userId: t.userId };
}

async function f13(sid: string, asOf = today, ws = f.wsA.id) {
  const [row] = await db`
    select app_private.f13_project_entitlement(${ws}, ${sid}, ${asOf}::date) as v
  `;
  return row!.v as {
    status: string;
    effective_end_exclusive: string | null;
    coverage_end_exclusive: string | null;
  };
}

async function assertTermsMatchF13(
  clientId: string,
  sid: string,
  ws = f.wsA.id,
) {
  const file = await ask<ClientFile>('owner_client_file', {
    p_workspace_id: ws,
    p_client_id: clientId,
  });
  expect(file.status).toBe('ok');
  const proj = await f13(sid, file.today, ws);
  for (let i = 0; i < file.terms.length - 1; i++) {
    const cur = file.terms[i]!;
    const nxt = file.terms[i + 1]!;
    if (cur.end && nxt.start) {
      expect(
        cur.end <= nxt.start,
        `terms[${i}].end (${cur.end}) overlaps terms[${i + 1}].start (${nxt.start})`,
      ).toBe(true);
    }
  }
  if (proj.status !== 'refunded' && proj.status !== 'awaiting_activation') {
    const last = file.terms[file.terms.length - 1]!;
    expect(last.end).toBe(proj.effective_end_exclusive);
  }
  return { file, proj };
}

beforeAll(async () => {
  f = await clientContext();
  const [clock] = await db`
    select (statement_timestamp() at time zone 'Africa/Cairo')::date::text as today
  `;
  today = clock!.today as string;

  // Create distinct offers in wsA: 30-day base (tier 1), 30-day alt package (tier 2), 60-day upgrade target (tier 3).
  const o30 = await makeOffer(f.wsA.id, f.p.id, {
    name_en: 'Starter 30',
    tier_rank: 1,
    duration_days: 30,
    price_minor: '1000',
    currency: 'EGP',
  });
  offer30Id = o30.offerId;
  version30Id = o30.versionId;

  const oAlt = await makeOffer(f.wsA.id, f.p.id, {
    name_en: 'Renewed Pro 30',
    tier_rank: 2,
    duration_days: 30,
    price_minor: '1500',
    currency: 'EGP',
  });
  offerAltId = oAlt.offerId;
  versionAltId = oAlt.versionId;

  const oUp = await makeOffer(f.wsA.id, f.p.id, {
    name_en: 'Elite Upgrade 60',
    tier_rank: 3,
    duration_days: 60,
    price_minor: '2200',
    currency: 'EGP',
  });
  offerUpgradeId = oUp.offerId;

  // Configure weekly check-in form in wsA with bodyWeight (20..400).
  // A published policy can never be removed again, so the one that is there is used.
  const [terms] = await db<{ version: string }[]>`
    select app_private.f15_latest_published_terms_version() as version
  `;
  const termsVer = terms!.version;
  weeklyFormId = randomUUID();
  const formDef = {
    questions: [
      {
        id: 'workoutAdherence',
        sectionId: 'checkin',
        type: 'number',
        required: false,
        validation: { min: 0, max: 10, step: 1 },
      },
      {
        id: 'dietAdherence',
        sectionId: 'checkin',
        type: 'number',
        required: false,
        validation: { min: 0, max: 10, step: 1 },
      },
      {
        id: 'bodyWeight',
        sectionId: 'checkin',
        type: 'number',
        required: false,
        unit: { en: 'kg', ar: 'كجم' },
        validation: { min: 20, max: 400 },
        label: { en: 'Body weight', ar: 'الوزن' },
      },
    ],
  };
  await db`insert into public.forms(id, workspace_id, name) values (${weeklyFormId}, ${f.wsA.id}, 'PO Client Pages Weekly')`;
  await db`
    insert into public.form_versions(workspace_id, form_id, version_number, terms_policy_version, definition, status)
    values (${f.wsA.id}, ${weeklyFormId}, 1, ${termsVer}, ${db.json(formDef as JSONValue)}, 'published')
  `;
  const cfg = await ask<{ status: string }>(
    'configure_weekly_checkin_form',
    { p_workspace_id: f.wsA.id, p_form_id: weeklyFormId, p_version_number: 1 },
    f.trainerA.client,
  );
  expect(cfg.status).toBe('configured');

  // Pending client (no subscription) & awaiting-activation client in wsA.
  const own = { ...f, p: { ...f.p, versionId: version30Id } } as Context;
  const pending = await registered(own, [
    { seq: 1, amount_minor: '1000', due_offset_days: 0 },
  ]);
  pendingClientId = pending.id;

  const awaiting = await makeClient({ activateAt: null });
  awaitingClientId = awaiting.clientId;

  // One client in wsB for cross-workspace isolation checks.
  const wsBPkg = await createSynthetic(f, f.wsB.id);
  const oB = await makeOffer(f.wsB.id, wsBPkg.id, {
    name_en: 'WS B 30',
    tier_rank: 1,
    duration_days: 30,
    price_minor: '1000',
    currency: 'EGP',
  });
  const ctxB = {
    ...f,
    wsA: f.wsB,
    p: {
      ...f.p,
      id: wsBPkg.id,
      versionId: oB.versionId,
      offer: { ...f.p.offer, workspace_id: f.wsB.id },
    },
  } as Context;
  const regB = await registered(ctxB, [
    { seq: 1, amount_minor: '1000', due_offset_days: 0 },
  ]);
  const appB = await call(
    f.po.client,
    'approve',
    request(ctxB, regB, 'approve', { currency: 'EGP' }),
  );
  expect(appB.status).toBe('ok');
  wsBClientId = regB.id;

  const clientActor = (await createStaff(null, 'po-clients-nonstaff')).client;
  outsiders = {
    wo: f.woA.client,
    sales: f.salesA.client,
    trainer: f.trainerA.client,
    client: clientActor,
    anon: anonClient(),
  };
}, 60_000);

afterAll(async () => {
  await db.end();
});

describe('1. who may ask', () => {
  it('refuses everyone except the owners it is for', async () => {
    const calls: [string, Raw][] = [
      ['po_client_place', { p_query: dirQuery(), p_client: awaitingClientId }],
      ['po_client_rows', { p_ids: [awaitingClientId] }],
      [
        'owner_client_file',
        { p_workspace_id: f.wsA.id, p_client_id: awaitingClientId },
      ],
      [
        'owner_client_answers',
        {
          p_workspace_id: f.wsA.id,
          p_client_id: awaitingClientId,
          p_ids: [randomUUID()],
        },
      ],
      ['po_client_csv', { p_query: dirQuery(), p_ids: null }],
    ];
    for (const [who, client] of Object.entries(outsiders)) {
      for (const [fn, args] of calls) {
        const res = await client.rpc(fn, args);
        /* The file is for both owners: the gym's own owner reads it too. */
        expect(res.error?.code, `${who} -> ${fn}`).toBe(
          who === 'wo' && fn.startsWith('owner_') ? undefined : '42501',
        );
      }
    }
  });

  it('record_client_measurement allows PO, WO and trainer of wsA; refuses sales, client, anon, other-ws staff and cross-ws client', async () => {
    const target = await makeClient({ activateAt: 'now' });

    // Allowed: PO, WO, trainer of wsA.
    const rPo = await ask<{ status: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: target.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 80,
        p_recorded_on: plusDays(today, -1),
      },
      f.po.client,
    );
    expect(rPo.status).toBe('recorded');

    const rWo = await ask<{ status: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: target.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 80.5,
        p_recorded_on: plusDays(today, -2),
      },
      f.woA.client,
    );
    expect(rWo.status).toBe('recorded');

    const rTr = await ask<{ status: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: target.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 81,
        p_recorded_on: plusDays(today, -3),
      },
      f.trainerA.client,
    );
    expect(rTr.status).toBe('recorded');

    // Refused: sales, client, anon, trainerB (other workspace).
    const refusedActors: [string, SupabaseClient][] = [
      ['sales', f.salesA.client],
      ['client', outsiders.client!],
      ['anon', outsiders.anon!],
      ['trainerB', f.trainerB.client],
    ];
    for (const [label, actor] of refusedActors) {
      const r = await actor.rpc('record_client_measurement', {
        p_workspace_id: f.wsA.id,
        p_client_id: target.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 82,
        p_recorded_on: plusDays(today, -4),
      });
      expect(r.error?.code, label).toBe('42501');
    }

    // Refused: client id from wsB passed with wsA.
    const cross = await f.po.client.rpc('record_client_measurement', {
      p_workspace_id: f.wsA.id,
      p_client_id: wsBClientId,
      p_measurement_type: 'bodyWeight',
      p_value: 82,
      p_recorded_on: today,
    });
    expect(cross.error?.code).toBe('42501');
  });
});

describe('2. record_client_measurement & corrections', () => {
  it('records source manual, entered_by, audit event, and enforces date/type/limit validation', async () => {
    const c = await makeClient({ activateAt: 'now' });

    // Valid on boundary today - 366.
    const boundary = await ask<{ status: string; measurement_id: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 75.25,
        p_recorded_on: plusDays(today, -366),
      },
      f.trainerA.client,
    );
    expect(boundary.status).toBe('recorded');

    const [row] = await db`
      select source_kind, entered_by, value::float8 as value
      from public.progress_measurements where id = ${boundary.measurement_id}
    `;
    expect(row).toEqual({
      source_kind: 'manual',
      entered_by: f.trainerA.userId,
      value: 75.25,
    });

    const audits = await db`
      select actor_user_id, action, target_table, details
      from public.audit_events
      where target_id = ${boundary.measurement_id} and action = 'progress.measurement_recorded'
    `;
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_user_id: f.trainerA.userId,
      target_table: 'progress_measurements',
      details: { client_id: c.clientId, source_kind: 'manual', by_staff: true },
    });

    // Invalid cases: future day, >366 days ago, unknown type, below min, above max.
    const invalidInputs = [
      {
        p_measurement_type: 'bodyWeight',
        p_value: 75,
        p_recorded_on: plusDays(today, 1),
      },
      {
        p_measurement_type: 'bodyWeight',
        p_value: 75,
        p_recorded_on: plusDays(today, -367),
      },
      { p_measurement_type: 'notInForm', p_value: 75, p_recorded_on: today },
      { p_measurement_type: 'bodyWeight', p_value: 19.9, p_recorded_on: today },
      {
        p_measurement_type: 'bodyWeight',
        p_value: 400.1,
        p_recorded_on: today,
      },
    ];
    for (const bad of invalidInputs) {
      const r = await ask<{ status: string }>('record_client_measurement', {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        ...bad,
      });
      expect(r.status, JSON.stringify(bad)).toBe('invalid');
    }
  });

  it('handles duplicate same-day writes (taken vs same-actor idempotent replay) and surfaces corrections in owner_client_file', async () => {
    const c = await makeClient({ activateAt: 'now' });

    const first = await ask<{ status: string; measurement_id: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 84,
        p_recorded_on: today,
      },
      f.po.client,
    );
    expect(first.status).toBe('recorded');

    // Same person sending same value again at once -> recorded with same id.
    const replay = await ask<{ status: string; measurement_id: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 84,
        p_recorded_on: today,
      },
      f.po.client,
    );
    expect(replay).toEqual({
      status: 'recorded',
      measurement_id: first.measurement_id,
    });

    // Same day twice with different value -> taken, first value stays.
    const taken = await ask<{ status: string; measurement_id: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 88,
        p_recorded_on: today,
      },
      f.po.client,
    );
    expect(taken).toEqual({
      status: 'taken',
      measurement_id: first.measurement_id,
    });

    // Different staff sending same value on same day -> taken.
    const otherStaff = await ask<{ status: string; measurement_id: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: c.clientId,
        p_measurement_type: 'bodyWeight',
        p_value: 84,
        p_recorded_on: today,
      },
      f.trainerA.client,
    );
    expect(otherStaff).toEqual({
      status: 'taken',
      measurement_id: first.measurement_id,
    });

    const [unchanged] = await db`
      select value::float8 as value, updated_at::text as updated_at
      from public.progress_measurements where id = ${first.measurement_id}
    `;
    expect(unchanged!.value).toBe(84);

    // Correct via correct_progress_measurement -> owner_client_file readings[].was shows old value, who, when.
    const corrected = await ask<{ status: string }>(
      'correct_progress_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_measurement_id: first.measurement_id,
        p_value: 83.2,
        p_expected_updated_at: unchanged!.updated_at,
      },
      f.trainerA.client,
    );
    expect(corrected.status).toBe('corrected');

    const file = await ask<ClientFile>('owner_client_file', {
      p_workspace_id: f.wsA.id,
      p_client_id: c.clientId,
    });
    const reading = file.readings.find((r) => r.id === first.measurement_id);
    expect(reading).toBeDefined();
    expect(reading!.value).toBe(83.2);
    expect(reading!.from).toBe('manual');
    expect(reading!.by).toBe(f.po.userId);
    expect(reading!.was).toHaveLength(1);
    expect(reading!.was![0]).toMatchObject({
      value: 84,
      by: f.trainerA.userId,
    });
    expect(typeof reading!.was![0]!.at).toBe('string');
  });

  it('returns closed for pending client and off when progress_tracking is disabled', async () => {
    const pendingRes = await ask<{ status: string }>(
      'record_client_measurement',
      {
        p_workspace_id: f.wsA.id,
        p_client_id: pendingClientId,
        p_measurement_type: 'bodyWeight',
        p_value: 70,
        p_recorded_on: today,
      },
    );
    expect(pendingRes.status).toBe('closed');

    const active = await makeClient({ activateAt: 'now' });
    await db`
      insert into public.workspace_features(workspace_id, feature_id, enabled, updated_by)
      values (${f.wsA.id}, 'progress_tracking', false, ${f.po.userId})
      on conflict (workspace_id, feature_id) do update set enabled = false, updated_by = ${f.po.userId}
    `;
    try {
      const offRes = await ask<{ status: string }>(
        'record_client_measurement',
        {
          p_workspace_id: f.wsA.id,
          p_client_id: active.clientId,
          p_measurement_type: 'bodyWeight',
          p_value: 70,
          p_recorded_on: today,
        },
      );
      expect(offRes.status).toBe('off');

      const fileOff = await ask<ClientFile>('owner_client_file', {
        p_workspace_id: f.wsA.id,
        p_client_id: active.clientId,
      });
      expect(fileOff.asked).toEqual([]);
    } finally {
      await db`
        update public.workspace_features set enabled = true
        where workspace_id = ${f.wsA.id} and feature_id = 'progress_tracking'
      `;
    }
  });
});

describe('3. app_private.client_terms through owner_client_file', () => {
  it('handles clients without subscription, awaiting activation, and first term across Cairo midnight', async () => {
    // Pending client without subscription.
    const pendingFile = await ask<ClientFile>('owner_client_file', {
      p_workspace_id: f.wsA.id,
      p_client_id: pendingClientId,
    });
    expect(pendingFile.life).toBe('pending_approval');
    expect(pendingFile.terms).toEqual([]);

    // Awaiting activation.
    const awaitFile = await ask<ClientFile>('owner_client_file', {
      p_workspace_id: f.wsA.id,
      p_client_id: awaitingClientId,
    });
    expect(awaitFile.life).toBe('awaiting_activation');
    expect(awaitFile.terms).toHaveLength(1);
    expect(awaitFile.terms[0]).toMatchObject({
      how: 'first',
      start: null,
      end: null,
    });

    // Cairo midnight (Africa/Cairo is UTC+2 in December): 2026-12-20 22:00:00Z = 2026-12-21 00:00 Cairo;
    // 2026-12-20 21:59:59Z = 2026-12-20 23:59:59 Cairo.
    const afterMidnight = await makeClient({
      activateAt: '2026-12-20T22:00:00Z',
    });
    const beforeMidnight = await makeClient({
      activateAt: '2026-12-20T21:59:59Z',
    });

    const { file: fAfter } = await assertTermsMatchF13(
      afterMidnight.clientId,
      afterMidnight.sid,
    );
    const { file: fBefore } = await assertTermsMatchF13(
      beforeMidnight.clientId,
      beforeMidnight.sid,
    );
    expect(fAfter.terms[0]).toMatchObject({
      start: '2026-12-21',
      end: '2027-01-20',
      contract: '2027-01-20',
    });
    expect(fBefore.terms[0]).toMatchObject({
      start: '2026-12-20',
      end: '2027-01-19',
      contract: '2027-01-19',
    });
  });

  it('handles renewal after a gap', async () => {
    const start1 = plusDays(today, -100);
    const c = await makeClient({
      activateAt: `${start1}T10:00:00+02:00`,
    });
    const ren = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: c.clientId,
        predecessor_subscription_id: c.sid,
        package_offer_id: offerAltId,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(ren.status).toBe('ok');

    const { file } = await assertTermsMatchF13(c.clientId, c.sid);
    expect(file.terms).toHaveLength(2);
    expect(file.terms[0]).toMatchObject({
      how: 'first',
      start: start1,
      end: plusDays(start1, 30),
    });
    expect(file.terms[1]).toMatchObject({
      how: 'renewal',
      start: today,
      end: plusDays(today, 30),
    });
    expect(file.terms[0]!.end! < file.terms[1]!.start!).toBe(true);
  });

  it('handles renewal ahead of time and several renewals ahead, and po_client_rows picks the current term', async () => {
    const c = await makeClient({ activateAt: 'now' });
    for (let rev = 0; rev < 3; rev++) {
      const ren = await ask<{ status: string }>('record_renewal', {
        request: {
          workspace_id: f.wsA.id,
          client_id: c.clientId,
          predecessor_subscription_id: c.sid,
          package_offer_id: rev === 0 ? offerAltId : offer30Id,
          request_key: randomUUID(),
          expected_revision: rev,
          renewal_confirmed: true,
          installments: null,
        },
      });
      expect(ren.status).toBe('ok');
    }

    const { file } = await assertTermsMatchF13(c.clientId, c.sid);
    expect(file.terms).toHaveLength(4);
    expect(file.terms.map((t) => t.start)).toEqual([
      today,
      plusDays(today, 30),
      plusDays(today, 60),
      plusDays(today, 90),
    ]);
    expect(file.terms.map((t) => t.end)).toEqual([
      plusDays(today, 30),
      plusDays(today, 60),
      plusDays(today, 90),
      plusDays(today, 120),
    ]);

    const rowsRes = await ask<{
      status: string;
      rows: { id: string; term: Term }[];
    }>('po_client_rows', { p_ids: [c.clientId] });
    expect(rowsRes.status).toBe('ok');
    expect(rowsRes.rows[0]!.term.start).toBe(today);
    expect(rowsRes.rows[0]!.term.end).toBe(plusDays(today, 30));
  });

  it('handles freeze (frozen today), freeze stopped early, freeze undone, and two freezes', async () => {
    // A. Single freeze active today.
    const cFrozen = await makeClient({ activateAt: 'now' });
    const fr1 = await ask<{ status: string; freeze_id: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'apply',
          workspace_id: f.wsA.id,
          client_id: cFrozen.clientId,
          subscription_id: cFrozen.sid,
          duration_days: 7,
          expected_revision: 0,
          request_key: randomUUID(),
        },
      },
    );
    expect(fr1.status).toBe('applied');
    const { file: fFrozen, proj: pFrozen } = await assertTermsMatchF13(
      cFrozen.clientId,
      cFrozen.sid,
    );
    expect(pFrozen.status).toBe('frozen');
    expect(fFrozen.life).toBe('frozen');
    expect(fFrozen.terms[0]!.contract).toBe(plusDays(today, 30));
    expect(fFrozen.terms[0]!.end).toBe(plusDays(today, 37));
    expect(diffDays(fFrozen.terms[0]!.contract!, fFrozen.terms[0]!.end!)).toBe(
      7,
    );

    // B. Freeze stopped early (applied today, stopped today -> held = 1).
    const cStop = await makeClient({ activateAt: 'now' });
    const frStop = await ask<{ status: string; freeze_id: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'apply',
          workspace_id: f.wsA.id,
          client_id: cStop.clientId,
          subscription_id: cStop.sid,
          duration_days: 10,
          expected_revision: 0,
          request_key: randomUUID(),
        },
      },
    );
    expect(frStop.status).toBe('applied');
    const stopped = await ask<{ status: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'stop',
          workspace_id: f.wsA.id,
          client_id: cStop.clientId,
          subscription_id: cStop.sid,
          freeze_id: frStop.freeze_id,
          expected_revision: 1,
          request_key: randomUUID(),
        },
      },
    );
    expect(stopped.status).toBe('stopped');
    const { file: fStop } = await assertTermsMatchF13(
      cStop.clientId,
      cStop.sid,
    );
    expect(fStop.terms[0]!.contract).toBe(plusDays(today, 30));
    expect(fStop.terms[0]!.end).toBe(plusDays(today, 31));
    expect(fStop.terms[0]!.freezes[0]).toMatchObject({
      days: 10,
      held: 1,
      stopped: today,
      removed: false,
    });

    // C. Freeze undone (remove).
    const cUndo = await makeClient({ activateAt: 'now' });
    const frUndo = await ask<{ status: string; freeze_id: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'apply',
          workspace_id: f.wsA.id,
          client_id: cUndo.clientId,
          subscription_id: cUndo.sid,
          duration_days: 5,
          expected_revision: 0,
          request_key: randomUUID(),
        },
      },
    );
    expect(frUndo.status).toBe('applied');
    const removed = await ask<{ status: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'remove',
          workspace_id: f.wsA.id,
          client_id: cUndo.clientId,
          subscription_id: cUndo.sid,
          freeze_id: frUndo.freeze_id,
          expected_revision: 1,
          request_key: randomUUID(),
        },
      },
    );
    expect(removed.status).toBe('removed');
    const { file: fUndo } = await assertTermsMatchF13(
      cUndo.clientId,
      cUndo.sid,
    );
    expect(fUndo.terms[0]!.contract).toBe(plusDays(today, 30));
    expect(fUndo.terms[0]!.end).toBe(plusDays(today, 30));
    expect(fUndo.terms[0]!.freezes[0]).toMatchObject({
      held: 0,
      removed: true,
    });

    // D. Two non-overlapping freezes (one in the past, one today).
    const startTwo = plusDays(today, -15);
    const cTwo = await makeClient({ activateAt: `${startTwo}T10:00:00+02:00` });
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })}, true)`;
      await tx`
        insert into public.subscription_freezes(workspace_id, subscription_id, applied_on, duration_days, applied_by)
        values (${f.wsA.id}, ${cTwo.sid}, ${plusDays(today, -10)}::date, 4, ${f.po.userId})
      `;
    });
    const fr2 = await ask<{ status: string }>('subscription_freeze_operation', {
      request: {
        action: 'apply',
        workspace_id: f.wsA.id,
        client_id: cTwo.clientId,
        subscription_id: cTwo.sid,
        duration_days: 6,
        expected_revision: 1,
        request_key: randomUUID(),
      },
    });
    expect(fr2.status).toBe('applied');
    const { file: fTwo } = await assertTermsMatchF13(cTwo.clientId, cTwo.sid);
    expect(fTwo.terms[0]!.contract).toBe(plusDays(startTwo, 30));
    expect(fTwo.terms[0]!.end).toBe(plusDays(startTwo, 40));
    expect(fTwo.terms[0]!.freezes).toHaveLength(2);
  });

  it('handles freeze shifting a future renewal and freeze undone after contract end (remove floor)', async () => {
    // Freeze applied AFTER an ahead-of-time renewal shifts the renewal forward with no overlap.
    const cShift = await makeClient({ activateAt: 'now' });
    const ren = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: cShift.clientId,
        predecessor_subscription_id: cShift.sid,
        package_offer_id: offerAltId,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(ren.status).toBe('ok');
    const fr = await ask<{ status: string }>('subscription_freeze_operation', {
      request: {
        action: 'apply',
        workspace_id: f.wsA.id,
        client_id: cShift.clientId,
        subscription_id: cShift.sid,
        duration_days: 10,
        expected_revision: 0,
        request_key: randomUUID(),
      },
    });
    expect(fr.status).toBe('applied');
    const { file: fShift } = await assertTermsMatchF13(
      cShift.clientId,
      cShift.sid,
    );
    expect(fShift.terms).toHaveLength(2);
    expect(fShift.terms[0]!.end).toBe(plusDays(today, 40));
    expect(fShift.terms[1]!.start).toBe(plusDays(today, 40));
    expect(fShift.terms[1]!.end).toBe(plusDays(today, 70));

    // Freeze undone after contract end: days already gone by stay given (remove floor = today + 1).
    const startPast = plusDays(today, -35);
    const cFloor = await makeClient({
      activateAt: `${startPast}T10:00:00+02:00`,
    });
    let pastFreezeId = '';
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })}, true)`;
      const [row] = await tx`
        insert into public.subscription_freezes(workspace_id, subscription_id, applied_on, duration_days, applied_by)
        values (${f.wsA.id}, ${cFloor.sid}, ${plusDays(today, -10)}::date, 12, ${f.po.userId})
        returning id
      `;
      pastFreezeId = row!.id as string;
    });
    const rem = await ask<{ status: string }>('subscription_freeze_operation', {
      request: {
        action: 'remove',
        workspace_id: f.wsA.id,
        client_id: cFloor.clientId,
        subscription_id: cFloor.sid,
        freeze_id: pastFreezeId,
        expected_revision: 1,
        request_key: randomUUID(),
      },
    });
    expect(rem.status).toBe('removed');
    const { file: fFloor } = await assertTermsMatchF13(
      cFloor.clientId,
      cFloor.sid,
    );
    expect(fFloor.terms[0]!.end).toBe(plusDays(today, 1));
  });

  it('handles upgrade keeping the first day (one stretch, was[] names old package, both payments kept) and upgrade with carried freeze', async () => {
    const c = await makeClient({ activateAt: 'now', amounts: ['500', '500'] });
    // Pay installment 2 so initial package is fully paid.
    const paid2 = await pay(f.woA.client, 'collect', {
      ...paymentRequest(f, c.purchase, 'collect', {
        expected_amount_minor: '500',
        currency: 'EGP',
      }),
    });
    expect(paid2.status).toBe('ok');

    const up = await ask<{ status: string }>(
      'record_subscription_upgrade',
      {
        request: {
          workspace_id: f.wsA.id,
          client_id: c.clientId,
          subscription_id: c.sid,
          package_offer_id: offerUpgradeId,
          request_key: randomUUID(),
          expected_revision: 0,
          upgrade_confirmed: true,
        },
      },
      f.woA.client,
    );
    expect(up.status).toBe('ok');

    const { file } = await assertTermsMatchF13(c.clientId, c.sid);
    expect(file.terms).toHaveLength(1);
    const term = file.terms[0]!;
    expect(term.how).toBe('upgrade');
    expect(term.start).toBe(today);
    expect(term.end).toBe(plusDays(today, 60));
    expect(term.pack?.name).toBe('Elite Upgrade 60');
    expect(term.was).toEqual([{ name: 'Starter 30', on: today }]);
    expect(term.payments.filter((p) => !p.upgrade)).toHaveLength(2);
    expect(term.payments.filter((p) => p.upgrade)).toHaveLength(1);
    expect(term.payments.find((p) => p.upgrade)!.minor).toBe(1200);

    // Upgrade with a past freeze beforehand: freeze must NOT be counted twice, and removing it afterwards matches f13.
    const startFrUp = plusDays(today, -12);
    const cFrUp = await makeClient({
      activateAt: `${startFrUp}T10:00:00+02:00`,
      amounts: ['1000'],
    });
    let carriedFreezeId = '';
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })}, true)`;
      const [row] = await tx`
        insert into public.subscription_freezes(workspace_id, subscription_id, applied_on, duration_days, applied_by)
        values (${f.wsA.id}, ${cFrUp.sid}, ${plusDays(today, -10)}::date, 5, ${f.po.userId})
        returning id
      `;
      carriedFreezeId = row!.id as string;
    });
    const up2 = await ask<{ status: string }>(
      'record_subscription_upgrade',
      {
        request: {
          workspace_id: f.wsA.id,
          client_id: cFrUp.clientId,
          subscription_id: cFrUp.sid,
          package_offer_id: offerUpgradeId,
          request_key: randomUUID(),
          expected_revision: 0,
          upgrade_confirmed: true,
        },
      },
      f.woA.client,
    );
    expect(up2.status).toBe('ok');
    const { file: fFrUp } = await assertTermsMatchF13(
      cFrUp.clientId,
      cFrUp.sid,
    );
    expect(fFrUp.terms).toHaveLength(1);
    expect(fFrUp.terms[0]!.end).toBe(plusDays(startFrUp, 65));

    // Removing the carried freeze after upgrade must still agree with f13.
    const remCarried = await ask<{ status: string }>(
      'subscription_freeze_operation',
      {
        request: {
          action: 'remove',
          workspace_id: f.wsA.id,
          client_id: cFrUp.clientId,
          subscription_id: cFrUp.sid,
          freeze_id: carriedFreezeId,
          expected_revision: 1,
          request_key: randomUUID(),
        },
      },
    );
    expect(remCarried.status).toBe('removed');
    const { file: fFrUpRem } = await assertTermsMatchF13(
      cFrUp.clientId,
      cFrUp.sid,
    );
    expect(fFrUpRem.terms[0]!.end).toBe(plusDays(startFrUp, 60));
  });

  it('handles manual date change and term ending today', async () => {
    const c = await makeClient({ activateAt: 'now' });
    const newStart = plusDays(today, -30);
    // Term ending today (end_exclusive = today -> already expired today).
    const adj = await ask<{ status: string }>(
      'record_subscription_date_adjustment',
      {
        request: {
          workspace_id: f.wsA.id,
          client_id: c.clientId,
          subscription_id: c.sid,
          new_service_start_date: newStart,
          new_service_end_exclusive: today,
          request_key: randomUUID(),
        },
      },
    );
    expect(adj.status).toBe('ok');
    const { file, proj } = await assertTermsMatchF13(c.clientId, c.sid);
    expect(proj.status).toBe('expired');
    expect(file.life).toBe('expired');
    expect(file.terms[0]).toMatchObject({ start: newStart, end: today });
  });

  it('handles a refund in owner_client_file and f13', async () => {
    const c = await makeClient({ activateAt: 'now', amounts: ['1000'] });
    const ref = await ask<{ status: string }>('record_refund', {
      request: {
        workspace_id: f.wsA.id,
        client_id: c.clientId,
        purchase_id: c.sid,
        request_key: randomUUID(),
        amount_minor: '1000',
        external_confirmation: true,
      },
    });
    expect(ref.status).toBe('ok');
    const { file, proj } = await assertTermsMatchF13(c.clientId, c.sid);
    expect(proj.status).toBe('refunded');
    expect(proj.effective_end_exclusive).toBeNull();
    expect(file.life).toBe('refunded');
    expect(file.refund).toMatchObject({ minor: 1000, cur: 'EGP' });
    expect(file.terms[0]!.payments[0]!.back).toBe(1000);
  });
});

describe('4. app_private.client_entitlements matches f22_subscription_core', () => {
  it('matches status, end_exclusive, and subscription_id for every client in wsA and wsB', async () => {
    const rows = await db`
      select
        c.workspace_id,
        c.id as client_id,
        e.subscription_id as ce_sub,
        e.status as ce_status,
        e.end_exclusive::text as ce_end,
        (f22.v->>'subscription_id')::uuid as f22_sub,
        f22.v->>'status' as f22_status,
        f22.v->>'effective_end_exclusive' as f22_end
      from public.clients c
      left join app_private.client_entitlements(array[${f.wsA.id}::uuid, ${f.wsB.id}::uuid], ${today}::date) e
        on e.workspace_id = c.workspace_id and e.client_id = c.id
      cross join lateral (select app_private.f22_subscription_core(c.workspace_id, c.id) as v) f22
      where c.workspace_id in (${f.wsA.id}, ${f.wsB.id})
        and c.deletion_state = 'active'
    `;
    expect(rows.length).toBeGreaterThanOrEqual(12);
    for (const r of rows) {
      expect(
        { sub: r.ce_sub, status: r.ce_status, end: r.ce_end },
        `client ${r.client_id}`,
      ).toEqual({
        sub: r.f22_sub,
        status: r.f22_status,
        end: r.f22_end,
      });
    }
  });
});

describe('6. po_client_directory_v2 & po_client_place', () => {
  it('shows the package in force after a renewal to another package, and handles check-in urgency accurately', async () => {
    // 1) Renewal to another package that has begun today (activated 40d ago for 30d -> renewed today to offerAltId).
    const renewedNow = await makeClient({
      activateAt: `${plusDays(today, -40)}T10:00:00+02:00`,
    });
    const rNow = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: renewedNow.clientId,
        predecessor_subscription_id: renewedNow.sid,
        package_offer_id: offerAltId,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(rNow.status).toBe('ok');

    // 2) Future renewal (starts in 30d) must NOT replace current package in force.
    const renewedFuture = await makeClient({ activateAt: 'now' });
    const rFut = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: f.wsA.id,
        client_id: renewedFuture.clientId,
        predecessor_subscription_id: renewedFuture.sid,
        package_offer_id: offerAltId,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(rFut.status).toBe('ok');

    // 3) Weekly check-ins: old unsent, sent unreviewed, reviewed.
    const cOldUnsent = await makeClient({
      activateAt: `${plusDays(today, -14)}T10:00:00+02:00`,
    });
    const cSentUnreviewed = await makeClient({
      activateAt: `${plusDays(today, -14)}T10:00:00+02:00`,
    });
    const cReviewed = await makeClient({
      activateAt: `${plusDays(today, -14)}T10:00:00+02:00`,
    });

    const oldDay = plusDays(today, -7);
    await db`select app_private.f23_weekly_checkin_run(${oldDay}::date)`;
    const findAssignment = async (clientId: string) => {
      const [a] = await db`
        select id from public.form_assignments
        where workspace_id = ${f.wsA.id} and client_id = ${clientId} and form_id = ${weeklyFormId}
        order by created_at desc limit 1
      `;
      expect(a, `assignment for ${clientId}`).toBeDefined();
      return a!.id as string;
    };

    // Old unsent (deadline already in the past because run date was today - 7).
    await findAssignment(cOldUnsent.clientId);

    // Sent and unreviewed.
    const sentAt = new Date(Date.now() - 2 * 3600_000).toISOString();
    const sentId = await findAssignment(cSentUnreviewed.clientId);
    await db`
      insert into public.form_answer_revisions(workspace_id, assignment_id, revision, answer_values)
      values (${f.wsA.id}, ${sentId}, 1, ${db.json({ bodyWeight: 79, workoutAdherence: 8, dietAdherence: 9 })})
    `;
    await db`
      insert into app_private.form_submissions(workspace_id, assignment_id, revision, submitted_at)
      values (${f.wsA.id}, ${sentId}, 1, ${sentAt}::timestamptz)
    `;

    // Sent and reviewed (Followed Up).
    const revId = await findAssignment(cReviewed.clientId);
    await db`
      insert into public.form_answer_revisions(workspace_id, assignment_id, revision, answer_values)
      values (${f.wsA.id}, ${revId}, 1, ${db.json({ bodyWeight: 77, workoutAdherence: 9, dietAdherence: 9 })})
    `;
    await db`
      insert into app_private.form_submissions(workspace_id, assignment_id, revision, submitted_at)
      values (${f.wsA.id}, ${revId}, 1, ${sentAt}::timestamptz)
    `;
    await db`
      insert into app_private.workforce_checkin_transitions(workspace_id, assignment_id, status, actor_user_id, occurred_at)
      values (${f.wsA.id}, ${revId}, 'Followed Up', ${f.trainerA.userId}, clock_timestamp())
    `;

    const dir = await ask<{ status: string; clients: Raw[] }>(
      'po_client_directory_v2',
      {
        p_query: dirQuery({ page: { limit: 100, cursor: null } }),
      },
    );
    expect(dir.status).toBe('ok');
    const byId = (id: string) => dir.clients.find((c) => c.clientId === id);

    expect(byId(renewedNow.clientId)).toMatchObject({
      packageVersionId: versionAltId,
      packageName: 'Renewed Pro 30',
    });
    expect(byId(renewedFuture.clientId)).toMatchObject({
      packageVersionId: version30Id,
      packageName: 'Starter 30',
    });

    // Old unsent -> NOT waiting.
    expect(byId(cOldUnsent.clientId)).toMatchObject({
      urgencyKind: null,
      urgencyDueAt: null,
      urgency: 'LOW',
    });

    // Sent unreviewed -> waiting, due 24h after sentAt.
    const rowSent = byId(cSentUnreviewed.clientId)!;
    expect(rowSent.urgencyKind).toBe('review');
    expect(rowSent.urgencySourceAssignmentId).toBe(sentId);
    const dueMs = Date.parse(rowSent.urgencyDueAt as string);
    const expectedDueMs = Date.parse(sentAt) + 24 * 3600_000;
    expect(Math.abs(dueMs - expectedDueMs)).toBeLessThan(2000);

    // Reviewed -> NOT waiting.
    expect(byId(cReviewed.clientId)).toMatchObject({
      urgencyKind: null,
      urgencyDueAt: null,
    });
  });

  it('po_client_place agrees with walking po_client_directory_v2 page by page for asc and desc', async () => {
    for (const direction of ['asc', 'desc'] as const) {
      const limit = 2;
      const baseQuery = dirQuery({
        sort: { field: 'expiry', direction },
        page: { limit, cursor: null },
      });

      const walkedIds: string[] = [];
      const walkedCursors: string[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 40; guard++) {
        const page: {
          status: string;
          clients: { clientId: string }[];
          next_cursor: string | null;
        } = await ask('po_client_directory_v2', {
          p_query: { ...baseQuery, page: { limit, cursor } },
        });
        expect(page.status).toBe('ok');
        walkedIds.push(...page.clients.map((c) => c.clientId));
        if (!page.next_cursor) break;
        walkedCursors.push(page.next_cursor);
        cursor = page.next_cursor;
      }
      expect(walkedIds.length).toBeGreaterThanOrEqual(5);

      const midIdx = Math.floor(walkedIds.length / 2);
      const midId = walkedIds[midIdx]!;
      const place = await ask<{
        status: string;
        total: number;
        position: number | null;
        prev: { id: string } | null;
        next: { id: string } | null;
        cursors: string[];
      }>('po_client_place', {
        p_query: baseQuery,
        p_client: midId,
      });
      expect(place.status).toBe('ok');
      expect(place.total).toBe(walkedIds.length);
      expect(place.position).toBe(midIdx + 1);
      expect(place.prev?.id).toBe(walkedIds[midIdx - 1]);
      expect(place.next?.id).toBe(walkedIds[midIdx + 1]);
      expect(place.cursors).toEqual(walkedCursors);

      // First item has prev=null; last item has next=null.
      const firstPlace = await ask<{
        position: number;
        prev: unknown;
        next: { id: string };
      }>('po_client_place', { p_query: baseQuery, p_client: walkedIds[0]! });
      expect(firstPlace.position).toBe(1);
      expect(firstPlace.prev).toBeNull();
      expect(firstPlace.next.id).toBe(walkedIds[1]);

      const lastPlace = await ask<{
        position: number;
        prev: { id: string };
        next: unknown;
      }>('po_client_place', {
        p_query: baseQuery,
        p_client: walkedIds[walkedIds.length - 1]!,
      });
      expect(lastPlace.position).toBe(walkedIds.length);
      expect(lastPlace.prev.id).toBe(walkedIds[walkedIds.length - 2]);
      expect(lastPlace.next).toBeNull();
    }
  });
});

describe('7. po_client_csv', () => {
  it('matches directory order for a filter, computes last_day = end - 1, supports ids-only, validates limits, and audits without PII', async () => {
    const q = dirQuery({
      filters: { workspaceIds: [f.wsA.id], status: ['active'] },
      sort: { field: 'expiry', direction: 'asc' },
      page: { limit: 100, cursor: null },
    });
    const dir = await ask<{
      status: string;
      clients: { clientId: string; effectiveExpiry: string | null }[];
    }>('po_client_directory_v2', { p_query: q });
    expect(dir.status).toBe('ok');
    expect(dir.clients.length).toBeGreaterThanOrEqual(2);

    const csv = await ask<{
      status: string;
      rows: {
        id: string;
        last_day: string | null;
        name: string;
        email: string;
        phone: string;
      }[];
    }>('po_client_csv', { p_query: q, p_ids: null });
    expect(csv.status).toBe('ok');
    expect(csv.rows.map((r) => r.id)).toEqual(
      dir.clients.map((c) => c.clientId),
    );

    // Verify last_day = end_exclusive - 1 day.
    const sample = csv.rows[0]!;
    const [ent] = await db`
      select end_exclusive::text as end_ex
      from app_private.client_entitlements(array[${f.wsA.id}::uuid], ${today}::date)
      where client_id = ${sample.id}
    `;
    expect(sample.last_day).toBe(plusDays(ent!.end_ex as string, -1));

    // ids-only mode ignores filters and returns only the requested ids.
    const picked = [pendingClientId, sample.id];
    const csvPicked = await ask<{ status: string; rows: { id: string }[] }>(
      'po_client_csv',
      { p_query: q, p_ids: picked },
    );
    expect(csvPicked.status).toBe('ok');
    expect(new Set(csvPicked.rows.map((r) => r.id))).toEqual(new Set(picked));

    // Empty id list and > 10,000 ids refused.
    const emptyRes = await ask<{ status: string }>('po_client_csv', {
      p_query: q,
      p_ids: [],
    });
    expect(emptyRes.status).toBe('invalid_input');

    const tooMany = Array.from({ length: 10001 }, () => randomUUID());
    const overRes = await ask<{ status: string }>('po_client_csv', {
      p_query: q,
      p_ids: tooMany,
    });
    expect(overRes.status).toBe('invalid_input');

    // Audit event 'clients.exported' contains no names, phones, or emails.
    const audits = await db`
      select action, details
      from public.audit_events
      where workspace_id = ${f.wsA.id} and action = 'clients.exported'
      order by occurred_at desc
      limit 2
    `;
    expect(audits.length).toBeGreaterThanOrEqual(2);
    for (const a of audits) {
      const text = JSON.stringify(a.details);
      expect(text).not.toContain(sample.name);
      if (sample.email) expect(text).not.toContain(sample.email);
      if (sample.phone) expect(text).not.toContain(sample.phone);
      expect(Object.keys(a.details as Raw).sort()).toEqual([
        'filters',
        'picked',
        'rows',
        'searched',
      ]);
    }
  });

  it('exports across multiple workspaces without failing audit logging', async () => {
    const multiQuery = dirQuery({
      filters: { workspaceIds: [f.wsA.id, f.wsB.id] },
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 100, cursor: null },
    });
    const csv = await ask<{
      status: string;
      rows: { id: string; ws: string }[];
    }>('po_client_csv', { p_query: multiQuery, p_ids: null });
    expect(csv.status).toBe('ok');
    expect(csv.rows.some((r) => r.ws === f.wsA.id)).toBe(true);
    expect(csv.rows.some((r) => r.ws === f.wsB.id)).toBe(true);
  });
});

describe('9. po_client_rows & po_client_place edge cases', () => {
  it('po_client_rows returns bodyWeight line, freezes, null term for pending client, and rejects >100 ids', async () => {
    const c = await makeClient({ activateAt: 'now' });
    await ask('record_client_measurement', {
      p_workspace_id: f.wsA.id,
      p_client_id: c.clientId,
      p_measurement_type: 'bodyWeight',
      p_value: 76.5,
      p_recorded_on: today,
    });
    await ask('subscription_freeze_operation', {
      request: {
        action: 'apply',
        workspace_id: f.wsA.id,
        client_id: c.clientId,
        subscription_id: c.sid,
        duration_days: 3,
        expected_revision: 0,
        request_key: randomUUID(),
      },
    });

    const res = await ask<{
      status: string;
      rows: {
        id: string;
        term: Term | null;
        ice: [string, number][];
        line: { type: string; points: [string, number][] } | null;
      }[];
    }>('po_client_rows', { p_ids: [c.clientId, pendingClientId] });
    expect(res.status).toBe('ok');
    const activeRow = res.rows.find((r) => r.id === c.clientId)!;
    expect(activeRow.term?.start).toBe(today);
    expect(activeRow.ice).toEqual([[today, 3]]);
    expect(activeRow.line).toMatchObject({
      type: 'bodyWeight',
      points: [[today, 76.5]],
    });

    const pendingRow = res.rows.find((r) => r.id === pendingClientId)!;
    expect(pendingRow.term).toBeNull();
    expect(pendingRow.ice).toEqual([]);

    const over = await ask<{ status: string }>('po_client_rows', {
      p_ids: Array.from({ length: 101 }, () => randomUUID()),
    });
    expect(over.status).toBe('invalid_input');
  });

  it('po_client_place handles null client and out-of-filter client cleanly', async () => {
    const q = dirQuery({
      filters: { workspaceIds: [f.wsA.id], status: ['frozen'] },
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 10, cursor: null },
    });
    const noClient = await ask<{
      status: string;
      total: number;
      position: number | null;
      prev: unknown;
      next: unknown;
    }>('po_client_place', { p_query: q, p_client: null });
    expect(noClient.status).toBe('ok');
    expect(noClient.total).toBeGreaterThanOrEqual(1);
    expect(noClient.position).toBeNull();
    expect(noClient.prev).toBeNull();
    expect(noClient.next).toBeNull();

    // Pending client is not in status=['frozen'].
    const excluded = await ask<{
      status: string;
      total: number;
      position: number | null;
      prev: unknown;
      next: unknown;
    }>('po_client_place', { p_query: q, p_client: pendingClientId });
    expect(excluded.status).toBe('ok');
    expect(excluded.total).toBe(noClient.total);
    expect(excluded.position).toBeNull();
    expect(excluded.prev).toBeNull();
    expect(excluded.next).toBeNull();
  });
});

describe('8. po_client_answers', () => {
  it('returns answers for the client own check-in and nothing for another client assignment id', async () => {
    const c1 = await makeClient({
      activateAt: `${plusDays(today, -7)}T10:00:00+02:00`,
    });
    const c2 = await makeClient({
      activateAt: `${plusDays(today, -7)}T10:00:00+02:00`,
    });

    await db`select app_private.f23_weekly_checkin_run(${today}::date)`;
    const [a1] = await db`
      select id from public.form_assignments
      where workspace_id = ${f.wsA.id} and client_id = ${c1.clientId} and form_id = ${weeklyFormId}
      order by created_at desc limit 1
    `;
    expect(a1).toBeDefined();
    await db`
      insert into public.form_answer_revisions(workspace_id, assignment_id, revision, answer_values)
      values (${f.wsA.id}, ${a1!.id}, 1, ${db.json({ bodyWeight: 82.5, workoutAdherence: 9, dietAdherence: 8 })})
    `;
    await db`
      insert into app_private.form_submissions(workspace_id, assignment_id, revision, submitted_at)
      values (${f.wsA.id}, ${a1!.id}, 1, clock_timestamp())
    `;

    // Own assignment returns answers and form questions.
    const own = await ask<{
      status: string;
      answers: Record<string, { form: string; said: Raw }>;
      forms: Record<string, { questions: unknown[] }>;
    }>('owner_client_answers', {
      p_workspace_id: f.wsA.id,
      p_client_id: c1.clientId,
      p_ids: [a1!.id],
    });
    expect(own.status).toBe('ok');
    expect(own.answers[a1!.id as string]).toBeDefined();
    expect(Object.keys(own.forms)).toHaveLength(1);

    // Another client's assignment id returns nothing.
    const foreign = await ask<{
      status: string;
      answers: Raw;
      forms: Raw;
    }>('owner_client_answers', {
      p_workspace_id: f.wsA.id,
      p_client_id: c2.clientId,
      p_ids: [a1!.id],
    });
    expect(foreign.status).toBe('ok');
    expect(foreign.answers).toEqual({});
    expect(foreign.forms).toEqual({});

    // Empty p_ids refused.
    const empty = await ask<{ status: string }>('owner_client_answers', {
      p_workspace_id: f.wsA.id,
      p_client_id: c1.clientId,
      p_ids: [],
    });
    expect(empty.status).toBe('invalid_input');
  });
});
