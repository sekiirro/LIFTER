import { describe, expect, it } from 'vitest';
import {
  buildPlatformReport,
  shareOf,
  toCsv,
} from '../../../lib/platform-owner/reports';

const ws = (id: string, revenue: string, subs = 0, pending = 0) => ({
  workspaceId: id,
  workspaceName: id.toUpperCase(),
  revenueConvertedEgpMinor: revenue,
  subscriptionCount: subs,
  clientCount: subs,
  pendingFxCount: pending,
});

describe('platform reports model', () => {
  it('keeps active workspaces, ranks by exact revenue and reconciles unlisted revenue', () => {
    const report = buildPlatformReport(
      {
        status: 'ok',
        period: '2026-12',
        breakdown: 'package',
        totals: {
          revenueConvertedEgpMinor: '90000000000000000010',
          subscriptionCount: 3,
          clientCount: 3,
          pendingFxCount: 1,
        },
        workspaceAggregates: [
          ws('a', '5'),
          ws('b', '90000000000000000000', 1),
          ws('quiet', '0'),
          ws('fx', '0', 1, 1),
        ],
        breakdowns: [
          {
            key: 'p1',
            label: '',
            package: { id: 'p1', market: 'Egypt', type: 'Year-round' },
            revenueConvertedEgpMinor: '3',
            subscriptionCount: 1,
            clientCount: 1,
          },
          {
            key: 'p2',
            label: '',
            package: { id: 'p2', market: 'Egypt', type: 'Year-round' },
            revenueConvertedEgpMinor: '4',
            subscriptionCount: 1,
            clientCount: 1,
          },
          {
            key: 'p3',
            label: '',
            package: null,
            revenueConvertedEgpMinor: '100',
            subscriptionCount: 1,
            clientCount: 1,
          },
          {
            key: 'p4',
            label: '',
            package: { id: 'p4', market: 'International', type: 'Promotional' },
            revenueConvertedEgpMinor: '0',
            subscriptionCount: 0,
            clientCount: 0,
          },
        ],
      },
      '2026-12',
      '2026-12',
    );
    expect(report.workspaces.map((w) => w.id)).toEqual(['b', 'a', 'fx']);
    expect(report.quietCount).toBe(1);
    expect(report.unlistedMinor).toBe('5');
    expect(report.categories).toEqual([
      {
        market: 'Egypt',
        type: 'Year-round',
        revenueMinor: '7',
        subscriptions: 2,
        pendingFx: 0,
      },
      {
        market: '—',
        type: '—',
        revenueMinor: '100',
        subscriptions: 1,
        pendingFx: 0,
      },
    ]);
  });

  it('computes display shares without float money', () => {
    expect(shareOf('1', '4')).toBe(0.25);
    expect(shareOf('5', '0')).toBe(0);
  });

  it('writes CSV that spreadsheets will not execute', () => {
    expect(
      toCsv([
        ['name', 'n'],
        ['=HYPERLINK("x")', 3],
        ['a,b', -2],
      ]),
    ).toBe('name,n\r\n"\'=HYPERLINK(""x"")",3\r\n"a,b",-2');
  });
});
