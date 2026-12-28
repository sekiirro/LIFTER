import { describe, expect, it, vi } from 'vitest';
import {
  PUBLISH_RPC,
  mapReadyAndPublishResult,
  parseReadyAndPublishRequest,
  readyAndPublishPlan,
} from '../../lib/plans/ready-and-publish';

// Synthetic identifiers only.
const planId = '11111111-1111-4111-8111-111111111111';
const revisionId = '22222222-2222-4222-8222-222222222222';
const operationKey = '33333333-3333-4333-8333-333333333333';
const request = {
  planId,
  expectedDraftVersion: 1,
  expectedPublishedRevision: 0,
  operationKey,
};

describe('F22 US1 Ready & Publish adapter over F19 (T006; FR-001, SC-001)', () => {
  it('accepts only the F19 ReadyAndPublishRequest shape', () => {
    expect(parseReadyAndPublishRequest(request)).toEqual(request);
    for (const input of [
      null,
      [],
      { ...request, planId: 'x' },
      { ...request, operationKey: undefined },
      { ...request, expectedDraftVersion: 0 },
      { ...request, expectedPublishedRevision: -1 },
      { ...request, expectedDraftVersion: 1.5 },
      { ...request, clientId: planId },
      { ...request, workspaceId: planId },
    ])
      expect(
        parseReadyAndPublishRequest(input),
        JSON.stringify(input),
      ).toBeNull();
  });

  it('maps an F19 receipt to the contract receipt without delivery or subscription ids', () => {
    const result = mapReadyAndPublishResult(
      {
        status: 'ok',
        plan_id: planId,
        revision_id: revisionId,
        revision_number: 1,
        delivery_id: '44444444-4444-4444-8444-444444444444',
        subscription_id: '55555555-5555-4555-8555-555555555555',
      },
      null,
      request,
    );
    expect(result).toEqual({
      status: 'ok',
      receipt: { planId, revisionId, revisionNumber: 1 },
    });
    expect(JSON.stringify(result)).not.toContain('4444');
    expect(JSON.stringify(result)).not.toContain('5555');
  });

  it('keeps F19 closed failures and fails closed on anything else', () => {
    for (const status of [
      'not_permitted',
      'invalid_input',
      'stale_version',
      'key_conflict',
      'unavailable',
    ])
      expect(mapReadyAndPublishResult({ status }, null, request)).toEqual({
        status,
      });
    expect(
      mapReadyAndPublishResult({ status: 'activated' }, null, request),
    ).toEqual({ status: 'unavailable' });
    expect(
      mapReadyAndPublishResult(
        {
          status: 'ok',
          plan_id: revisionId,
          revision_id: revisionId,
          revision_number: 1,
        },
        null,
        request,
      ),
    ).toEqual({ status: 'unavailable' });
    expect(mapReadyAndPublishResult(null, { code: '42501' }, request)).toEqual({
      status: 'not_permitted',
    });
  });

  it('says which workout plans the database refuses, and nothing it does not know', () => {
    const map = (reason?: string) =>
      mapReadyAndPublishResult(
        { status: 'invalid_document', ...(reason ? { reason } : {}) },
        null,
        request,
      );
    expect(map('empty_day')).toEqual({
      status: 'invalid_document',
      reason: 'empty_day',
    });
    expect(map('no_days')).toEqual({
      status: 'invalid_document',
      reason: 'no_days',
    });
    expect(map('other')).toEqual({ status: 'invalid_document' });
    expect(map()).toEqual({ status: 'invalid_document' });
  });

  it('sends the exact F19 arguments and replays with the same operation key', async () => {
    const receipt = {
      status: 'ok',
      plan_id: planId,
      revision_id: revisionId,
      revision_number: 1,
    };
    const rpc = vi.fn(async () => ({ data: receipt, error: null }));
    const first = await readyAndPublishPlan({ rpc }, request, 'workout');
    const replay = await readyAndPublishPlan({ rpc }, request, 'workout');
    expect(replay).toEqual(first);
    expect(rpc).toHaveBeenNthCalledWith(1, 'ready_and_publish_plan', {
      p_plan_id: planId,
      p_expected_draft_version: 1,
      p_expected_published_version: 0,
      p_operation_key: operationKey,
    });
    expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);
  });

  it('does not call F19 for an invalid request', async () => {
    const rpc = vi.fn();
    await expect(
      readyAndPublishPlan({ rpc }, { planId }, 'workout'),
    ).resolves.toEqual({
      status: 'invalid_input',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('routes nutrition to the F18 RPC (the generic RPC refuses it) and never mixes kinds', async () => {
    const rpc = vi.fn(async () => ({
      data: {
        status: 'ok',
        plan_id: planId,
        revision_id: revisionId,
        revision_number: 1,
      },
      error: null,
    }));
    await expect(
      readyAndPublishPlan({ rpc }, request, 'nutrition'),
    ).resolves.toMatchObject({ status: 'ok' });
    expect(rpc).toHaveBeenCalledWith('publish_nutrition_revision', {
      p_plan_id: planId,
      p_expected_draft_version: 1,
      p_expected_published_version: 0,
      p_operation_key: operationKey,
    });
    expect(PUBLISH_RPC).toEqual({
      workout: 'ready_and_publish_plan',
      nutrition: 'publish_nutrition_revision',
    });
    rpc.mockClear();
    await expect(
      readyAndPublishPlan({ rpc }, request, 'comprehensive' as never),
    ).resolves.toEqual({ status: 'invalid_input' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps an F18 nutrition validation error to invalid_document only for nutrition_ codes', () => {
    expect(
      mapReadyAndPublishResult(
        null,
        { code: '22023', message: 'nutrition_invalid_document' },
        request,
      ),
    ).toEqual({ status: 'invalid_document' });
    expect(
      mapReadyAndPublishResult(
        null,
        { code: '22023', message: 'something_else' },
        request,
      ),
    ).toEqual({ status: 'unavailable' });
    expect(
      mapReadyAndPublishResult({ status: 'invalid_document' }, null, request),
    ).toEqual({ status: 'invalid_document' });
  });
});
