import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import {
  parseClientDirectoryRequest,
  parseClientDirectoryRow,
  selectUrgencyDeadline,
  urgencyFor,
} from '../../lib/client-directory/directory-v2';
import { loadClientDirectoryV2 } from '../../lib/client-directory/service';
import { loadClientTrainerFacets } from '../../lib/client-directory/trainer-facets';
import { parseClientTablePreferenceInput } from '../../lib/client-directory/preferences';
import { parseClientBulkExportRequest } from '../../lib/client-directory/bulk-export';
import { parseClientCsv } from '../../lib/client-directory/csv-import';
import type { Actor } from '../../lib/auth/authorize';
import { calculateCairoD03Deadline } from '../../lib/forms/cairo-deadline';
import { DIRECTORY_PAGE_SIZE } from '../../lib/client-directory/query';
import {
  CLIENTS_PAGE_SIZE,
  clientPageRange,
} from '../../lib/client-directory/table-columns';

const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const clientId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const actor = (
  role: Actor['role'],
  workspaces: string[] = [workspaceId],
): Actor => ({
  userId: '99999999-9999-4999-8999-999999999999',
  role,
  activeWorkspaceIds: workspaces,
});

describe('S93-PO-7 directory page size (CT-PAGE-1)', () => {
  it('uses 15 rows for both server query and Clients table pagination', () => {
    expect(DIRECTORY_PAGE_SIZE).toBe(15);
    expect(CLIENTS_PAGE_SIZE).toBe(15);
  });

  it('formats footer ranges from the current page instead of a fixed total', () => {
    expect(clientPageRange(0, CLIENTS_PAGE_SIZE)).toEqual({
      start: 1,
      end: 15,
    });
    expect(clientPageRange(1, CLIENTS_PAGE_SIZE)).toEqual({
      start: 16,
      end: 30,
    });
    expect(clientPageRange(0, 0)).toEqual({ start: 0, end: 0 });
  });
});

describe('S91 client directory request and DTO contract', () => {
  it('accepts token AND search, multi-select filters, direction and cursor', () => {
    expect(
      parseClientDirectoryRequest({
        workspaceId,
        searchTokens: ['  May ', '  @t.me '],
        filters: {
          status: ['approved', 'pending-approval'],
          packageVersionIds: [],
          trainerIds: [],
          includeUnassigned: true,
          expiryBuckets: ['expiring_72h'],
          urgency: ['HIGH', 'LOW'],
        },
        sort: { field: 'urgency', direction: 'desc' },
        page: { limit: 50, cursor: null },
      }),
    ).toEqual({
      workspaceId,
      searchTokens: ['May', '@t.me'],
      filters: {
        status: ['approved', 'pending-approval'],
        packageVersionIds: [],
        trainerIds: [],
        includeUnassigned: true,
        expiryBuckets: ['expiring_72h'],
        urgency: ['HIGH', 'LOW'],
      },
      sort: { field: 'urgency', direction: 'desc' },
      page: { limit: 50, cursor: null },
    });
  });

  it('rejects malformed cursors, invalid filters, delimiters and unbounded requests', () => {
    const valid = {
      workspaceId,
      searchTokens: [],
      filters: {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 50, cursor: null },
    };
    expect(
      parseClientDirectoryRequest({
        ...valid,
        page: { limit: 101, cursor: null },
      }),
    ).toBeNull();
    expect(
      parseClientDirectoryRequest({
        ...valid,
        sort: { field: 'name', direction: 'asc' },
      }),
    ).toBeNull();
    expect(
      parseClientDirectoryRequest({
        ...valid,
        filters: { urgency: ['urgent'] },
      }),
    ).toBeNull();
    expect(
      parseClientDirectoryRequest({
        ...valid,
        page: { limit: 50, cursor: 'forged' },
      }),
    ).toBeNull();
    expect(
      parseClientDirectoryRequest({
        ...valid,
        searchTokens: ['x'.repeat(101)],
      }),
    ).toBeNull();
  });

  it('assigns urgency from source SLA seconds and keeps pending activation LOW', () => {
    expect(
      urgencyFor({
        pendingActivation: true,
        urgencyRemainingSeconds: -1,
      }),
    ).toBe('LOW');
    expect(
      urgencyFor({
        pendingActivation: false,
        urgencyRemainingSeconds: -1,
      }),
    ).toBe('HIGH');
    expect(
      urgencyFor({
        pendingActivation: false,
        urgencyRemainingSeconds: 86400,
      }),
    ).toBe('HIGH');
    expect(
      urgencyFor({
        pendingActivation: false,
        urgencyRemainingSeconds: 86401,
      }),
    ).toBe('MID');
    expect(
      urgencyFor({
        pendingActivation: false,
        urgencyRemainingSeconds: 259201,
      }),
    ).toBe('LOW');
    expect(
      urgencyFor({
        pendingActivation: false,
        urgencyRemainingSeconds: null,
      }),
    ).toBe('LOW');
  });

  it('selects the earlier PLAN or REVIEW deadline and preserves overdue seconds', () => {
    expect(
      selectUrgencyDeadline({
        planDueAt: '2027-01-12T00:00:00.000Z',
        planDelivered: false,
        reviewDueAt: '2027-01-11T00:00:00.000Z',
        reviewReviewed: false,
        sampledAt: '2027-01-11T01:00:00.000Z',
      }),
    ).toEqual({
      urgencyKind: 'review',
      urgencyDueAt: '2027-01-11T00:00:00.000Z',
      urgencyRemainingSeconds: -3600,
    });
    expect(
      selectUrgencyDeadline({
        planDueAt: '2027-01-11T00:00:00.000Z',
        planDelivered: false,
        reviewDueAt: '2027-01-12T00:00:00.000Z',
        reviewReviewed: false,
        sampledAt: '2027-01-10T00:00:00.000Z',
      }).urgencyKind,
    ).toBe('plan');
    expect(
      selectUrgencyDeadline({
        planDueAt: null,
        planDelivered: false,
        reviewDueAt: null,
        reviewReviewed: false,
        sampledAt: '2027-01-10T00:00:00.000Z',
      }),
    ).toEqual({
      urgencyKind: null,
      urgencyDueAt: null,
      urgencyRemainingSeconds: null,
    });
  });

  it('reuses the Cairo D-03 deadline and clears PLAN/REVIEW only after source events', () => {
    const planDueAt = calculateCairoD03Deadline(
      '2026-10-29T12:00:00.000Z',
    ).deadlineAt;
    expect(planDueAt).toBe('2026-11-03T22:00:00.000Z');
    expect(
      selectUrgencyDeadline({
        planDueAt,
        planDelivered: false,
        reviewDueAt: null,
        reviewReviewed: false,
        sampledAt: '2026-10-29T12:00:00.000Z',
      }),
    ).toMatchObject({ urgencyKind: 'plan', urgencyRemainingSeconds: 468000 });
    expect(
      selectUrgencyDeadline({
        planDueAt,
        planDelivered: true,
        reviewDueAt: null,
        reviewReviewed: false,
        sampledAt: '2026-10-29T12:00:00.000Z',
      }).urgencyKind,
    ).toBeNull();
    expect(
      selectUrgencyDeadline({
        planDueAt: null,
        planDelivered: false,
        reviewDueAt: '2027-01-11T00:00:00.000Z',
        reviewReviewed: true,
        sampledAt: '2027-01-10T00:00:00.000Z',
      }).urgencyKind,
    ).toBeNull();
    expect(
      selectUrgencyDeadline({
        planDueAt: null,
        planDelivered: false,
        reviewDueAt: '2027-01-11T00:00:00.000Z',
        reviewReviewed: false,
        sampledAt: '2027-01-11T00:00:01.000Z',
      }).urgencyRemainingSeconds,
    ).toBe(-1);
  });

  it('accepts the exact row DTO and rejects unknown or missing fields', () => {
    const dto = {
      clientId,
      platformUsername: 'may_fit',
      telegramUsername: 'may_telegram',
      firstName: 'May',
      lastName: 'Test',
      lifecycleState: 'active',
      effectiveExpiry: '2027-01-12T00:00:00.000Z',
      remainingSeconds: 604800,
      elapsedSeconds: null,
      resumptionDate: null,
      packageVersionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      packageName: 'Tier One',
      packageTierRank: 3,
      purchasedDuration: 30,
      responsibleTrainerName: 'Coach',
      isAssignedToMe: false,
      hasResponsibleTrainer: true,
      initialWorkoutDeliveredAt: null,
      initialNutritionDeliveredAt: null,
      joinedAt: '2026-12-01T00:00:00.000Z',
      urgency: 'LOW',
      pendingActivation: false,
      urgencyKind: 'review',
      urgencyDueAt: '2026-12-01T00:00:00.000Z',
      urgencyRemainingSeconds: -3600,
      urgencySourceAssignmentId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      urgencySourceSubmissionId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    };
    expect(parseClientDirectoryRow(dto)).toEqual(dto);
    expect(
      parseClientDirectoryRow({ ...dto, privateEmail: 'should-not-leak' }),
    ).toBeNull();
    expect(
      parseClientDirectoryRow({ ...dto, urgencyRemainingSeconds: 'overdue' }),
    ).toBeNull();
  });

  it('keeps the application workspace wall before calling the versioned RPC', async () => {
    const rpc = vi.fn(async () => ({
      data: { status: 'ok', clients: [], next_cursor: null },
      error: null,
    }));
    const input = {
      workspaceId,
      searchTokens: [],
      filters: {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 50, cursor: null },
    };
    await expect(
      loadClientDirectoryV2({ rpc }, actor('trainer', []), input),
    ).resolves.toEqual({ status: 'not_permitted' });
    expect(rpc).not.toHaveBeenCalled();
    await expect(
      loadClientDirectoryV2({ rpc }, actor('trainer'), input),
    ).resolves.toEqual({ status: 'ok', rows: [], nextCursor: null });
    expect(rpc).toHaveBeenCalledWith('staff_client_directory_v2', {
      p_workspace_id: workspaceId,
      p_query: expect.objectContaining({ sort: input.sort }),
    });
  });
});

describe('S92 authorized Trainer facets', () => {
  it('loads only the scoped facet through the authenticated directory RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        status: 'ok',
        trainers: [
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            display_name: 'Trainer A',
          },
        ],
        unassigned_count: 3,
      },
      error: null,
    });
    await expect(
      loadClientTrainerFacets({ rpc }, actor('workspace_owner'), workspaceId),
    ).resolves.toEqual({
      status: 'ok',
      trainers: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          displayName: 'Trainer A',
        },
      ],
      unassignedCount: 3,
    });
    expect(rpc).toHaveBeenCalledWith('staff_client_trainer_facets', {
      p_workspace_id: workspaceId,
    });
  });

  it('denies roles without workspace access before making the facet RPC', async () => {
    const rpc = vi.fn();
    await expect(
      loadClientTrainerFacets({ rpc }, actor('sales'), workspaceId),
    ).resolves.toEqual({ status: 'not_permitted' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects malformed facet DTOs and maps SQL authorization denial', async () => {
    const malformedRpc = vi.fn().mockResolvedValue({
      data: {
        status: 'ok',
        trainers: [
          {
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            display_name: 'Trainer A',
            email: 'must not be accepted',
          },
        ],
        unassigned_count: 0,
      },
      error: null,
    });
    await expect(
      loadClientTrainerFacets(
        { rpc: malformedRpc },
        actor('workspace_owner'),
        workspaceId,
      ),
    ).resolves.toEqual({ status: 'unavailable' });

    const deniedRpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501' },
    });
    await expect(
      loadClientTrainerFacets(
        { rpc: deniedRpc },
        actor('workspace_owner'),
        workspaceId,
      ),
    ).resolves.toEqual({ status: 'not_permitted' });
  });
});

describe('S91 client table preference input', () => {
  const ids = [
    'name',
    'status',
    'package',
    'expiry',
    'urgency',
    'trainer',
    'joined',
  ];
  const columns = ids.map((id, order) => ({
    id,
    visible: true,
    width: 160,
    order,
  }));
  const base = { workspaceId, tableKey: 'clients' };

  it('accepts a complete bounded workspace layout', () => {
    expect(
      parseClientTablePreferenceInput({ ...base, preferences: { columns } }),
    ).toMatchObject({ preferences: { columns } });
  });

  it('rejects incomplete, duplicate-order, and oversized layouts', () => {
    expect(
      parseClientTablePreferenceInput({
        ...base,
        preferences: { columns: columns.slice(1) },
      }),
    ).toBeNull();
    expect(
      parseClientTablePreferenceInput({
        ...base,
        preferences: {
          columns: columns.map((column, i) => ({
            ...column,
            order: i === 1 ? 0 : column.order,
          })),
        },
      }),
    ).toBeNull();
    expect(
      parseClientTablePreferenceInput({
        ...base,
        preferences: {
          columns: columns.map((column, i) =>
            i ? column : { ...column, width: 721 },
          ),
        },
      }),
    ).toBeNull();
  });
});

describe('S91 bulk export request', () => {
  it('accepts bounded unique selections and rejects duplicate or malformed clients', () => {
    const valid = {
      workspaceId,
      clientIds: [clientId],
      kind: 'both',
      format: 'both',
      locale: 'en',
    };
    expect(parseClientBulkExportRequest(valid)).toEqual(valid);
    expect(
      parseClientBulkExportRequest({
        ...valid,
        clientIds: [clientId, clientId],
      }),
    ).toBeNull();
    expect(
      parseClientBulkExportRequest({ ...valid, clientIds: ['bad'] }),
    ).toBeNull();
    expect(
      parseClientBulkExportRequest({ ...valid, format: 'csv' }),
    ).toBeNull();
  });
});

describe('S91 client CSV parsing', () => {
  const header =
    'packageVersionId,name,dateOfBirth,username,telegramUsername,email,phone,password';
  const phone = JSON.stringify({ country: 'US', nationalNumber: '2025550123' });
  const good = `dddddddd-dddd-4ddd-8ddd-dddddddddddd,"May Tester, One",2000-01-01,may.tester,,may@example.test,"${phone.replaceAll('"', '""')}",Password123!`;

  it('parses RFC4180 quotes, validates manual-create fields, and preserves the raw phone input for commit', () => {
    const result = parseClientCsv(`${header}\r\n${good}`);
    expect(result?.rows).toHaveLength(1);
    expect(result?.rows[0]?.errors).toEqual([]);
    expect(result?.rows[0]?.fields.name).toBe('May Tester, One');
    expect(result?.rows[0]?.fields.phone).toBe('+12025550123');
    expect(result?.rows[0]?.phoneInput).toBe(phone);
  });

  it('rejects formula-leading cells and malformed headers', () => {
    const result = parseClientCsv(
      `${header}\n${good.replace('May Tester, One', '=1+1')}`,
    );
    expect(result?.rows[0]?.errors).toContain('name:formula_not_allowed');
    expect(parseClientCsv('name,email\na,b')).toBeNull();
  });
});
