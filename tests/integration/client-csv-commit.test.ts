import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import { portalFixture, type PortalFixture } from './client-portal-fixture';

const session = vi.hoisted(() => ({
  actor: null as unknown,
  client: null as unknown,
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  getActor: async () => session.actor,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => session.client,
}));

import { commitClientCsv } from '../../lib/client-directory/csv-import-service';

let p: PortalFixture;

beforeAll(async () => {
  p = await portalFixture();
  session.actor = {
    userId: p.fixture.po.userId,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  };
  session.client = p.fixture.po.client;
});

afterAll(async () => p?.close());

describe('S91 CSV client import commit', () => {
  it('commits valid rows independently through manual create and preserves audit/pending state', async () => {
    const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
    const email = `csv-${suffix}@example.test`;
    const username = `csv_${suffix}`;
    const phoneNumber = `20255501${String(randomInt(100)).padStart(2, '0')}`;
    const cell = (value: string) =>
      /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
    const csv = [
      'packageVersionId,name,dateOfBirth,username,telegramUsername,email,phone,password',
      [
        p.fixture.p.versionId,
        'CSV Commit Client',
        '1990-04-12',
        username,
        '',
        email,
        JSON.stringify({ country: 'US', nationalNumber: phoneNumber }),
        'Manual9!SyntheticPassword',
      ]
        .map(cell)
        .join(','),
      [
        p.fixture.p.versionId,
        '',
        '1990-04-12',
        `bad_${suffix}`,
        '',
        `bad-${suffix}@example.test`,
        JSON.stringify({ country: 'US', nationalNumber: '2025550145' }),
        'Manual9!SyntheticPassword',
      ]
        .map(cell)
        .join(','),
    ].join('\r\n');
    const result = await commitClientCsv({
      workspaceId: p.fixture.wsA.id,
      csvText: csv,
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.rows.map((row) => row.status)).toEqual([
      'created',
      'invalid',
    ]);

    const created = result.rows[0];
    expect(created?.clientId).toEqual(expect.any(String));
    if (!created?.clientId) throw new Error('expected created client id');
    const rows = await p.db`
      select c.id,c.approval_state,c.email_normalized,
        (select count(*)::int from public.audit_events e
          where e.action='client.manual_created' and e.target_id=c.id) as audit_count
      from public.clients c
      where c.workspace_id=${p.fixture.wsA.id} and c.id=${created.clientId}`;
    expect(rows[0]).toMatchObject({
      id: created?.clientId,
      approval_state: 'pending-approval',
      email_normalized: email,
      audit_count: 1,
    });
    const invalidRow = await p.db`
      select count(*)::int as count from public.clients
      where workspace_id=${p.fixture.wsA.id} and email_normalized=${`bad-${suffix}@example.test`}`;
    expect(invalidRow[0]?.count).toBe(0);
  });
});
