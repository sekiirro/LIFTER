import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const action = vi.hoisted(() => () => null);
vi.mock('../../app/(app)/clients/actions', () => ({
  clientRowsAction: action,
  exportSelectedClientsAction: action,
  loadClientFilterOptionsAction: action,
  loadClientTrainerFacetsAction: action,
  loadClientsDirectoryAction: action,
  openClientsAction: action,
  reassignClientTrainerAction: action,
  resetClientTablePreferencesAction: action,
  saveClientTablePreferencesAction: action,
}));
vi.mock('../../app/(app)/po-clients', () => ({
  clientsCsvAction: action,
  countClientsAction: action,
}));

import { GYM, SERVER } from '../../components/clients-table/port';
import { readListAddress } from '../../lib/client-directory/list-address';

const source = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\s+/g, ' ');

describe('/clients?status=expiring&within=168 opens the people Home counted', () => {
  it('reads the filter and its seven days from the address', () => {
    const a = readListAddress({ status: 'expiring', within: '168' });
    expect(a.filters.status).toEqual(['expiring']);
    expect(a.within).toBe(168);
    expect(source('components/po/clients/ListPage.tsx')).toContain(
      '...(address.within ? { expiringHours: address.within } : {})',
    );
    expect(source('components/clients-table/ClientsTable.tsx')).toContain(
      '...(expiringHours ? { expiringHours } : {}),',
    );
  });

  it("asks a gym owner's question about their one gym, never over every gym", () => {
    expect(GYM.can).toEqual({ gyms: false, reassign: false, data: false });
    expect(SERVER.can.gyms).toBe(true);
    expect(source('components/clients-table/ClientsTable.tsx')).toContain(
      "workspaceId: look === 'po' && port.can.gyms ? null : workspaceId,",
    );
    expect(source('app/(app)/(gated)/clients/page.tsx')).toContain(
      "if (actor.role === 'workspace_owner') return ( <GymListPage",
    );
  });
});
