/**
 * Showcase fixtures (T3-3). SYNTHETIC ONLY — rendered exclusively under /showcase/trainer, which
 * 404s unless LIFTER_SHOWCASE=1. Times are relative to `now` so countdowns stay meaningful.
 */
import type { PaletteClient } from '../../app/(app)/trainer-actions';
import type { StaffNotice } from '../progress-coaching/food-replacement/notice-projection';
import type { TodayData, WorkItem } from './model';

export const SHOWCASE_WORKSPACES = [
  { id: '00000000-0000-4000-8000-0000000000a1', label: 'Nile Strength Club' },
  {
    id: '00000000-0000-4000-8000-0000000000a2',
    label: 'Zamalek Performance Lab',
  },
] as const;

const WS = SHOWCASE_WORKSPACES[0].id;
const H = 3_600_000;

const PEOPLE: Array<[string, string, boolean]> = [
  ['c01', 'Mariam Adel', true],
  ['c02', 'Omar Khaled', true],
  ['c03', 'Youssef Hany', true],
  ['c04', 'Nour El-Sayed', true],
  ['c05', 'Salma Fathy', true],
  ['c06', 'Karim Mostafa', false],
  ['c07', 'Habiba Tarek', true],
  ['c08', 'Ahmed Samir', false],
  ['c09', 'Laila Hassan', true],
  ['c10', 'Mostafa Ibrahim', true],
  ['c11', 'Farida Nabil', false],
  ['c12', 'Ziad Ashraf', true],
];
const ARABIC: Record<string, string> = {
  c01: 'مريم عادل',
  c02: 'عمر خالد',
  c03: 'يوسف هاني',
  c04: 'نور السيد',
  c05: 'سلمى فتحي',
  c06: 'كريم مصطفى',
  c07: 'حبيبة طارق',
  c08: 'أحمد سمير',
  c09: 'ليلى حسن',
  c10: 'مصطفى إبراهيم',
  c11: 'فريدة نبيل',
  c12: 'زياد أشرف',
};

const idOf = (key: string) =>
  `00000000-0000-4000-8000-000000000${key.slice(1).padStart(3, '0')}`;

export function showcaseClients(locale: string): PaletteClient[] {
  return PEOPLE.map(([key, name, mine]) => ({
    id: idOf(key),
    name: locale === 'ar' ? ARABIC[key]! : name,
    mine,
  }));
}

function item(
  locale: string,
  key: string,
  kind: WorkItem['kind'],
  now: number,
  dueInHours: number | null,
  eventAgoHours: number | null,
  detail?: string,
): WorkItem {
  const person = PEOPLE.find(([k]) => k === key)!;
  return {
    id: `${kind}:${key}:${dueInHours}`,
    kind,
    clientId: idOf(key),
    clientName: locale === 'ar' ? ARABIC[key]! : person[1],
    mine: person[2],
    dueAt:
      dueInHours === null ? null : new Date(now + dueInHours * H).toISOString(),
    eventAt:
      eventAgoHours === null
        ? null
        : new Date(now - eventAgoHours * H).toISOString(),
    href: '#',
    plan: kind === 'plan' ? { workout: null, nutrition: null } : undefined,
    detail,
  };
}

export type TodayScenario = 'busy' | 'calm' | 'new' | 'partial';

export function showcaseToday(
  scenario: TodayScenario,
  locale: string,
  now = Date.now(),
): TodayData {
  const ar = locale === 'ar';
  const base: TodayData = {
    workspaceId: WS,
    trainerName: ar ? 'نادين' : 'Nadine',
    now: new Date(now).toISOString(),
    items: [],
    load: {
      active: 14,
      frozen: 2,
      expiring: 3,
      waiting: 2,
      expired: 1,
      total: 22,
    },
    partial: false,
    hasAssignments: true,
  };
  if (scenario === 'new')
    return {
      ...base,
      load: {
        active: 0,
        frozen: 0,
        expiring: 0,
        waiting: 0,
        expired: 0,
        total: 0,
      },
      hasAssignments: false,
    };
  if (scenario === 'calm')
    return {
      ...base,
      items: [
        item(locale, 'c09', 'plan', now, 70, null),
        item(locale, 'c12', 'awaiting', now, null, 5),
      ],
    };
  const items = [
    item(locale, 'c01', 'followup', now, -5, 29),
    item(locale, 'c02', 'plan', now, -26, null),
    item(locale, 'c06', 'followup', now, -2, 26),
    item(locale, 'c03', 'followup', now, 3, 21),
    item(locale, 'c04', 'plan', now, 7.5, null),
    item(
      locale,
      'c05',
      'food',
      now,
      null,
      4,
      ar
        ? 'ممكن بديل للشوفان في الفطار؟ معدتي بتتعب منه.'
        : 'Can I swap the oats at breakfast? They upset my stomach.',
    ),
    item(
      locale,
      'c08',
      'food',
      now,
      null,
      20,
      ar
        ? 'مش لاقي جبنة قريش هنا.'
        : 'I can’t find cottage cheese where I live.',
    ),
    item(locale, 'c07', 'plan', now, 30, null),
    item(locale, 'c10', 'plan', now, 54, null),
    item(locale, 'c11', 'followup', now, 20, 4),
    item(locale, 'c09', 'plan', now, 100, null),
    item(locale, 'c12', 'awaiting', now, null, 9),
    item(locale, 'c03', 'awaiting', now, null, 30),
  ];
  return { ...base, items, partial: scenario === 'partial' };
}

export function showcaseNotices(
  locale: string,
  now = Date.now(),
): StaffNotice[] {
  const ar = locale === 'ar';
  return [
    {
      noticeId: 'n1',
      workspaceId: WS,
      kind: 'food_replacement_open',
      requestId: 'r1',
      createdAt: new Date(now - 4 * H).toISOString(),
      readAt: null,
    },
    {
      noticeId: 'n2',
      workspaceId: WS,
      kind: 'subscription_expiring_t3',
      requestId: 's1',
      createdAt: new Date(now - 26 * H).toISOString(),
      readAt: null,
      clientName: ar ? 'زياد أشرف' : 'Ziad Ashraf',
      expiryDate: ar ? '17 ديسمبر' : '17 Dec',
    },
    {
      noticeId: 'n3',
      workspaceId: WS,
      kind: 'monthly_quality_reminder',
      requestId: 'q1',
      createdAt: new Date(now - 72 * H).toISOString(),
      readAt: new Date(now - 70 * H).toISOString(),
    },
  ];
}
