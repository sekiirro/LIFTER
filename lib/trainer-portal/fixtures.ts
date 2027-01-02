/**
 * Showcase fixtures (T3-3). SYNTHETIC ONLY — rendered exclusively under /showcase/trainer, which
 * 404s unless LIFTER_SHOWCASE=1. Times are relative to `now` so countdowns stay meaningful.
 */
import type { PaletteClient } from '../../app/(app)/trainer-actions';
import type { StaffNotice } from '../progress-coaching/food-replacement/notice-projection';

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
