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
import type {
  WorkspaceDirectory,
  WorkspaceDirectoryQuery,
  WorkspaceDirectoryRow,
} from '../workspaces';
import type { StudioMember, WorkspaceStudio } from '../studio';
import { defaultFeatureState } from '../features';
import type { PackageStudioData } from '../packages';
import type { PlatformReport } from '../reports';
import type {
  EligibleEmployee,
  PayrollMonthState,
} from '../../workforce/payroll';
import type {
  PersonDetail,
  TeamDirectory,
  TeamMembership,
  TeamPerson,
  TeamQuery,
  TeamRole,
} from '../team';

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

export function showcaseDirectory(
  query: WorkspaceDirectoryQuery,
): WorkspaceDirectory {
  const base: WorkspaceDirectoryRow[] = [
    [
      'ws-nile',
      'Nile Strength Club',
      'nile-strength',
      1,
      9,
      3,
      142,
      '195330000',
      0,
      [142, 150],
      [9, 10],
      [3, 3],
    ],
    [
      'ws-zamalek',
      'Zamalek Performance',
      'zamalek-performance',
      1,
      6,
      2,
      98,
      '151046400',
      0,
      [98, 120],
      [6, 8],
      [2, 4],
    ],
    [
      'ws-riyadh',
      'Riyadh Online Coaching',
      'riyadh-online',
      1,
      4,
      1,
      61,
      '119578400',
      4,
      [61, null],
      [4, null],
      [1, null],
    ],
    [
      'ws-alex',
      'Alex Coastal Fitness',
      'alex-coastal',
      1,
      5,
      2,
      77,
      '94404000',
      0,
      [77, 70],
      [5, 6],
      [2, 2],
    ],
    [
      'ws-giza',
      'Giza Iron House',
      'giza-iron',
      1,
      3,
      1,
      34,
      '69229600',
      0,
      [34, 60],
      [3, 5],
      [1, 2],
    ],
    [
      'ws-sheikh',
      'Sheikh Zayed Studio',
      'sheikh-zayed',
      0,
      0,
      0,
      0,
      '0',
      0,
      [0, 40],
      [0, 4],
      [0, 1],
    ],
  ].map(
    (
      [id, name, slug, wo, tr, sa, clients, egp, pending, c, trn, sl],
      index,
    ) => ({
      id: id as string,
      name: name as string,
      slug: slug as string,
      createdAt: new Date(Date.UTC(2026, index * 2, 3)).toISOString(),
      clients: clients as number,
      staff: {
        workspace_owner: wo as number,
        trainer: tr as number,
        sales: sa as number,
      },
      collectedEgp: egp as string,
      pendingFx: pending as number,
      status: 'active' as const,
      capacity: {
        status: 'ready',
        seats: [
          {
            kind: 'clients',
            used: (c as number[])[0]!,
            limit: (c as (number | null)[])[1]!,
          },
          {
            kind: 'trainers',
            used: (trn as number[])[0]!,
            limit: (trn as (number | null)[])[1]!,
          },
          {
            kind: 'sales',
            used: (sl as number[])[0]!,
            limit: (sl as (number | null)[])[1]!,
          },
        ],
      },
    }),
  );
  const needle = query.q.trim().toLowerCase();
  let rows = needle
    ? base.filter(
        (row) =>
          row.name.toLowerCase().includes(needle) || row.slug.includes(needle),
      )
    : base;
  rows = [...rows].sort((a, b) =>
    query.sort === 'newest'
      ? b.createdAt.localeCompare(a.createdAt)
      : query.sort === 'collections'
        ? Number(BigInt(b.collectedEgp) - BigInt(a.collectedEgp))
        : a.name.localeCompare(b.name),
  );
  return {
    query,
    rows,
    total: rows.length,
    pageCount: 1,
    summary: { workspaces: 6, collecting: 5, createdThisMonth: 1 },
    reportingAvailable: true,
  };
}

export function showcaseStudio(id: string): WorkspaceStudio {
  const row =
    showcaseDirectory({
      q: '',
      sort: 'name',
      page: 1,
      status: 'active',
    }).rows.find((entry) => entry.id === id) ??
    showcaseDirectory({ q: '', sort: 'name', page: 1, status: 'active' })
      .rows[0]!;
  const money = showcaseCommandCenter('this');
  const people: [string, StudioMember['role']][] = [
    ['Omar Khaled', 'workspace_owner'],
    ['Salma Adel', 'trainer'],
    ['Youssef Hany', 'trainer'],
    ['Mona Ashraf', 'trainer'],
    ['Karim Fathy', 'sales'],
  ];
  return {
    workspace: {
      id: row.id,
      name: row.name,
      slug: row.slug,
      createdAt: row.createdAt,
      suspended: false,
      archived: false,
    },
    money: {
      ...money,
      workspaces: [],
      packages: [],
      attention: [],
    },
    allTimeEgp: row.collectedEgp,
    allTimePendingFx: row.pendingFx,
    members: people.map(([name, role], index) => ({
      userId: `u-${index}`,
      name,
      role,
      since: new Date(Date.UTC(2026, index, 10)).toISOString(),
    })),
    brandColor: '#0F766E',
    used: {
      clients: row.clients,
      trainers: row.staff.trainer,
      sales: row.staff.sales,
    },
    capacity: row.capacity,
    features: {
      status: 'ready',
      state: { ...defaultFeatureState(), leaderboard: false },
    },
  };
}

/* ---------- People (P7) ---------- */

const WS_NAME = Object.fromEntries(
  SHOWCASE_WORKSPACES.map((w) => [w.id, w.label]),
);

type FixturePerson = {
  id: string;
  name: string;
  role: TeamRole;
  createdAt: string;
  ws: { id: string; since: string; left?: string; clients?: number }[];
  salary?: {
    amountMinor: string;
    currency: string;
    market: 'Egypt' | 'International';
  };
};

const PEOPLE: FixturePerson[] = [
  {
    id: 'p-mariam',
    name: 'Mariam Samy',
    role: 'workspace_owner',
    createdAt: '2025-11-02T09:00:00Z',
    ws: [
      { id: 'ws-nile', since: '2025-11-02T09:00:00Z' },
      { id: 'ws-giza', since: '2026-03-14T09:00:00Z' },
    ],
  },
  {
    id: 'p-omar',
    name: 'Omar Fathy',
    role: 'trainer',
    createdAt: '2026-01-10T09:00:00Z',
    ws: [
      { id: 'ws-nile', since: '2026-01-10T09:00:00Z', clients: 24 },
      { id: 'ws-zamalek', since: '2026-04-01T09:00:00Z', clients: 11 },
      { id: 'ws-riyadh', since: '2026-06-20T09:00:00Z', clients: 7 },
    ],
    salary: { amountMinor: '1800000', currency: 'EGP', market: 'Egypt' },
  },
  {
    id: 'p-nour',
    name: 'Nour Hassan',
    role: 'trainer',
    createdAt: '2026-02-03T09:00:00Z',
    ws: [
      { id: 'ws-zamalek', since: '2026-02-03T09:00:00Z', clients: 31 },
      {
        id: 'ws-alex',
        since: '2025-12-01T09:00:00Z',
        left: '2026-05-30T09:00:00Z',
      },
    ],
    salary: { amountMinor: '2200000', currency: 'EGP', market: 'Egypt' },
  },
  {
    id: 'p-yara',
    name: 'Yara Adel',
    role: 'sales',
    createdAt: '2026-03-21T09:00:00Z',
    ws: [
      { id: 'ws-nile', since: '2026-03-21T09:00:00Z' },
      { id: 'ws-giza', since: '2026-03-21T09:00:00Z' },
    ],
    salary: { amountMinor: '950000', currency: 'EGP', market: 'Egypt' },
  },
  {
    id: 'p-khaled',
    name: 'Khaled Al-Otaibi',
    role: 'trainer',
    createdAt: '2026-04-11T09:00:00Z',
    ws: [{ id: 'ws-riyadh', since: '2026-04-11T09:00:00Z', clients: 18 }],
    salary: { amountMinor: '450000', currency: 'USD', market: 'International' },
  },
  {
    id: 'p-hana',
    name: 'Hana Mostafa',
    role: 'workspace_owner',
    createdAt: '2026-05-05T09:00:00Z',
    ws: [{ id: 'ws-zamalek', since: '2026-05-05T09:00:00Z' }],
  },
  {
    id: 'p-tarek',
    name: 'Tarek Nabil',
    role: 'sales',
    createdAt: '2026-06-17T09:00:00Z',
    ws: [{ id: 'ws-alex', since: '2026-06-17T09:00:00Z' }],
    salary: { amountMinor: '800000', currency: 'EGP', market: 'Egypt' },
  },
  {
    id: 'p-salma',
    name: 'Salma Ibrahim',
    role: 'trainer',
    createdAt: '2026-08-09T09:00:00Z',
    ws: [{ id: 'ws-giza', since: '2026-08-09T09:00:00Z', clients: 0 }],
    salary: { amountMinor: '1500000', currency: 'EGP', market: 'Egypt' },
  },
  {
    id: 'p-amr',
    name: 'Amr Zaki',
    role: 'trainer',
    createdAt: '2025-10-01T09:00:00Z',
    ws: [
      {
        id: 'ws-alex',
        since: '2025-10-01T09:00:00Z',
        left: '2026-09-15T09:00:00Z',
      },
    ],
  },
  {
    id: 'p-laila',
    name: 'Laila Kamal',
    role: 'workspace_owner',
    createdAt: '2026-09-28T09:00:00Z',
    ws: [
      { id: 'ws-alex', since: '2026-09-28T09:00:00Z' },
      { id: 'ws-riyadh', since: '2026-10-02T09:00:00Z' },
    ],
  },
];

function toPerson(p: FixturePerson): TeamPerson {
  const memberships: TeamMembership[] = p.ws
    .map((w) => ({
      workspaceId: w.id,
      workspaceName: WS_NAME[w.id] ?? '—',
      active: !w.left,
      grantedAt: w.since,
      revokedAt: w.left ?? null,
      activeClients: p.role === 'trainer' && !w.left ? (w.clients ?? 0) : null,
    }))
    .sort((a, b) => Number(b.active) - Number(a.active));
  return {
    userId: p.id,
    name: p.name,
    role: p.role,
    createdAt: p.createdAt,
    memberships,
    activeClients:
      p.role === 'trainer'
        ? memberships.reduce((sum, m) => sum + (m.activeClients ?? 0), 0)
        : null,
  };
}

export function showcaseTeam(query: TeamQuery): TeamDirectory {
  const inWorkspace = (p: FixturePerson) =>
    !query.workspace || p.ws.some((w) => w.id === query.workspace && !w.left);
  const scoped = PEOPLE.filter(inWorkspace);
  const rows = scoped
    .filter((p) => query.role === 'all' || p.role === query.role)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toPerson);
  const count = (role: TeamRole) =>
    scoped.filter((p) => p.role === role).length;
  return {
    query,
    rows,
    total: rows.length,
    pageCount: 1,
    summary: {
      workspace_owner: count('workspace_owner'),
      trainer: count('trainer'),
      sales: count('sales'),
    },
    searchAvailable: false,
    workspaceName: query.workspace ? (WS_NAME[query.workspace] ?? null) : null,
  };
}

export function showcasePerson(id: string): PersonDetail | null {
  const found = PEOPLE.find((p) => p.id === id);
  if (!found) return null;
  const person = toPerson(found);
  return {
    person,
    compensation:
      found.role === 'workspace_owner'
        ? { status: 'not_applicable' }
        : {
            status: 'ready',
            amountMinor: found.salary?.amountMinor ?? null,
            currency: found.salary?.currency ?? null,
            market: found.salary?.market ?? null,
            effectiveMonth: '2026-12-01',
          },
    canDeactivate:
      found.role === 'trainer' && person.memberships.some((m) => m.active),
  };
}

export const SHOWCASE_PICKER = SHOWCASE_WORKSPACES.map((w) => ({
  id: w.id,
  name: w.label,
}));

/* ---------- Packages (P9-1) ---------- */

export function showcasePackages(): PackageStudioData {
  const categories: PackageStudioData['categories'] = [
    { id: 'pkg-eg-yr', market: 'Egypt', type: 'Year-round' },
    { id: 'pkg-eg-pr', market: 'Egypt', type: 'Promotional' },
    { id: 'pkg-in-yr', market: 'International', type: 'Year-round' },
    { id: 'pkg-in-pr', market: 'International', type: 'Promotional' },
  ];
  const offers: PackageStudioData['offers'] = [];
  const versions: PackageStudioData['versions'] = [];
  const names = ['Steady Activity', 'Strength and Fitness', 'Elite Coaching'];
  const base = [150000, 240000, 390000];
  let n = 0;
  for (const tier of [1, 2, 3] as const)
    for (const months of [1, 3, 6, 12]) {
      if (tier === 3 && months === 1) continue;
      n += 1;
      const offerId = `offer-${n}`;
      const price =
        Math.round(
          (base[tier - 1]! * months * (months >= 6 ? 0.85 : 1)) / 1000,
        ) * 1000;
      offers.push({
        id: offerId,
        packageId: 'pkg-eg-yr',
        tier,
        durationDays: months * 30,
        durationMonths: months,
        available: !(tier === 1 && months === 12),
        currentVersionId: `v-${n}-2`,
      });
      versions.push(
        {
          id: `v-${n}-1`,
          offerId,
          version: 1,
          nameAr: names[tier - 1]!,
          nameEn: names[tier - 1]!,
          priceMinor: String(Math.round(price * 0.9)),
          currency: 'EGP',
          durationDays: months * 30,
          durationMonths: months,
          publishedAt: '2026-03-01T09:00:00Z',
          commissionBp: 1000,
        },
        {
          id: `v-${n}-2`,
          offerId,
          version: 2,
          nameAr: names[tier - 1]!,
          nameEn: names[tier - 1]!,
          priceMinor: String(price),
          currency: 'EGP',
          durationDays: months * 30,
          durationMonths: months,
          publishedAt: '2026-09-15T09:00:00Z',
          commissionBp: tier === 3 ? 1250 : 1000,
        },
      );
    }
  offers.push({
    id: 'offer-in-1',
    packageId: 'pkg-in-yr',
    tier: 2,
    durationDays: 90,
    durationMonths: 3,
    available: true,
    currentVersionId: 'v-in-1',
  });
  versions.push({
    id: 'v-in-1',
    offerId: 'offer-in-1',
    version: 1,
    nameAr: 'Online Strength',
    nameEn: 'Online Strength',
    priceMinor: '24900',
    currency: 'USD',
    durationDays: 90,
    durationMonths: 3,
    publishedAt: '2026-10-01T09:00:00Z',
    commissionBp: 800,
  });
  return {
    workspaceId: 'ws-nile',
    workspaceName: 'Nile Strength Club',
    categories,
    offers,
    versions,
    tierNames: {
      1: { ar: 'Silver', en: 'Silver' },
      2: { ar: 'Gold', en: 'Gold' },
      3: { ar: 'Platinum', en: 'Platinum' },
    },
  };
}

/** P9-4 showcase: synthetic payroll people and one employee-month with salary + inputs. */
export function showcasePayroll(): {
  employees: EligibleEmployee[];
  month: string;
  state: PayrollMonthState;
} {
  const names = [
    ['Omar Hassan', 'trainer'],
    ['Mariam Adel', 'trainer'],
    ['Youssef Nabil', 'sales'],
    ['Salma Fathy', 'trainer'],
    ['Karim Ezzat', 'sales'],
    ['Nour El-Sayed', 'trainer'],
    ['Hana Mostafa', 'trainer'],
    ['Ahmed Samir', 'sales'],
  ] as const;
  return {
    employees: names.map(([displayName, role], i) => ({
      userId: `pr-${i + 1}`,
      displayName,
      role,
    })),
    month: '2026-12',
    state: {
      salary: {
        id: 'sal-1',
        revision: 2,
        amountMinor: '1800000',
        currency: 'EGP',
        market: 'Egypt',
        afterApproval: false,
      },
      inputs: [
        {
          id: 'in-1',
          category: 'incentive',
          amountMinor: '250000',
          currency: 'EGP',
          afterApproval: false,
        },
        {
          id: 'in-2',
          category: 'deduction',
          amountMinor: '50000',
          currency: 'EGP',
          afterApproval: false,
        },
      ],
      snapshot: null,
      approval: null,
    },
  };
}

/** P9-3 showcase: one synthetic month across the showcase workspaces. */
export function showcaseReport(): PlatformReport {
  const rows = SHOWCASE_WORKSPACES.slice(0, 6).map((w, i) => ({
    id: w.id,
    name: w.label,
    revenueMinor: String(
      [4_825_000_00, 3_110_500_00, 1_984_000_00, 942_250_00, 310_000_00, 0][i],
    ),
    clients: [142, 97, 66, 31, 12, 3][i]!,
    subscriptions: [151, 101, 70, 33, 12, 3][i]!,
    pendingFx: [0, 2, 0, 1, 0, 0][i]!,
  }));
  return {
    month: '2026-12',
    current: '2026-12',
    totals: {
      revenueConvertedEgpMinor: String(11_171_750_00 + 0),
      clientCount: 351,
      subscriptionCount: 370,
      pendingFxCount: 3,
    },
    workspaces: rows,
    quietCount: Math.max(SHOWCASE_WORKSPACES.length - rows.length, 0),
    unlistedMinor: '0',
    categories: [
      {
        market: 'Egypt',
        type: 'Year-round',
        revenueMinor: '623750000',
        subscriptions: 214,
        pendingFx: 0,
      },
      {
        market: 'International',
        type: 'Year-round',
        revenueMinor: '318000000',
        subscriptions: 96,
        pendingFx: 3,
      },
      {
        market: 'Egypt',
        type: 'Promotional',
        revenueMinor: '175425000',
        subscriptions: 60,
        pendingFx: 0,
      },
    ],
  };
}
