/**
 * Platform Owner showcase fixtures (prompt3 Stage A). Synthetic only: imported by
 * /showcase/platform/** and never by production routes. Every surface that renders them shows the
 * preview banner; nothing here is ever presented as a saved or real mutation.
 */
import type { WorkspaceOption } from '../../../components/shell/wo/types';
import {
  buildTrend,
  type CommandCenterModel,
  type CommandCenterPeriod,
} from '../command-center';

export const SHOWCASE_WORKSPACES: WorkspaceOption[] = [
  { id: 'ws-nile', label: 'Nile Strength Club' },
  { id: 'ws-zamalek', label: 'Zamalek Performance' },
  { id: 'ws-alex', label: 'Alex Coastal Fitness' },
  { id: 'ws-riyadh', label: 'Riyadh Online Coaching' },
  { id: 'ws-giza', label: 'Giza Iron House' },
];

const NET_BY_MONTH: Record<string, string> = {
  '2026-01': '41250000',
  '2026-02': '43800000',
  '2026-03': '47120000',
  '2026-04': '45900000',
  '2026-05': '52340000',
  '2026-06': '55010000',
  '2026-07': '53880000',
  '2026-08': '58760000',
  '2026-09': '61230000',
  '2026-10': '63900000',
  '2026-11': '66420000',
  '2026-12': '38750000',
};

export function showcaseCommandCenter(
  period: CommandCenterPeriod,
): CommandCenterModel {
  const month =
    period === 'all' ? null : period === 'last' ? '2026-11' : '2026-12';
  const egp = month ? (NET_BY_MONTH[month] ?? '0') : '629360000';
  const usdNet = month === '2026-11' ? '214500' : month ? '126000' : '1980000';
  const trend = buildTrend(
    Object.entries(NET_BY_MONTH).flatMap(([m, value]) => [
      {
        month: m,
        currency: 'EGP',
        collection_minor: value,
        reversal_minor: '0',
        refund_minor: '0',
        commission_minor: '0',
        converted_egp_exact: null,
        converted_egp_minor: value,
        converted_commission_egp_exact: null,
        converted_commission_egp_minor: null,
        pending_fx_count: 0,
      },
    ]),
    month ?? '2026-12',
  );
  return {
    month,
    previousMonth: month ? (month === '2026-12' ? '2026-11' : '2026-10') : null,
    currencies: [
      {
        currency: 'EGP',
        collected: (BigInt(egp) + 1240000n).toString(),
        reversals: '-340000',
        refunds: '-900000',
        net: egp,
        commissions: (BigInt(egp) / 20n).toString(),
        convertedEgp: egp,
        pendingFx: 0,
      },
      {
        currency: 'USD',
        collected: usdNet,
        reversals: '0',
        refunds: '0',
        net: usdNet,
        commissions: (BigInt(usdNet) / 20n).toString(),
        convertedEgp: null,
        pendingFx: 4,
      },
      {
        currency: 'SAR',
        collected: '180000',
        reversals: '0',
        refunds: '-30000',
        net: '150000',
        commissions: '7500',
        convertedEgp: '2010000',
        pendingFx: 0,
      },
    ],
    converted: {
      egpMinor: (BigInt(egp) + 2010000n).toString(),
      pendingFx: 4,
    },
    previous: month
      ? {
          egpMinor: NET_BY_MONTH[month === '2026-12' ? '2026-11' : '2026-10']!,
          pendingFx: 0,
        }
      : null,
    trend,
    workspaces: [
      ['ws-nile', 'Nile Strength Club', 0.31],
      ['ws-zamalek', 'Zamalek Performance', 0.24],
      ['ws-riyadh', 'Riyadh Online Coaching', 0.19],
      ['ws-alex', 'Alex Coastal Fitness', 0.15],
      ['ws-giza', 'Giza Iron House', 0.11],
    ].map(([id, name, share]) => ({
      id: id as string,
      name: name as string,
      convertedEgp: String(Math.round(Number(egp) * (share as number))),
      pendingFx: id === 'ws-riyadh' ? 4 : 0,
      net:
        id === 'ws-riyadh'
          ? [{ currency: 'USD', amount: usdNet }]
          : [
              {
                currency: 'EGP',
                amount: String(Math.round(Number(egp) * (share as number))),
              },
            ],
      newClients: Math.round(40 * (share as number)),
      newSubscriptions: Math.round(46 * (share as number)),
    })),
    activeWorkspaceCount: 5,
    workspaceTotal: 6,
    packages: [
      ['pkg-1', 'Egypt · Year-round', 0.46],
      ['pkg-2', 'Egypt · Promotional', 0.29],
      ['pkg-3', 'International · Year-round', 0.17],
      ['pkg-4', 'International · Promotional', 0.08],
    ].map(([id, label, share]) => ({
      id: id as string,
      label: label as string,
      convertedEgp: String(Math.round(Number(egp) * (share as number))),
      share: share as number,
      newClients: Math.round(40 * (share as number)),
    })),
    counts: month
      ? { newClients: 38, newSubscriptions: 44 }
      : { newClients: 412, newSubscriptions: 497 },
    allTimeCounts: { clients: 412, subscriptions: 497 },
    attention: [
      { kind: 'fx', status: 'ready', count: 4, href: '/reports' },
      { kind: 'approvals', status: 'ready', count: 7, href: '/approvals' },
      { kind: 'capacity', status: 'ready', count: 1, href: '/workspaces' },
      { kind: 'payroll', status: 'ready', count: 2, href: '/payroll' },
      { kind: 'overdue', status: 'ready', count: 0, href: '/payments' },
    ],
  };
}
