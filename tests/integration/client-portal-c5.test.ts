import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientRead,
  portalFixture,
  type PortalClient,
  type PortalFixture,
} from './client-portal-fixture';

let p: PortalFixture;
let active: PortalClient;
let awaiting: PortalClient;

beforeAll(async () => {
  p = await portalFixture();
  active = await p.makeClient({
    activate: true,
    label: 'C5 subscription fields',
  });
  awaiting = await p.makeClient({
    activate: false,
    label: 'C5 awaiting activation',
  });
});
afterAll(async () => p?.close());

describe('CP-BG-12 subscription display fields', () => {
  it('adds activation date, stored English package name and freeze end to the own projection', async () => {
    const overview = await clientRead(p.db, active.authUserId, 'overview');
    expect(overview.status).toBe('ok');

    const [expected] = await p.db`
      select (a.activated_at at time zone 'Africa/Cairo')::date::text as start_date,
        pv.name_en as package_name
      from public.subscriptions s
      join public.subscription_activations a
        on a.workspace_id=s.workspace_id and a.subscription_id=s.id
      join public.package_versions pv
        on pv.workspace_id=s.workspace_id and pv.id=s.package_version_id
      where s.id=${active.subscriptionId}::uuid`;
    expect(overview.subscription).toMatchObject({
      startDate: expected!.start_date,
      packageName: expected!.package_name,
      freezeUntil: null,
    });
  });

  it('returns null start and freeze dates before activation, with the stored package name', async () => {
    const overview = await clientRead(p.db, awaiting.authUserId, 'overview');
    expect(overview.status).toBe('restricted');
    expect(overview.subscription).toEqual({
      effective_end_exclusive: null,
      overdue: false,
      status: 'awaiting_activation',
    });
  });
});
