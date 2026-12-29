import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { graph } from './registration-approval-fixture';
import { checked, issue } from './registration-links-fixture';
import { publishedFixture } from './packages-fixture';
import {
  asUser,
  portalFixture,
  type PortalFixture,
} from './client-portal-fixture';
import { createStaff } from './harness';

type FacetPayload = {
  status: string;
  trainers?: Array<{ id: string; display_name: string }>;
  unassigned_count?: number;
};

let p: PortalFixture;
let workspaceBTrainerId: string;

async function readFacet(
  client: SupabaseClient,
  workspaceId: string,
): Promise<{ data: FacetPayload | null; error: { code?: string } | null }> {
  const result = await client.rpc('staff_client_trainer_facets', {
    p_workspace_id: workspaceId,
  });
  return {
    data: result.data as FacetPayload | null,
    error: result.error,
  };
}

beforeAll(async () => {
  p = await portalFixture();
  const foreignPackage = await publishedFixture(p.fixture, {
    tier_rank: 2,
    price_minor: '1200',
    workspace_id: p.fixture.wsB.id,
  });
  const availability = await p.fixture.po.client.rpc(
    'set_package_offer_available',
    {
      workspace_id: p.fixture.wsB.id,
      offer_id: foreignPackage.offer.id,
      available: true,
    },
  );
  expect(availability.error).toBeNull();
  const foreignLink = checked(
    await issue(p.fixture, p.fixture.po.client, {
      workspace_id: p.fixture.wsB.id,
      package_version_id: foreignPackage.versionId,
    }),
  ) as string;
  const foreignFixture = {
    ...p.fixture,
    wsA: p.fixture.wsB,
    p: {
      ...p.fixture.p,
      offer: foreignPackage.offer,
      versionId: foreignPackage.versionId,
    },
    link: foreignLink,
  };
  const foreignIds = await p.db.begin(async (tx) => graph(tx, foreignFixture));
  const assignment = await p.fixture.po.client.rpc(
    'assign_client_responsible_trainer',
    {
      p_workspace_id: p.fixture.wsB.id,
      p_client_id: foreignIds.client,
      p_trainer_user_id: p.fixture.actors.trainerB.userId,
    },
  );
  expect(assignment.error).toBeNull();
  workspaceBTrainerId = p.fixture.actors.trainerB.userId;
});

afterAll(async () => p?.close());

describe('S92 authorized directory Trainer facet (T074)', () => {
  it('returns only visible assigned trainers and unassigned rows for the authorized WO workspace', async () => {
    const assigned = await p.makeClient({
      activate: true,
      label: 'facet assigned',
    });
    const unassigned = await p.makeClient({
      activate: false,
      label: 'facet unassigned',
    });
    const assignment = await p.fixture.po.client.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_client_id: assigned.clientId,
        p_trainer_user_id: p.fixture.trainerA.userId,
      },
    );
    expect(assignment.error).toBeNull();

    const { data, error } = await readFacet(
      p.fixture.woA.client,
      p.fixture.wsA.id,
    );
    expect(error).toBeNull();
    expect(data?.status).toBe('ok');
    expect(data?.trainers).toContainEqual({
      id: p.fixture.trainerA.userId,
      display_name: expect.any(String),
    });
    expect(
      data?.trainers?.some((trainer) => trainer.id === workspaceBTrainerId),
    ).toBe(false);
    expect(data?.unassigned_count).toBeGreaterThan(0);

    const directory = await p.fixture.trainerA.client.rpc(
      'staff_client_directory_v2',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_query: {
          search_tokens: [p.run, 'facet'],
          filters: {
            trainerIds: [p.fixture.trainerA.userId],
            includeUnassigned: true,
          },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 50, cursor: null },
        },
      },
    );
    expect(directory.error).toBeNull();
    const rows = (directory.data as { clients: Array<{ clientId: string }> })
      .clients;
    expect(rows.map((row) => row.clientId)).toContain(assigned.clientId);
    expect(rows.map((row) => row.clientId)).toContain(unassigned.clientId);

    const byStatus = await p.fixture.trainerA.client.rpc(
      'staff_client_directory_v2',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_query: {
          search_tokens: [p.run, 'facet'],
          filters: {
            status: ['active'],
            trainerIds: [p.fixture.trainerA.userId],
            includeUnassigned: true,
          },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 50, cursor: null },
        },
      },
    );
    expect(byStatus.error).toBeNull();
    const statusRows = (
      byStatus.data as { clients: Array<{ clientId: string }> }
    ).clients;
    expect(statusRows.map((row) => row.clientId)).toContain(assigned.clientId);
    expect(statusRows.map((row) => row.clientId)).not.toContain(
      unassigned.clientId,
    );
  });

  it('denies foreign workspace, unauthorized role, revoked membership and pending JWT with valid workspace arguments', async () => {
    const foreign = await readFacet(p.fixture.woA.client, p.fixture.wsB.id);
    expect(foreign.error?.code).toBe('42501');
    expect(foreign.data).toBeNull();

    const foreignDirectory = await p.fixture.woA.client.rpc(
      'staff_client_directory_v2',
      {
        p_workspace_id: p.fixture.wsB.id,
        p_query: {
          search_tokens: [],
          filters: { status: ['other'] },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 20, cursor: null },
        },
      },
    );
    expect(foreignDirectory.error?.code).toBe('42501');
    expect(foreignDirectory.data).toBeNull();

    const sales = await readFacet(p.fixture.salesA.client, p.fixture.wsA.id);
    expect(sales.error?.code).toBe('42501');
    expect(sales.data).toBeNull();

    const unauthorizedDirectory = await p.fixture.salesA.client.rpc(
      'staff_client_directory_v2',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_query: {
          search_tokens: [],
          filters: { status: ['active'] },
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 20, cursor: null },
        },
      },
    );
    expect(unauthorizedDirectory.error?.code).toBe('42501');
    expect(unauthorizedDirectory.data).toBeNull();

    const revokedWo = await createStaff(
      'workspace_owner',
      's92-facet-revoked-wo',
    );
    const membership = await p.fixture.po.client
      .from('workspace_memberships')
      .insert({
        user_id: revokedWo.userId,
        workspace_id: p.fixture.wsA.id,
        granted_by: p.fixture.po.userId,
      });
    expect(membership.error).toBeNull();
    const revoke = await p.fixture.po.client
      .from('workspace_memberships')
      .update({
        revoked_at: new Date().toISOString(),
        revoked_by: p.fixture.po.userId,
      })
      .eq('user_id', revokedWo.userId)
      .eq('workspace_id', p.fixture.wsA.id);
    expect(revoke.error).toBeNull();
    const revoked = await p.db
      .begin(async (tx) =>
        asUser(tx, revokedWo.userId, async (inner) => {
          const [row] = await inner`
          select public.staff_client_trainer_facets(${p.fixture.wsA.id}::uuid) as value`;
          return row?.value;
        }),
      )
      .catch((error: { code?: string }) => error);
    expect((revoked as { code?: string }).code).toBe('42501');

    const pending = await p.db
      .begin(async (tx) =>
        asUser(tx, randomUUID(), async (inner) => {
          const [row] = await inner`
          select public.staff_client_trainer_facets(${p.fixture.wsA.id}::uuid) as value`;
          return row?.value;
        }),
      )
      .catch((error: { code?: string }) => error);
    expect((pending as { code?: string }).code).toBe('42501');
  });

  it('kills a workspace-predicate removal mutant in a rolled-back transaction', async () => {
    let leakedForeignTrainer = false;
    const rollback = new Error('S92_T074_FACET_MUTANT_ROLLBACK');
    await expect(
      p.db.begin(async (tx) => {
        const [functionRow] = await tx`
          select pg_catalog.pg_get_functiondef(
            'public.staff_client_trainer_facets(uuid)'::regprocedure
          ) as definition`;
        const definition = String(functionRow!.definition);
        // Both walls go: who is coached, and whose clients they are.
        const walls = [
          'where a.workspace_id = p_workspace_id and ',
          'on c.workspace_id = p_workspace_id and ',
        ];
        for (const wall of walls) expect(definition).toContain(wall);
        const mutant = definition
          .replace(walls[0]!, 'where ')
          .replace(walls[1]!, 'on ');
        await tx.unsafe(mutant);
        const [result] = await asUser(
          tx,
          p.fixture.woA.userId,
          (inner) => inner`
            select public.staff_client_trainer_facets(${p.fixture.wsA.id}::uuid) as value`,
        );
        const value = result!.value as FacetPayload;
        leakedForeignTrainer =
          value.trainers?.some(
            (trainer) => trainer.id === workspaceBTrainerId,
          ) === true;
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(leakedForeignTrainer).toBe(true);
  });
});
