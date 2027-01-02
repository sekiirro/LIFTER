import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { SupabaseClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { exportSelectedClients } from '../../lib/client-directory/bulk-export';
import { calculateCairoD03Deadline } from '../../lib/forms/cairo-deadline';
import {
  asUser,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';
import { seedTrainingExercise } from './support/training-day';

vi.mock('server-only', () => ({}));

type V2Payload = {
  status: string;
  clients?: Record<string, unknown>[];
  next_cursor?: string | null;
};

let p: PortalFixture;
let active: PortalClient;
let awaiting: PortalClient;
let expiring: PortalClient;

const query = (patch: Record<string, unknown> = {}) => ({
  search_tokens: [],
  filters: {},
  sort: { field: 'status', direction: 'asc' },
  page: { limit: 50, cursor: null },
  ...patch,
});

async function readDirectory(
  client: SupabaseClient,
  pQuery: Record<string, unknown> = query(),
  workspaceId = p.fixture.wsA.id,
): Promise<V2Payload> {
  const { data, error } = await client.rpc('staff_client_directory_v2', {
    p_workspace_id: workspaceId,
    p_query: pQuery,
  });
  expect(error).toBeNull();
  return data as V2Payload;
}

async function installDirectoryMutation(
  tx: import('postgres').TransactionSql,
  before: string,
  after: string,
) {
  const [functionRow] = await tx`
    select pg_catalog.pg_get_functiondef(
      'public.staff_client_directory_v2(uuid,jsonb)'::regprocedure
    ) as definition`;
  const definition = String(functionRow!.definition);
  const mutant = definition.replace(before, after);
  expect(mutant).not.toBe(definition);
  await tx.unsafe(mutant);
}

beforeAll(async () => {
  p = await portalFixture();
  active = await p.makeClient({ activate: true, label: 'Directory active' });
  awaiting = await p.makeClient({
    activate: false,
    label: 'Directory awaiting',
  });
  expiring = await p.makeClient({
    activate: true,
    label: 'Filter expiring',
  });
  const [dateTarget] = await p.db`
    select s.duration_days,
      ((clock_timestamp() at time zone 'Africa/Cairo')::date + 2)::date as end_day
    from public.subscriptions s where s.id=${expiring.subscriptionId}::uuid`;
  const endDayValue = dateTarget!.end_day;
  const endDay =
    endDayValue instanceof Date
      ? endDayValue.toISOString().slice(0, 10)
      : String(endDayValue);
  const dateAdjustment = await p.fixture.po.client.rpc(
    'record_subscription_date_adjustment',
    {
      request: {
        workspace_id: p.fixture.wsA.id,
        client_id: expiring.clientId,
        subscription_id: expiring.subscriptionId,
        new_service_start_date: new Date(
          new Date(endDay).getTime() -
            Number(dateTarget!.duration_days) * 86400000,
        )
          .toISOString()
          .slice(0, 10),
        new_service_end_exclusive: endDay,
        request_key: randomUUID(),
      },
    },
  );
  expect(dateAdjustment.error).toBeNull();
  expect(dateAdjustment.data).toMatchObject({ status: 'ok' });
});
afterAll(async () => p?.close());

describe('S91 staff directory projection', () => {
  it('matches the live pg_get_functiondef to the superseding migration', async () => {
    // The package they are on today, also after an upgrade, a renewal or a smaller package. The rest is as
    // Superseded by 20270331000300_tp_responsibility_readers.sql (responsibility_windows + windowless fallback).
    const migration = await readFile(
      'supabase/migrations/20270331000300_tp_responsibility_readers.sql',
      'utf8',
    );
    const match = migration.match(
      /create\s+(?:or\s+replace\s+)?function\s+public\.staff_client_directory_v2\s*\([\s\S]*?\)\s*[\s\S]*?\bas\s+(\$[a-z_0-9]*\$)([\s\S]*?)\1\s*;/i,
    );
    expect(match).not.toBeNull();
    const [row] = await p.db`
      select pg_catalog.pg_get_functiondef(
        'public.staff_client_directory_v2(uuid,jsonb)'::regprocedure
      ) as definition`;
    const normalize = (value: string) =>
      value
        .replace(/\r\n/g, '\n')
        .replace(/\bas\s+\$[a-z_0-9]*\$/gi, 'as $$')
        .replace(/\$[a-z_0-9]*\$/gi, () => '$$')
        .replace(/set\s+search_path\s+to\s+''/gi, "set search_path = ''")
        .replace(/set\s+jit\s+to\s+'off'/gi, 'set jit = off')
        .replace(/\s+/g, ' ')
        .replace(/;\s*$/, '')
        .trim()
        .toLowerCase();
    const actualDefinition = normalize(String(row!.definition));
    const expectedDefinition = normalize(match![0]);
    if (actualDefinition !== expectedDefinition) {
      let index = 0;
      while (
        index < actualDefinition.length &&
        actualDefinition[index] === expectedDefinition[index]
      )
        index += 1;
      throw new Error(
        `pg_get_functiondef differs at ${index}: actual="${actualDefinition.slice(index - 80, index + 160)}" expected="${expectedDefinition.slice(index - 80, index + 160)}"`,
      );
    }
  });

  it('returns the frontend DTO identity and lifecycle fields without contact identifiers', async () => {
    const result = await readDirectory(p.fixture.trainerA.client);
    expect(result.status).toBe('ok');
    const row = result.clients!.find(
      (item) => item.clientId === active.clientId,
    );
    expect(row).toMatchObject({
      clientId: active.clientId,
      firstName: expect.anything(),
      lastName: expect.anything(),
      lifecycleState: expect.any(String),
      effectiveExpiry: expect.anything(),
      packageTierRank: expect.anything(),
      purchasedDuration: expect.anything(),
      joinedAt: expect.any(String),
      urgency: expect.stringMatching(/^(HIGH|MID|LOW)$/u),
      pendingActivation: expect.any(Boolean),
    });
    expect(row).toHaveProperty('platformUsername');
    expect(row).toHaveProperty('telegramUsername');
    expect(row).toHaveProperty('urgencyKind');
    expect(row).toHaveProperty('urgencyDueAt');
    expect(row).toHaveProperty('urgencyRemainingSeconds');
    expect(JSON.stringify(row)).not.toContain(active.email);
    expect(JSON.stringify(row)).not.toContain(active.phone);
  });

  it('filters every visible Status badge and Active excludes Expiring', async () => {
    const badgeFilters = [
      'pending-approval',
      'active',
      'expiring',
      'expired',
      'frozen',
      'awaiting_activation',
      'refunded',
      'other',
    ];
    for (const status of badgeFilters) {
      const filtered = await readDirectory(
        p.fixture.trainerA.client,
        query({ filters: { status: [status] } }),
      );
      expect(filtered.status, status).toBe('ok');
    }

    const activeRows = await readDirectory(
      p.fixture.trainerA.client,
      query({ search_tokens: [p.run], filters: { status: ['active'] } }),
    );
    expect(activeRows.clients!.map((row) => row.clientId)).toContain(
      active.clientId,
    );
    expect(activeRows.clients!.map((row) => row.clientId)).not.toContain(
      expiring.clientId,
    );

    const expiringRows = await readDirectory(
      p.fixture.trainerA.client,
      query({ search_tokens: [p.run], filters: { status: ['expiring'] } }),
    );
    expect(expiringRows.clients!.map((row) => row.clientId)).toContain(
      expiring.clientId,
    );
  });

  it('kills a mutant that selects an urgency kind without an active deadline', async () => {
    const baseline = await readDirectory(
      p.fixture.trainerA.client,
      query({ search_tokens: [p.run, 'Directory active'] }),
    );
    const baselineRow = baseline.clients!.find(
      (row) => row.clientId === active.clientId,
    );
    expect(baselineRow).toMatchObject({
      urgencyKind: null,
      urgencyDueAt: null,
      urgencyRemainingSeconds: null,
    });
    let kindMutantSelectedWithoutDeadline = false;
    try {
      await p.db.begin(async (tx) => {
        await installDirectoryMutation(
          tx,
          "'urgencyKind', urgency_kind",
          "'urgencyKind',case when urgency_due_at is null then 'review' else urgency_kind end",
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsA.id}::uuid,${inner.json(query({ search_tokens: [p.run, 'Directory active'] }))}::jsonb) as value`,
        );
        kindMutantSelectedWithoutDeadline =
          (result!.value as V2Payload).clients!.find(
            (row) => row.clientId === active.clientId,
          )?.urgencyKind === 'review';
        throw new Error('S91_T073_KIND_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_T073_KIND_MUTATION_ROLLBACK');
    }
    expect(kindMutantSelectedWithoutDeadline).toBe(true);
    const restored = await readDirectory(
      p.fixture.trainerA.client,
      query({ search_tokens: [p.run, 'Directory active'] }),
    );
    expect(
      restored.clients!.find((row) => row.clientId === active.clientId)
        ?.urgencyKind,
    ).toBeNull();
  });

  it('projects PLAN through first-pair delivery and REVIEW through coach review', async () => {
    const planClient = await p.makeClient({
      activate: true,
      label: 'PLAN urgency lifecycle',
    });
    const workout = await p.createDraft(
      planClient.clientId,
      'workout',
      `${p.run} PLAN workout`,
    );
    const [submission] = await p.db`
      select s.assignment_id, s.submitted_at
      from app_private.form_submissions s
      join public.form_assignments a
        on a.workspace_id=s.workspace_id and a.id=s.assignment_id
      where a.workspace_id=${p.fixture.wsA.id} and a.client_id=${planClient.clientId}
        and a.occurrence_key='initial'
      order by s.submitted_at desc limit 1`;
    expect(submission).toBeDefined();
    const planSla = calculateCairoD03Deadline(
      new Date(submission!.submitted_at as string).toISOString(),
    );
    await p.db`insert into app_private.form_submission_slas(
      workspace_id,assignment_id,rule_id,start_date,day_five_date,deadline_at
    ) values (
      ${p.fixture.wsA.id},${submission!.assignment_id},'cairo-d03-v1',
      ${planSla.startDate},${planSla.dayFiveDate},${planSla.deadlineAt}
    )`;
    const beforeDelivery = await readDirectory(p.fixture.trainerA.client);
    const planRow = beforeDelivery.clients!.find(
      (row) => row.clientId === planClient.clientId,
    );
    expect(planRow?.urgencyKind).toBe('plan');
    expect(Date.parse(String(planRow?.urgencyDueAt))).toBe(
      Date.parse(planSla.deadlineAt),
    );
    await p.publish(workout, 1, 0);
    const nutrition = await p.createDraft(
      planClient.clientId,
      'nutrition',
      `${p.run} PLAN nutrition`,
    );
    await p.publish(nutrition, 1, 0);
    const afterFirstPair = await readDirectory(p.fixture.trainerA.client);
    expect(
      afterFirstPair.clients!.find(
        (row) => row.clientId === planClient.clientId,
      ),
    ).toMatchObject({
      urgencyKind: null,
      urgencyDueAt: null,
      urgencyRemainingSeconds: null,
    });

    const reviewClient = await p.makeClient({
      activate: true,
      label: 'REVIEW urgency lifecycle',
    });
    const reviewDue = await p.db.begin(async (tx) => {
      const [[workspace], [terms], [today]] = await Promise.all([
        tx`select created_by from public.workspaces where id=${p.fixture.wsA.id}`,
        tx`select version from app_private.terms_policy_versions where policy_kind='terms'
          and status='published' order by created_at desc limit 1`,
        tx`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`,
      ]);
      const formId = randomUUID();
      const policyId = randomUUID();
      const assignmentId = randomUUID();
      expect(terms).toBeDefined();
      const termsVersion = String(terms!.version);
      const definition = {
        questions: [{ id: 'q1', sectionId: 'intake', type: 'shortText' }],
      };
      const occurrence = `weekly_checkin:${today!.day}`;
      await tx`insert into public.forms(id,workspace_id,name)
        values(${formId},${p.fixture.wsA.id},'S91 synthetic review')`;
      await tx`insert into public.form_versions(
        workspace_id,form_id,version_number,terms_policy_version,definition,status
      ) values (
        ${p.fixture.wsA.id},${formId},1,${termsVersion},${tx.json(definition)},'published'
      )`;
      await tx`insert into app_private.form_assignment_policies(
        id,workspace_id,form_id,version_number,audience_kind,specific_client_ids,
        trigger_kind,timing,stop_conditions,configured_by
      ) values (
        ${policyId},${p.fixture.wsA.id},${formId},1,'specific_clients',
        array[${reviewClient.clientId}]::uuid[],'weekly_checkin','{}'::jsonb,
        '{"frozen":true,"inactive":true}'::jsonb,${workspace!.created_by}
      )`;
      await tx`insert into app_private.form_assignment_occurrences(
        workspace_id,policy_id,occurrence_key,snapshot_at,audience_client_ids,
        version_number,trigger_kind,created_by
      ) values (
        ${p.fixture.wsA.id},${policyId},${occurrence},clock_timestamp(),
        array[${reviewClient.clientId}]::uuid[],1,'weekly_checkin',${workspace!.created_by}
      )`;
      await tx`insert into public.form_assignments(
        id,workspace_id,client_id,form_id,version_number,terms_policy_version,
        version_snapshot,occurrence_key,audience_snapshot_at,client_deadline_at,
        policy_id,configured_by
      ) values (
        ${assignmentId},${p.fixture.wsA.id},${reviewClient.clientId},${formId},1,
        ${termsVersion},${tx.json(definition)},${occurrence},clock_timestamp(),
        clock_timestamp()+interval '3 days',${policyId},${workspace!.created_by}
      )`;
      await tx`insert into public.form_answer_revisions(
        workspace_id,assignment_id,revision,answer_values
      ) values (${p.fixture.wsA.id},${assignmentId},1,'{"q1":"submitted"}'::jsonb)`;
      await tx`insert into app_private.form_submissions(
        workspace_id,assignment_id,revision,submitted_at
      ) values (${p.fixture.wsA.id},${assignmentId},1,clock_timestamp())`;
      const [row] =
        await tx`select submitted_at from app_private.form_submissions
        where workspace_id=${p.fixture.wsA.id} and assignment_id=${assignmentId}`;
      return {
        assignmentId,
        dueAt: new Date(
          Date.parse(new Date(row!.submitted_at as string).toISOString()) +
            24 * 60 * 60 * 1000,
        ).toISOString(),
      };
    });
    const beforeReview = await readDirectory(p.fixture.trainerA.client);
    expect(
      beforeReview.clients!.find(
        (row) => row.clientId === reviewClient.clientId,
      ),
    ).toMatchObject({ urgencyKind: 'review' });
    const reviewRow = beforeReview.clients!.find(
      (row) => row.clientId === reviewClient.clientId,
    );
    expect(Date.parse(String(reviewRow?.urgencyDueAt))).toBe(
      Date.parse(reviewDue.dueAt),
    );
    await p.db`insert into app_private.workforce_checkin_transitions(
      workspace_id,assignment_id,status,actor_user_id,occurred_at
    ) values (
      ${p.fixture.wsA.id},${reviewDue.assignmentId},'Followed Up',
      ${p.fixture.trainerA.userId},clock_timestamp()
    )`;
    const afterReview = await readDirectory(p.fixture.trainerA.client);
    expect(
      afterReview.clients!.find(
        (row) => row.clientId === reviewClient.clientId,
      ),
    ).toMatchObject({
      urgencyKind: null,
      urgencyDueAt: null,
      urgencyRemainingSeconds: null,
    });
  });

  it('ANDs search tokens across fields and applies category filters server-side', async () => {
    const result = await readDirectory(
      p.fixture.trainerA.client,
      query({
        search_tokens: [p.run, 'Directory'],
        filters: {
          status: ['active', 'awaiting_activation'],
          urgency: ['LOW', 'MID', 'HIGH'],
        },
        sort: { field: 'package', direction: 'desc' },
      }),
    );
    expect(result.status).toBe('ok');
    expect(result.clients!.map((row) => row.clientId).sort()).toEqual(
      [active.clientId, awaiting.clientId].sort(),
    );
    expect(result.clients!.every((row) => row.urgency !== 'invalid')).toBe(
      true,
    );
  });

  it('kills all four T068 projection mutants transactionally', async () => {
    // Querying workspace B as its own trainer must never include workspace A
    // rows. Removing the source scope makes the synthetic active client leak.
    const workspaceBQuery = query({
      search_tokens: [p.run, 'Directory active'],
      page: { limit: 100, cursor: null },
    });
    expect(
      (
        await readDirectory(
          p.fixture.trainerB.client,
          workspaceBQuery,
          p.fixture.wsB.id,
        )
      ).clients,
    ).toEqual([]);
    let scopeMutantExposedForeignClient = false;
    try {
      await p.db.begin(async (tx) => {
        const [baseline] = await asUser(
          tx,
          p.fixture.trainerB.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsB.id}::uuid,${inner.json(workspaceBQuery)}::jsonb) as value`,
        );
        expect((baseline!.value as V2Payload).status).toBe('ok');
        await installDirectoryMutation(
          tx,
          'where c.workspace_id = p_workspace_id',
          'where true',
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerB.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsB.id}::uuid,${inner.json(workspaceBQuery)}::jsonb) as value`,
        );
        const payload = result!.value as V2Payload;
        expect(payload.status).toBe('ok');
        scopeMutantExposedForeignClient = payload.clients!.some(
          (row) => row.clientId === active.clientId,
        );
        throw new Error('S91_T068_SCOPE_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_T068_SCOPE_MUTATION_ROLLBACK');
    }
    expect(scopeMutantExposedForeignClient).toBe(true);
    expect(
      (
        await readDirectory(
          p.fixture.trainerB.client,
          workspaceBQuery,
          p.fixture.wsB.id,
        )
      ).clients,
    ).toEqual([]);

    // Pending activation must stay LOW even if the projection is mutated to
    // falsely report HIGH urgency.
    const pendingResult = await readDirectory(
      p.fixture.trainerA.client,
      query({ search_tokens: [p.run, 'Directory awaiting'] }),
    );
    expect(
      pendingResult.clients!.find((row) => row.clientId === awaiting.clientId)
        ?.urgency,
    ).toBe('LOW');
    let falsePendingUrgency = false;
    try {
      await p.db.begin(async (tx) => {
        await installDirectoryMutation(
          tx,
          "case when source.pending_activation then 'LOW'",
          "case when source.pending_activation then 'HIGH'",
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsA.id}::uuid,${inner.json(query({ search_tokens: [p.run, 'Directory awaiting'] }))}::jsonb) as value`,
        );
        falsePendingUrgency =
          (result!.value as V2Payload).clients!.find(
            (row) => row.clientId === awaiting.clientId,
          )?.urgency === 'HIGH';
        throw new Error('S91_T068_URGENCY_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe(
        'S91_T068_URGENCY_MUTATION_ROLLBACK',
      );
    }
    expect(falsePendingUrgency).toBe(true);

    // Status keys sort active before awaiting_activation in ascending order.
    const expectedAscending = await readDirectory(
      p.fixture.trainerA.client,
      query({
        search_tokens: [p.run, 'Directory'],
        sort: { field: 'status', direction: 'asc' },
      }),
    );
    expect(expectedAscending.clients!.map((row) => row.clientId)).toEqual([
      active.clientId,
      awaiting.clientId,
    ]);
    let wrongSortDirection = false;
    try {
      await p.db.begin(async (tx) => {
        await installDirectoryMutation(
          tx,
          "case when sort_direction = 'asc' then sort_key end asc",
          "case when sort_direction = 'asc' then sort_key end desc",
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsA.id}::uuid,${inner.json(query({ search_tokens: [p.run, 'Directory'], sort: { field: 'status', direction: 'asc' } }))}::jsonb) as value`,
        );
        wrongSortDirection =
          (result!.value as V2Payload)
            .clients!.map((row) => row.clientId)
            .join(',') !== [active.clientId, awaiting.clientId].join(',');
        throw new Error('S91_T068_SORT_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_T068_SORT_MUTATION_ROLLBACK');
    }
    expect(wrongSortDirection).toBe(true);

    // A missing token must exclude the row. The OR mutant accepts it because
    // one of the two tokens still matches the name.
    const strictTokens = query({
      search_tokens: [p.run, 'T068-never-matches'],
    });
    expect(
      (await readDirectory(p.fixture.trainerA.client, strictTokens)).clients,
    ).toEqual([]);
    let tokenOrReturnedRows = false;
    try {
      await p.db.begin(async (tx) => {
        await installDirectoryMutation(
          tx,
          `and (cardinality(words) = 0 or not exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) = 0))`,
          `and (cardinality(words) = 0 or exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) > 0
          or position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) > 0
          or position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) > 0))`,
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.staff_client_directory_v2(${p.fixture.wsA.id}::uuid,${inner.json(strictTokens)}::jsonb) as value`,
        );
        tokenOrReturnedRows = (result!.value as V2Payload).clients!.some(
          (row) => row.clientId === active.clientId,
        );
        throw new Error('S91_T068_TOKEN_OR_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe(
        'S91_T068_TOKEN_OR_MUTATION_ROLLBACK',
      );
    }
    expect(tokenOrReturnedRows).toBe(true);
  });

  it('denies a client principal at the database wall', async () => {
    await expect(
      p.db.begin((tx) =>
        asUser(
          tx,
          active.authUserId,
          async (inner) =>
            inner`select public.staff_client_directory_v2(${p.fixture.wsA.id}::uuid, ${JSON.stringify(query())}::jsonb) as value`,
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('restricts table preferences to the owning signed-in user', async () => {
    await p.db.begin(async (tx) => {
      await asUser(tx, p.fixture.trainerA.userId, async (inner) => {
        await inner`insert into public.client_table_preferences(workspace_id,user_id,table_key,preferences)
          values(${p.fixture.wsA.id},${p.fixture.trainerA.userId},'clients','{"columns":[]}'::jsonb)`;
        const [own] =
          await inner`select count(*)::int as count from public.client_table_preferences
          where workspace_id=${p.fixture.wsA.id} and user_id=${p.fixture.trainerA.userId}`;
        expect(own!.count).toBe(1);
      });
      await asUser(tx, p.fixture.woA.userId, async (inner) => {
        const [other] =
          await inner`select count(*)::int as count from public.client_table_preferences
          where workspace_id=${p.fixture.wsA.id} and user_id=${p.fixture.trainerA.userId}`;
        expect(other!.count).toBe(0);
        const updated = (
          await inner`update public.client_table_preferences set preferences='{}'::jsonb
          where workspace_id=${p.fixture.wsA.id} and user_id=${p.fixture.trainerA.userId}`
        ).length;
        expect(updated).toBe(0);
      });
      await tx`insert into public.client_table_preferences(workspace_id,user_id,table_key,preferences)
        values(${p.fixture.wsB.id},${p.fixture.trainerA.userId},'clients','{"columns":[]}'::jsonb)`;
      await asUser(tx, p.fixture.trainerA.userId, async (inner) => {
        const [foreignWorkspace] = await inner`
          select count(*)::int as count from public.client_table_preferences
          where workspace_id=${p.fixture.wsB.id} and user_id=${p.fixture.trainerA.userId}`;
        expect(foreignWorkspace!.count).toBe(0);
        const updated = await inner`
          update public.client_table_preferences set preferences='{}'::jsonb
          where workspace_id=${p.fixture.wsB.id} and user_id=${p.fixture.trainerA.userId}`;
        expect(updated.length).toBe(0);
      });
    });
  });

  it('kills removal of table preference owner and workspace RLS predicates transactionally', async () => {
    let ownerPolicyLeak = false;
    try {
      await p.db.begin(async (tx) => {
        await tx`insert into public.client_table_preferences(workspace_id,user_id,table_key,preferences)
          values(${p.fixture.wsA.id},${p.fixture.trainerA.userId},'mutation_owner','{"columns":[]}'::jsonb)`;
        await tx`drop policy client_table_preferences_read_own on public.client_table_preferences`;
        await tx`create policy client_table_preferences_read_own on public.client_table_preferences
          for select to authenticated using (
            app_private.has_workspace_access(workspace_id,'coaching_work')
          )`;
        const [row] = await asUser(
          tx,
          p.fixture.woA.userId,
          (inner) => inner`
          select count(*)::int as count from public.client_table_preferences
          where workspace_id=${p.fixture.wsA.id}
            and user_id=${p.fixture.trainerA.userId} and table_key='mutation_owner'`,
        );
        ownerPolicyLeak = row!.count === 1;
        throw new Error('S91_PREFERENCES_OWNER_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe(
        'S91_PREFERENCES_OWNER_MUTATION_ROLLBACK',
      );
    }
    expect(ownerPolicyLeak).toBe(true);

    let workspacePolicyLeak = false;
    try {
      await p.db.begin(async (tx) => {
        await tx`insert into public.client_table_preferences(workspace_id,user_id,table_key,preferences)
          values(${p.fixture.wsB.id},${p.fixture.trainerA.userId},'mutation_workspace','{"columns":[]}'::jsonb)`;
        await tx`drop policy client_table_preferences_read_own on public.client_table_preferences`;
        await tx`create policy client_table_preferences_read_own on public.client_table_preferences
          for select to authenticated using (user_id=auth.uid())`;
        const [row] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select count(*)::int as count from public.client_table_preferences
          where workspace_id=${p.fixture.wsB.id}
            and user_id=${p.fixture.trainerA.userId} and table_key='mutation_workspace'`,
        );
        workspacePolicyLeak = row!.count === 1;
        throw new Error('S91_PREFERENCES_WORKSPACE_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe(
        'S91_PREFERENCES_WORKSPACE_MUTATION_ROLLBACK',
      );
    }
    expect(workspacePolicyLeak).toBe(true);
  });

  it('kills removal of the per-client bulk-export authorization guard transactionally', async () => {
    await expect(
      p.db.begin((tx) =>
        asUser(
          tx,
          active.authUserId,
          (inner) => inner`
          select public.staff_authorized_export_client_ids(
            ${p.fixture.wsA.id}::uuid, array[${active.clientId}::uuid]
          ) as ids`,
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    let mutationExposedId = false;
    try {
      await p.db.begin(async (tx) => {
        const [functionRow] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.staff_authorized_export_client_ids(uuid,uuid[])'::regprocedure
          ) as definition`;
        const definition = String(functionRow!.definition);
        const guard =
          /if auth\.uid\(\) is null[\s\S]*?then\s+raise exception 'not_permitted' using errcode='42501';\s+end if;/;
        const mutant = definition.replace(
          guard,
          "if false then raise exception 'not_permitted' using errcode='42501'; end if;",
        );
        expect(mutant).not.toBe(definition);
        await tx.unsafe(mutant);
        const [result] = await asUser(
          tx,
          active.authUserId,
          (inner) => inner`
          select public.staff_authorized_export_client_ids(
            ${p.fixture.wsA.id}::uuid, array[${active.clientId}::uuid]
          ) as ids`,
        );
        mutationExposedId = (result!.ids as string[]).includes(active.clientId);
        throw new Error('S91_A5_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_A5_MUTATION_ROLLBACK');
    }
    expect(mutationExposedId).toBe(true);
  });

  it('returns a cursor and accepts it for the next deterministic page', async () => {
    const first = await readDirectory(
      p.fixture.trainerA.client,
      query({
        page: { limit: 1, cursor: null },
      }),
    );
    expect(first.next_cursor).toEqual(expect.any(String));
    const second = await readDirectory(
      p.fixture.trainerA.client,
      query({
        page: { limit: 1, cursor: first.next_cursor },
      }),
    );
    expect(second.status).toBe('ok');
    expect(second.clients).toHaveLength(1);
    expect(second.clients![0]!.clientId).not.toBe(first.clients![0]!.clientId);
  });

  it('exports the current published revision and reports a selected client with no revision', async () => {
    await seedTrainingExercise(p.db, p.fixture.po.userId);
    const planId = await p.createDraft(
      active.clientId,
      'workout',
      'Bulk current revision',
    );
    await p.publish(planId, 1, 0);
    const auditCountBefore = await p.db`
      select count(*)::int as count from public.audit_events
      where actor_user_id=${p.fixture.trainerA.userId} and action='plan.workout_export'`;
    const unknownClientId = randomUUID();
    const result = await exportSelectedClients(
      p.fixture.trainerA.client,
      {
        userId: p.fixture.trainerA.userId,
        role: 'trainer',
        activeWorkspaceIds: [p.fixture.wsA.id],
      },
      {
        workspaceId: p.fixture.wsA.id,
        clientIds: [active.clientId, awaiting.clientId, unknownClientId],
        kind: 'workout',
        format: 'both',
        locale: 'en',
      },
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.results).toHaveLength(3);
    const published = result.results.find(
      (row) => row.clientId === active.clientId,
    )!;
    expect(published.outcome).toBe('success');
    expect(published.printTabUrl).toContain('/workouts/print?revision=');
    expect(published.excelDownloadHandle?.contentBase64.length).toBeGreaterThan(
      0,
    );
    expect(
      result.results.find((row) => row.clientId === awaiting.clientId)?.outcome,
    ).toBe('no_published_revision');
    expect(
      result.results.find((row) => row.clientId === unknownClientId)?.outcome,
    ).toBe('denied');
    const deniedAudits = await p.db`
      select details from public.audit_events
      where actor_user_id=${p.fixture.trainerA.userId}
        and action='plan.workout_export' and details->>'outcome'='denied'
      order by id desc limit 2`;
    expect(
      deniedAudits.map((row) => (row.details as { format: string }).format),
    ).toEqual(['excel', 'pdf']);
    expect(
      deniedAudits.every(
        (row) => (row.details as { reason: string }).reason === 'not_found',
      ),
    ).toBe(true);
    const exportAudits = await p.db`
      select details from public.audit_events
      where actor_user_id=${p.fixture.trainerA.userId} and action='plan.workout_export'
      order by id`;
    const newAudits = exportAudits.slice(auditCountBefore[0]!.count);
    expect(newAudits).toHaveLength(6);
    expect(
      newAudits.filter(
        (row) => (row.details as { outcome: string }).outcome === 'success',
      ),
    ).toHaveLength(2);
    expect(
      newAudits.filter(
        (row) => (row.details as { outcome: string }).outcome === 'denied',
      ),
    ).toHaveLength(4);
  });

  it('exports the current published nutrition revision and audits missing revisions', async () => {
    const planId = await p.createDraft(
      active.clientId,
      'nutrition',
      'Bulk nutrition revision',
    );
    await p.publish(planId, 1, 0);
    const result = await exportSelectedClients(
      p.fixture.trainerA.client,
      {
        userId: p.fixture.trainerA.userId,
        role: 'trainer',
        activeWorkspaceIds: [p.fixture.wsA.id],
      },
      {
        workspaceId: p.fixture.wsA.id,
        clientIds: [active.clientId, awaiting.clientId],
        kind: 'nutrition',
        format: 'both',
        locale: 'en',
      },
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.results).toHaveLength(2);
    const success = result.results.find(
      (row) => row.clientId === active.clientId,
    )!;
    expect(success.outcome).toBe('success');
    expect(success.printTabUrl).toContain('/nutrition/print?');
    expect(success.excelDownloadHandle?.contentBase64.length).toBeGreaterThan(
      0,
    );
    expect(
      result.results.find((row) => row.clientId === awaiting.clientId)?.outcome,
    ).toBe('no_published_revision');
    const audit = await p.db`
      select details from public.audit_events
      where actor_user_id=${p.fixture.trainerA.userId}
        and action='plan.nutrition_export'
      order by id desc limit 4`;
    expect(audit).toHaveLength(4);
    expect(
      audit.filter(
        (row) => (row.details as { outcome: string }).outcome === 'success',
      ),
    ).toHaveLength(2);
    expect(
      audit.filter(
        (row) => (row.details as { outcome: string }).outcome === 'denied',
      ),
    ).toHaveLength(2);
  });

  it('previews CSV identity and package conflicts without writes and denies Trainers', async () => {
    const email = `preview-${p.run.slice(-8).toLowerCase()}@example.test`;
    const username = `preview${p.run
      .slice(-6)
      .toLowerCase()
      .replace(/[^a-z0-9]/gu, 'a')}`;
    const row = {
      row_number: 2,
      package_version_id: p.fixture.p.versionId,
      email,
      phone: '+12025550101',
      username,
      telegram_username: '',
      installments: null,
    };
    const before =
      await p.db`select count(*)::int as count from public.clients where email_normalized=${email}`;
    const preview = await p.db.begin((tx) =>
      asUser(
        tx,
        p.fixture.po.userId,
        (inner) => inner`
      select public.preview_manual_client_import(${p.fixture.wsA.id}::uuid, ${p.db.json([row])}) as value
    `,
      ),
    );
    /* As text, so that a report says which error it was: the phone numbers here lie outside those that add-people-server.test.ts draws at random (0110 to 0198). */
    expect(JSON.stringify([row, preview[0]?.value])).toBe(
      JSON.stringify([
        row,
        { rows: [{ errors: [], row_number: 2 }], status: 'ok' },
      ]),
    );
    const after =
      await p.db`select count(*)::int as count from public.clients where email_normalized=${email}`;
    expect(after[0]?.count).toBe(before[0]?.count);

    const duplicate = await p.db.begin((tx) =>
      asUser(
        tx,
        p.fixture.po.userId,
        (inner) => inner`
      select public.preview_manual_client_import(${p.fixture.wsA.id}::uuid, ${p.db.json([row, { ...row, row_number: 3 }])}) as value
    `,
      ),
    );
    expect(JSON.stringify(duplicate[0]?.value)).toContain('duplicate_in_file');

    const conflicts = await p.fixture.po.client.rpc(
      'preview_manual_client_import',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_rows: [
          {
            ...row,
            row_number: 4,
            package_version_id: randomUUID(),
            email: `package-${p.run.slice(-6).toLowerCase()}@example.test`,
            phone: '+12025550102',
            username: `package${p.run
              .slice(-6)
              .toLowerCase()
              .replace(/[^a-z0-9]/gu, 'a')}`,
          },
          {
            ...row,
            row_number: 5,
            email: active.email,
            phone: active.phone,
          },
        ],
      },
    );
    expect(conflicts.error).toBeNull();
    expect(conflicts.data, JSON.stringify(conflicts.data)).toMatchObject({
      status: 'ok',
      rows: [
        { row_number: 4, errors: ['packageVersionId:unavailable'] },
        {
          row_number: 5,
          errors: expect.arrayContaining([
            'email:duplicate',
            'phone:duplicate',
          ]),
        },
      ],
    });

    await expect(
      p.db.begin((tx) =>
        asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
      select public.preview_manual_client_import(${p.fixture.wsA.id}::uuid, ${p.db.json([row])}) as value
    `,
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('kills removal of the CSV preview role and workspace guard transactionally', async () => {
    const row = {
      row_number: 2,
      package_version_id: p.fixture.p.versionId,
      email: `mutation-${p.run.slice(-8).toLowerCase()}@example.test`,
      phone: '+12025550103',
      username: `mutation${p.run
        .slice(-6)
        .toLowerCase()
        .replace(/[^a-z0-9]/gu, 'a')}`,
      telegram_username: '',
      installments: null,
    };
    let mutationAllowedTrainer = false;
    try {
      await p.db.begin(async (tx) => {
        const [functionRow] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.preview_manual_client_import(uuid,jsonb)'::regprocedure
          ) as definition`;
        const definition = String(functionRow!.definition);
        const guard =
          /if actor is null or actor_role not in \('platform_owner','workspace_owner'\)[\s\S]*?then\s+raise exception 'not_permitted' using errcode='42501';\s+end if;/;
        const mutant = definition.replace(
          guard,
          "if false then raise exception 'not_permitted' using errcode='42501'; end if;",
        );
        expect(mutant).not.toBe(definition);
        await tx.unsafe(mutant);
        await tx.unsafe(
          `create or replace function app_private.f12_actor_allowed(ws uuid,cap text,po_only boolean) returns boolean language sql volatile security definer set search_path='' as $$ select true $$`,
        );
        await tx.unsafe(
          `create or replace function app_private.has_workspace_access(ws uuid,cap text default null) returns boolean language sql volatile security definer set search_path='' as $$ select true $$`,
        );
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.preview_manual_client_import(
            ${p.fixture.wsA.id}::uuid, ${tx.json([row])}
          ) as value`,
        );
        mutationAllowedTrainer =
          (result!.value as { status: string }).status === 'ok';
        throw new Error('S91_A6_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_A6_MUTATION_ROLLBACK');
    }
    expect(mutationAllowedTrainer).toBe(true);
  });

  it('kills removal of the PO-only reassignment RPC guard transactionally', async () => {
    const baseline = await p.fixture.trainerA.client.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_client_id: active.clientId,
        p_trainer_user_id: p.fixture.trainerA.userId,
      },
    );
    expect(baseline.data).toMatchObject({ status: 'not_permitted' });

    let mutationAssigned = false;
    try {
      await p.db.begin(async (tx) => {
        const [functionRow] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.assign_client_responsible_trainer(uuid,uuid,uuid)'::regprocedure
          ) as definition`;
        const definition = String(functionRow!.definition);
        const guard =
          /if actor is null or not app_private\.has_workspace_access\(p_workspace_id, 'manage_staff_access'\) then\s+return jsonb_build_object\('status', 'not_permitted'\);\s+end if;/;
        let mutant = definition.replace(
          guard,
          "if actor is null then return jsonb_build_object('status', 'not_permitted'); end if;",
        );
        const repeatGuard =
          /if not found or not app_private\.has_workspace_access\(p_workspace_id, 'manage_staff_access'\) then\s+return jsonb_build_object\('status', 'not_permitted'\);\s+end if;/;
        mutant = mutant.replace(
          repeatGuard,
          "if not found then return jsonb_build_object('status', 'not_permitted'); end if;",
        );
        expect(mutant).not.toBe(definition);
        await tx.unsafe(mutant);
        const [result] = await asUser(
          tx,
          p.fixture.trainerA.userId,
          (inner) => inner`
          select public.assign_client_responsible_trainer(
            ${p.fixture.wsA.id}::uuid, ${active.clientId}::uuid,
            ${p.fixture.trainerA.userId}::uuid
          ) as value`,
        );
        mutationAssigned =
          (result!.value as { status: string }).status === 'ok';
        throw new Error('S91_A7_MUTATION_ROLLBACK');
      });
    } catch (error) {
      expect((error as Error).message).toBe('S91_A7_MUTATION_ROLLBACK');
    }
    expect(mutationAssigned).toBe(true);
  });
});
