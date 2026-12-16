import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { portalFixture, type PortalFixture } from './client-portal-fixture';

let p: PortalFixture;
beforeAll(async () => {
  p = await portalFixture();
});
afterAll(async () => p?.close());

describe('AR-033-01 directory urgency lineage', () => {
  it('adds lineage without changing any pre-existing output field', async () => {
    const query = {
      search_tokens: [],
      filters: {},
      sort: { field: 'status', direction: 'asc' },
      page: { limit: 100, cursor: null },
    };
    const { data, error } = await p.fixture.woA.client.rpc(
      'staff_client_directory_v2',
      { p_workspace_id: p.fixture.wsA.id, p_query: query },
    );
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: 'ok' });
    const rows = (data as { clients: Record<string, unknown>[] }).clients;
    const legacyKeys = [
      'clientId',
      'platformUsername',
      'telegramUsername',
      'firstName',
      'lastName',
      'lifecycleState',
      'effectiveExpiry',
      'remainingSeconds',
      'elapsedSeconds',
      'resumptionDate',
      'packageVersionId',
      'packageName',
      'packageTierRank',
      'purchasedDuration',
      'responsibleTrainerName',
      'joinedAt',
      'urgency',
      'pendingActivation',
      'urgencyKind',
      'urgencyDueAt',
      'urgencyRemainingSeconds',
    ];
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(
        [
          ...legacyKeys,
          'urgencySourceAssignmentId',
          'urgencySourceSubmissionId',
          // TP-PO-1 (TP-BG-01/11) additive fields.
          'isAssignedToMe',
          'hasResponsibleTrainer',
          'initialWorkoutDeliveredAt',
          'initialNutritionDeliveredAt',
        ].sort(),
      );
      expect(
        row.urgencySourceAssignmentId === null ||
          typeof row.urgencySourceAssignmentId === 'string',
      ).toBe(true);
      expect(
        row.urgencySourceSubmissionId === null ||
          typeof row.urgencySourceSubmissionId === 'string',
      ).toBe(true);
      if (row.urgencyKind === null) {
        expect(row.urgencySourceAssignmentId).toBeNull();
        expect(row.urgencySourceSubmissionId).toBeNull();
      } else expect(row.urgencySourceAssignmentId).toBeTruthy();
    }
  });
});
