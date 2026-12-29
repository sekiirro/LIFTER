import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import type { Context } from './registration-approval-operations-fixture';
import { clientContext } from './registration-approval-operations-fixture';
import { sql } from './harness';

const db = sql();
let f: Context;

beforeAll(async () => {
  f = await clientContext();
});
afterAll(() => db.end());

const fields = (email: string) => ({
  name: 'Manual Client Three',
  date_of_birth: '1990-04-12',
  username: `manual_${email.slice(0, email.indexOf('@')).replaceAll('-', '_').slice(0, 12)}`,
  telegram_username: '',
  email,
  phone: `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`,
  password: 'Manual9!SyntheticPassword',
});

describe('T065 manual client creation RED', () => {
  it.each(['po', 'woA'] as const)(
    '%s creates a pending client with an immutable F10 installment snapshot',
    async (role) => {
      const email = `manual-${role}-${randomUUID()}@example.test`;
      const signup = fields(email);
      const input = {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        fields: signup,
        installments: [
          { seq: 1, amount_minor: '400', due_offset_days: 0 },
          { seq: 2, amount_minor: '800', due_offset_days: 30 },
        ],
      };
      const result = await f.actors[role].client.rpc('manual_client_create', {
        request: input,
      });
      expect(result.error).toBeNull();
      expect(result.data).toMatchObject({ status: 'ok' });
      const id = (result.data as { client_id: string }).client_id;
      const [client] = await db`
        select c.approval_state,c.registration_link_id,c.package_version_id,
          c.name,c.date_of_birth::text,c.username_normalized,c.telegram_username,
          c.email_normalized,c.phone_e164,
          m.price_minor::text,m.currency,
          (select count(*)::int from app_private.manual_client_installments i
            where i.workspace_id=m.workspace_id and i.client_id=m.client_id) as installment_count
        from public.clients c
        join app_private.manual_client_terms m
          on m.workspace_id=c.workspace_id and m.client_id=c.id
        where c.workspace_id=${f.wsA.id} and c.id=${id}`;
      expect(client).toMatchObject({
        approval_state: 'pending-approval',
        registration_link_id: null,
        package_version_id: f.p.versionId,
        name: signup.name,
        date_of_birth: signup.date_of_birth,
        username_normalized: signup.username.toLowerCase(),
        telegram_username: null,
        email_normalized: email.toLowerCase(),
        phone_e164: signup.phone,
        price_minor: '1200',
        currency: 'USD',
        installment_count: 2,
      });

      const queue = await f.po.client.rpc('registration_approval_queue', {
        workspace_id: f.wsA.id,
        status_filter: 'pending-approval',
        cursor_id: null,
        page_size: 100,
      });
      expect(queue.error).toBeNull();
      const queueItems = (
        queue.data as { items: Array<Record<string, unknown>> }
      ).items;
      expect(queueItems.find((item) => item.client_id === id)).toMatchObject({
        price_minor: '1200',
        currency: 'USD',
      });

      const review = await f.po.client.rpc('registration_approval_review', {
        workspace_id: f.wsA.id,
        client_id: id,
      });
      expect(review.error).toBeNull();
      expect(review.data).toMatchObject({
        status: 'ok',
        item: {
          installments: [
            {
              seq: 1,
              amount_minor: '400',
              currency: 'USD',
              issued_day_offset: 0,
            },
            {
              seq: 2,
              amount_minor: '800',
              currency: 'USD',
              issued_day_offset: 30,
            },
          ],
        },
      });
    },
  );

  it.each(['trainerA', 'salesA'] as const)(
    '%s cannot create a manual client or leave partial rows',
    async (role) => {
      const result = await f.actors[role].client.rpc('manual_client_create', {
        request: {
          workspace_id: f.wsA.id,
          package_version_id: f.p.versionId,
          fields: fields(`denied-${role}-${randomUUID()}@example.test`),
          installments: null,
        },
      });
      expect(result.error).toBeNull();
      expect(result.data).toMatchObject({ status: 'not_permitted' });
    },
  );

  it('three rows of an import, sent together, are three clients with one drawing each', async () => {
    const made = await Promise.all(
      [1, 2, 3].map((n) =>
        f.actors.woA.client.rpc('manual_client_create', {
          request: {
            workspace_id: f.wsA.id,
            package_version_id: f.p.versionId,
            fields: fields(`import-${n}-${randomUUID()}@example.test`),
            installments: null,
          },
        }),
      ),
    );
    const ids = made.map((x) => (x.data as { client_id: string }).client_id);
    const drawings = await db`
      select client_id, preset = any(app_private.client_avatar_defaults()) as given, chosen_at
      from app_private.client_avatars where client_id = any(${ids}::uuid[])`;
    expect(drawings.map((d) => d.client_id).sort()).toEqual([...ids].sort());
    expect(drawings.every((d) => d.given && d.chosen_at === null)).toBe(true);
  });

  it('does not let a Workspace Owner create a client in another workspace or anonymous callers create one', async () => {
    const foreign = await f.actors.woA.client.rpc('manual_client_create', {
      request: {
        workspace_id: f.wsB.id,
        package_version_id: f.p.versionId,
        fields: fields(`foreign-${randomUUID()}@example.test`),
        installments: null,
      },
    });
    expect(foreign.error).toBeNull();
    expect(foreign.data).toMatchObject({ status: 'not_permitted' });

    const anonymous = await f.actors.anon.client.rpc('manual_client_create', {
      request: {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        fields: fields(`anonymous-${randomUUID()}@example.test`),
        installments: null,
      },
    });
    expect(anonymous.error || anonymous.data).toBeTruthy();
    if (!anonymous.error)
      expect(anonymous.data).toMatchObject({ status: 'not_permitted' });
  });

  it('rejects an installment schedule that does not total the selected package and writes nothing', async () => {
    const email = `bad-schedule-${randomUUID()}@example.test`;
    const request = {
      workspace_id: f.wsA.id,
      package_version_id: f.p.versionId,
      fields: fields(email),
      installments: [
        { seq: 1, amount_minor: '400', due_offset_days: 0 },
        { seq: 2, amount_minor: '799', due_offset_days: 30 },
      ],
    };
    const result = await f.po.client.rpc('manual_client_create', { request });
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'invalid_input' });
    const [rows] = await db`
      select
        (select count(*)::int from auth.users where email=${email.toLowerCase()}) as users,
        (select count(*)::int from public.clients where email_normalized=${email.toLowerCase()}) as clients,
        (select count(*)::int from app_private.manual_client_terms m
          join public.clients c on c.workspace_id=m.workspace_id and c.id=m.client_id
          where c.email_normalized=${email.toLowerCase()}) as terms`;
    expect(rows?.users).toBe(0);
    expect(rows?.clients).toBe(0);
  });

  it('supports the single-payment terms path when no installment schedule is supplied', async () => {
    const created = await f.po.client.rpc('manual_client_create', {
      request: {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        fields: fields(`single-payment-${randomUUID()}@example.test`),
        installments: null,
      },
    });
    expect(created.error).toBeNull();
    expect(created.data).toMatchObject({ status: 'ok' });
    const clientId = (created.data as { client_id: string }).client_id;
    const approved = await f.po.client.rpc('registration_approve', {
      request: {
        workspace_id: f.wsA.id,
        client_id: clientId,
        request_key: randomUUID(),
        expected_state: 'pending-approval',
        expected_installment_seq: 1,
        expected_amount_minor: '1200',
        currency: 'USD',
        collected_on: '1900-01-01',
        payment_confirmed: true,
      },
    });
    expect(approved.error).toBeNull();
    expect(approved.data).toMatchObject({ status: 'ok' });
    const [obligation] = await db`
      select i.amount_minor::text,i.source_kind,
        (select count(*)::int from public.subscription_activations a
          where a.workspace_id=i.workspace_id and a.subscription_id=i.subscription_id) as activations
      from public.subscription_installments i
      join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
      where s.workspace_id=${f.wsA.id} and s.client_id=${clientId}`;
    expect(obligation).toEqual({
      amount_minor: '1200',
      source_kind: 'single_payment',
      activations: 0,
    });
  });

  it('approves a manual client only with the exact confirmed first installment', async () => {
    const created = await f.po.client.rpc('manual_client_create', {
      request: {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        fields: fields(`approval-${randomUUID()}@example.test`),
        installments: [
          { seq: 1, amount_minor: '400', due_offset_days: 0 },
          { seq: 2, amount_minor: '800', due_offset_days: 30 },
        ],
      },
    });
    expect(created.data).toMatchObject({ status: 'ok' });
    const clientId = (created.data as { client_id: string }).client_id;
    const [pending] = await db`
      select c.approval_state,
        (select count(*)::int from public.subscriptions s where s.workspace_id=c.workspace_id and s.client_id=c.id) as subscriptions
      from public.clients c where c.workspace_id=${f.wsA.id} and c.id=${clientId}`;
    expect(pending).toEqual({
      approval_state: 'pending-approval',
      subscriptions: 0,
    });
    const approved = await f.po.client.rpc('registration_approve', {
      request: {
        workspace_id: f.wsA.id,
        client_id: clientId,
        request_key: randomUUID(),
        expected_state: 'pending-approval',
        expected_installment_seq: 1,
        expected_amount_minor: '400',
        currency: 'USD',
        collected_on: '1900-01-01',
        payment_confirmed: true,
      },
    });
    expect(approved.error).toBeNull();
    expect(approved.data).toMatchObject({ status: 'ok' });
    const [state] = await db`
      select c.approval_state,s.registration_link_id,s.price_minor::text,s.currency,
        (select count(*)::int from public.subscription_installments i where i.workspace_id=s.workspace_id and i.subscription_id=s.id) as installments,
        (select e.amount_minor::text from public.payment_events e where e.workspace_id=s.workspace_id and e.subscription_id=s.id and e.kind='collection') as first_payment,
        (select count(*)::int from public.subscription_activations a where a.workspace_id=s.workspace_id and a.subscription_id=s.id) as activations
      from public.clients c join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
      where c.workspace_id=${f.wsA.id} and c.id=${clientId}`;
    expect(state).toEqual({
      approval_state: 'approved',
      registration_link_id: null,
      price_minor: '1200',
      currency: 'USD',
      installments: 2,
      first_payment: '400',
      activations: 0,
    });
  });

  it('denies a Workspace Owner after its workspace membership is revoked', async () => {
    await db`
      update public.workspace_memberships
      set revoked_at=clock_timestamp(), revoked_by=${f.po.userId}
      where workspace_id=${f.wsA.id} and user_id=${f.actors.woA.userId}
        and revoked_at is null`;
    const email = `revoked-wo-${randomUUID()}@example.test`;
    const result = await f.actors.woA.client.rpc('manual_client_create', {
      request: {
        workspace_id: f.wsA.id,
        package_version_id: f.p.versionId,
        fields: fields(email),
        installments: null,
      },
    });
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ status: 'not_permitted' });
    const [rows] = await db`
      select
        (select count(*)::int from auth.users where email=${email.toLowerCase()}) as users,
        (select count(*)::int from public.clients where email_normalized=${email.toLowerCase()}) as clients`;
    expect(rows).toEqual({ users: 0, clients: 0 });
  });

  it('kills a mutant that removes the PO/WO role guard', async () => {
    let mutationKilled = false;
    const rollback = 'C10_AUTH_MUTANT_SURVIVED';
    try {
      await db.begin(async (tx) => {
        const [rpc] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.manual_client_create(jsonb)'::regprocedure
          ) as definition`;
        const [guard] = await tx`
          select pg_catalog.pg_get_functiondef(
            'app_private.guard_client_signup_insert()'::regprocedure
          ) as definition`;
        const rpcDefinition = String(rpc!.definition);
        const rolePattern =
          /if role not in \('platform_owner'\s*,\s*'workspace_owner'\) then\s+return '\{"status":"not_permitted"\}'::jsonb;\s+end if;/g;
        const roleCount = [...rpcDefinition.matchAll(rolePattern)].length;
        expect(roleCount).toBe(2);
        const rpcMutant = rpcDefinition.replace(
          rolePattern,
          'if false then return \'{"status":"not_permitted"}\'::jsonb; end if;',
        );
        const guardDefinition = String(guard!.definition);
        const rolePredicate =
          /or app_private\.current_staff_role\(\) not in \('platform_owner',\s*'workspace_owner'\)/;
        const triggerMutant = guardDefinition.replace(
          rolePredicate,
          'or false',
        );
        expect(rpcMutant).not.toBe(rpcDefinition);
        expect(triggerMutant).not.toBe(guardDefinition);
        await tx.unsafe(rpcMutant);
        await tx.unsafe(triggerMutant);
        await tx.unsafe(
          `create or replace function app_private.f12_actor_allowed(ws uuid,cap text,po_only boolean) returns boolean language sql volatile security definer set search_path='' as $$ select true $$`,
        );
        await tx.unsafe(
          `create or replace function app_private.has_workspace_access(ws uuid,cap text default null) returns boolean language sql stable security definer set search_path='' as $$ select true $$`,
        );
        await tx`select set_config('role', 'authenticated', true)`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.actors.trainerA.userId, role: 'authenticated' })}, true)`;
        const request = {
          workspace_id: f.wsA.id,
          package_version_id: f.p.versionId,
          fields: fields(`manual-po-${randomUUID()}@example.test`),
          installments: null,
        };
        const [result] = await tx`
          select public.manual_client_create(${tx.json(request)}) as result`;
        if ((result!.result as { status: string }).status === 'ok')
          throw new Error(rollback);
        throw new Error(
          `C10_AUTH_MUTATION_NOT_KILLED:${(result!.result as { status: string }).status}`,
        );
      });
    } catch (error) {
      if ((error as Error).message === rollback) mutationKilled = true;
      else throw error;
    }
    expect(mutationKilled).toBe(true);
  });

  it('kills a mutant that removes the live Workspace Owner membership checks', async () => {
    let mutationKilled = false;
    const rollback = 'C10_MEMBERSHIP_MUTANT_SURVIVED';
    try {
      await db.begin(async (tx) => {
        const [rpc] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.manual_client_create(jsonb)'::regprocedure
          ) as definition`;
        const definition = String(rpc!.definition);
        const membershipPattern =
          /if role\s*=\s*'workspace_owner' then\s+perform 1 from public\.workspace_memberships m where m\.workspace_id=ws and m\.user_id=actor and m\.revoked_at is null for share;\s+if not found then return '\{"status":"not_permitted"\}'::jsonb; end if;\s+end if;/g;
        expect([...definition.matchAll(membershipPattern)]).toHaveLength(2);
        const mutant = definition.replace(membershipPattern, '');
        expect(mutant).not.toBe(definition);
        await tx.unsafe(mutant);
        await tx.unsafe(
          `create or replace function app_private.f12_actor_allowed(ws uuid,cap text,po_only boolean) returns boolean language sql volatile security definer set search_path='' as $$ select true $$`,
        );
        await tx.unsafe(
          `create or replace function app_private.has_workspace_access(ws uuid,cap text default null) returns boolean language sql stable security definer set search_path='' as $$ select true $$`,
        );
        await tx`select set_config('role', 'authenticated', true)`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.actors.woA.userId, role: 'authenticated' })}, true)`;
        const request = {
          workspace_id: f.wsA.id,
          package_version_id: f.p.versionId,
          fields: fields(`manual-po-${randomUUID()}@example.test`),
          installments: null,
        };
        const [result] = await tx`
          select public.manual_client_create(${tx.json(request)}) as result`;
        if ((result!.result as { status: string }).status === 'ok')
          throw new Error(rollback);
        throw new Error(
          `C10_MEMBERSHIP_MUTATION_NOT_KILLED:${(result!.result as { status: string }).status}`,
        );
      });
    } catch (error) {
      if ((error as Error).message === rollback) mutationKilled = true;
      else throw error;
    }
    expect(mutationKilled).toBe(true);
  });
});
