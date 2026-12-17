import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anonClient } from './harness';
import {
  asUser,
  clientRead,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';

let p: PortalFixture;
let own: PortalClient;
let other: PortalClient;
beforeAll(async () => {
  p = await portalFixture();
  own = await p.makeClient({ activate: true, label: 'support-own' });
  other = await p.makeClient({ activate: true, label: 'support-other' });
});
afterAll(async () => p?.close());

describe('C2 client support contact and display name', () => {
  it('returns only the caller assigned trainer and adds first name to overview', async () => {
    const assign = await p.fixture.po.client.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: p.fixture.wsA.id,
        p_client_id: own.clientId,
        p_trainer_user_id: p.fixture.trainerA.userId,
      },
    );
    expect(assign.data).toMatchObject({ status: 'ok' });
    const [ownContact] = await p.db.begin((tx) =>
      asUser(tx, own.authUserId, async (inner) => {
        const [row] =
          await inner`select public.client_support_contact() as value`;
        return [row!.value as Record<string, unknown>];
      }),
    );
    expect(ownContact).toEqual({
      trainerDisplayName: expect.any(String),
      telegramUsername: null,
      workspaceSupportUrl: null,
    });
    expect(JSON.stringify(ownContact)).not.toContain(own.email);
    expect(JSON.stringify(ownContact)).not.toContain(own.phone);
    await p.db.begin(async (tx) => {
      await tx`update public.client_trainer_assignments
        set ended_at=clock_timestamp(), ended_by=${p.fixture.po.userId}::uuid
        where workspace_id=${p.fixture.wsA.id}::uuid and client_id=${own.clientId}::uuid
          and ended_at is null`;
      await tx`insert into public.client_trainer_assignments(
          workspace_id,client_id,trainer_user_id,assigned_by,workspace_membership_id
        ) select ${p.fixture.wsA.id}::uuid,${own.clientId}::uuid,${p.fixture.woA.userId}::uuid,
          ${p.fixture.po.userId}::uuid,m.id
        from public.workspace_memberships m
        where m.workspace_id=${p.fixture.wsA.id}::uuid and m.user_id=${p.fixture.woA.userId}::uuid
          and m.revoked_at is null`;
    });
    const ownerContact = await p.db.begin((tx) =>
      asUser(tx, own.authUserId, async (inner) => {
        const [row] =
          await inner`select public.client_support_contact() as value`;
        return row!.value as Record<string, unknown>;
      }),
    );
    expect(ownerContact).toEqual({
      trainerDisplayName: expect.any(String),
      telegramUsername: null,
      workspaceSupportUrl: null,
    });
    const otherContact = await p.db.begin((tx) =>
      asUser(tx, other.authUserId, async (inner) => {
        const [row] =
          await inner`select public.client_support_contact() as value`;
        return row!.value as Record<string, unknown>;
      }),
    );
    expect(otherContact).toEqual({
      trainerDisplayName: null,
      telegramUsername: null,
      workspaceSupportUrl: null,
    });
    const overview = await clientRead(p.db, own.authUserId, 'overview');
    expect(overview.displayName).toBe(own.name.split(' ')[0]);
  });

  it('denies staff and anonymous RPC access', async () => {
    const staff = await p.fixture.trainerA.client.rpc('client_support_contact');
    expect(staff.data).toMatchObject({ status: 'invalid' });
    const anon = await anonClient().rpc('client_support_contact');
    expect(anon.error).toBeTruthy();
  });
});
