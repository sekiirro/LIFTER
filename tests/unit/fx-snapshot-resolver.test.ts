import { describe, expect, it, vi } from 'vitest';
import {
  FX_RESOLVER_BATCH_SIZE,
  resolveFxSnapshots,
  shouldRunFxSnapshotResolverAt,
  type PendingFxSnapshot,
} from '../../workers/cron/src/fx-snapshot-resolver';
import type { FxProviderKey } from '../../lib/packages/fx-core';
import type { Rpc } from '../../workers/cron/src/drain';

const row = (
  id: string,
  currency: 'USD' | 'SAR',
  transactionAt: string,
  providerKey: FxProviderKey = currency === 'USD' ? 'CBE' : 'SAMA',
): PendingFxSnapshot => ({
  workspace_id: 'workspace-1',
  payment_event_id: id,
  source_currency: currency,
  transaction_at: transactionAt,
  provider_key: providerKey,
});

const response = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200 });

describe('T080 FX snapshot resolver', () => {
  it('admits only the deterministic UTC top-of-hour schedule slot', () => {
    expect(
      shouldRunFxSnapshotResolverAt(new Date('2026-11-15T13:00:00Z')),
    ).toBe(true);
    expect(
      shouldRunFxSnapshotResolverAt(new Date('2026-11-15T13:01:00Z')),
    ).toBe(false);
    expect(
      shouldRunFxSnapshotResolverAt(new Date('2026-11-15T13:59:00Z')),
    ).toBe(false);
  });

  it('requests one bounded batch and minimizes requests by provider and date window', async () => {
    const rpc = vi.fn<Rpc>().mockImplementation(async (name) => {
      if (name === 'list_pending_package_reporting_fx_snapshots')
        return [
          row('usd-1', 'USD', '2026-11-10T10:00:00Z'),
          row('usd-2', 'USD', '2026-11-11T10:00:00Z'),
          row('sar-1', 'SAR', '2026-11-10T10:00:00Z'),
          row('usd-3', 'USD', '2026-12-10T10:00:00Z'),
        ];
      return true;
    });
    const fetcher = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const currency = url.searchParams.get('base');
        expect(init?.method).toBe('GET');
        expect(init?.body).toBeUndefined();
        expect(init?.credentials).toBe('omit');
        expect(init?.redirect).toBe('error');
        expect(init?.headers).toEqual({ accept: 'application/json' });
        expect([...url.searchParams.keys()].sort()).toEqual([
          'base',
          'from',
          'providers',
          'quotes',
          'to',
        ]);
        expect(url.search).not.toMatch(
          /workspace|client|amount|email|phone|token/i,
        );
        return response([
          {
            date: currency === 'SAR' ? '2026-11-09' : '2026-11-09',
            base: currency,
            quote: 'EGP',
            rate: currency === 'SAR' ? 14.4 : 54.2,
          },
        ]);
      },
    );

    await resolveFxSnapshots({
      rpc,
      fetchImpl: fetcher as typeof fetch,
      now: new Date('2027-01-01T00:00:00Z'),
      logError: vi.fn(),
    });

    expect(rpc).toHaveBeenCalledWith(
      'list_pending_package_reporting_fx_snapshots',
      { p_limit: FX_RESOLVER_BATCH_SIZE },
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(
      fetcher.mock.calls
        .map(([input]) => new URL(String(input)).searchParams.get('providers'))
        .sort(),
    ).toEqual(['CBE', 'CBE', 'SAMA']);
    expect(
      rpc.mock.calls.filter(
        ([name]) => name === 'save_package_reporting_fx_snapshot',
      ),
    ).toHaveLength(4);
  });

  it('leaves unsettled rows pending unless a publication proves the provider advanced', async () => {
    const pending = row('pending', 'USD', '2026-11-10T10:00:00Z');
    const settledByPublication = row(
      'publication',
      'SAR',
      '2026-11-10T10:00:00Z',
    );
    const rpc = vi
      .fn<Rpc>()
      .mockImplementation(async (name) =>
        name === 'list_pending_package_reporting_fx_snapshots'
          ? [pending, settledByPublication]
          : true,
      );
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const currency = new URL(String(input)).searchParams.get('base');
      return response(
        currency === 'SAR'
          ? [
              { date: '2026-11-09', base: currency, quote: 'EGP', rate: 14.3 },
              { date: '2026-11-10', base: currency, quote: 'EGP', rate: 14.4 },
            ]
          : [{ date: '2026-11-09', base: currency, quote: 'EGP', rate: 54.2 }],
      );
    });

    await resolveFxSnapshots({
      rpc,
      fetchImpl: fetcher as typeof fetch,
      now: new Date('2026-11-11T12:00:00Z'),
      logError: vi.fn(),
    });

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('save_package_reporting_fx_snapshot', {
      p_workspace_id: 'workspace-1',
      p_payment_event_id: 'publication',
      p_status: 'ready',
      p_provider_key: 'SAMA',
      p_rate: '14.3',
      p_publication_date: '2026-11-09',
    });
  });

  it.each([
    ['USD', 1000.01],
    ['SAR', 300.01],
  ] as const)(
    'keeps an implausible %s rate pending',
    async (currency, rate) => {
      const pending = row('out-of-bounds', currency, '2026-11-10T10:00:00Z');
      const rpc = vi
        .fn<Rpc>()
        .mockImplementation(async (name) =>
          name === 'list_pending_package_reporting_fx_snapshots'
            ? [pending]
            : true,
        );
      const fetcher = vi.fn(async () =>
        response([
          {
            date: '2026-11-09',
            base: currency,
            quote: 'EGP',
            rate,
          },
        ]),
      );

      await resolveFxSnapshots({
        rpc,
        fetchImpl: fetcher as typeof fetch,
        now: new Date('2027-01-01T00:00:00Z'),
        logError: vi.fn(),
      });

      expect(rpc).toHaveBeenCalledTimes(1);
    },
  );

  it('logs provider failures, leaves rows pending, and never throws', async () => {
    const rpc = vi
      .fn<Rpc>()
      .mockResolvedValueOnce([row('offline', 'USD', '2026-11-10T10:00:00Z')]);
    const logError = vi.fn();
    const fetcher = vi.fn(async () => {
      throw new Error('network unavailable');
    });

    await expect(
      resolveFxSnapshots({
        rpc,
        fetchImpl: fetcher as typeof fetch,
        now: new Date('2027-01-01T00:00:00Z'),
        logError,
      }),
    ).resolves.toMatchObject({ pending: 1 });
    expect(logError).toHaveBeenCalledWith(
      'fx_snapshot_provider_failed',
      'CBE',
      expect.any(String),
      expect.any(String),
    );
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('saves each ready event once and skips duplicates from a malformed fake batch', async () => {
    const duplicate = row('same-event', 'USD', '2026-11-10T10:00:00Z');
    const rpc = vi
      .fn<Rpc>()
      .mockImplementation(async (name) =>
        name === 'list_pending_package_reporting_fx_snapshots'
          ? [duplicate, duplicate]
          : true,
      );
    const fetcher = vi.fn(async () =>
      response([
        {
          date: '2026-11-09',
          base: 'USD',
          quote: 'EGP',
          rate: 54.2,
        },
      ]),
    );

    await resolveFxSnapshots({
      rpc,
      fetchImpl: fetcher as typeof fetch,
      now: new Date('2027-01-01T00:00:00Z'),
      logError: vi.fn(),
    });

    expect(
      rpc.mock.calls.filter(
        ([name]) => name === 'save_package_reporting_fx_snapshot',
      ),
    ).toHaveLength(1);
  });
});
