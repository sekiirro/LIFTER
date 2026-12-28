import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* What it says, not where the formatter breaks its lines. */
const clientsPageSrc = readFileSync(
  join(process.cwd(), 'app/(app)/(gated)/clients/page.tsx'),
  'utf8',
).replace(/\s+/g, ' ');
const clientsTableSrc = readFileSync(
  join(process.cwd(), 'components/clients-table/ClientsTable.tsx'),
  'utf8',
);

describe('WO /clients?status=expiring&within=168 filter persistence', () => {
  it('passes initialStatus and expiringHours from clients/page.tsx into ClientsTable for owners', () => {
    expect(clientsPageSrc).toContain('initialStatus={asked.status}');
    expect(clientsPageSrc).toContain(
      "status: initialStatusExpiring ? ['expiring']",
    );
    expect(clientsPageSrc).toContain('expiringHours={expiringHours}');
    expect(clientsPageSrc).toContain(
      "const initialStatusExpiring = !trainerView && params.status === 'expiring';",
    );
  });

  it('keeps workspaceId on ClientsTable requests when expiringHours is set for WO (never routes WO to PO directory)', () => {
    expect(clientsTableSrc).toContain(
      "workspaceId: look === 'po' ? null : workspaceId,",
    );
    expect(clientsTableSrc).not.toContain(
      "workspaceId: expiringHours || look === 'po' ? null : workspaceId,",
    );
    expect(clientsTableSrc).toContain(
      '...(expiringHours ? { expiringHours } : {}),',
    );
  });
});
