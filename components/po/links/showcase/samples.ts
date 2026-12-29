/** Invented offers and links. No name, price or date here is a client's. */
import {
  EVERYTHING,
  ROWS,
  type Link,
  type LinksFirst,
  type LinksPage,
  type LinksQuery,
} from '../../../../lib/platform-owner/registration-links';
import type { LinkOffer } from '../../../../lib/registration-links/list-model';

const LEVEL = { 1: 'Essential', 2: 'Plus', 3: 'Elite' } as const;
type Row = [1 | 2 | 3, number, number, string, string?];
const ROWS_OF: Row[] = [
  [1, 1, 900, 'EGP'],
  [1, 3, 2400, 'EGP'],
  [1, 6, 4200, 'EGP'],
  [2, 1, 1400, 'EGP'],
  [2, 3, 3600, 'EGP'],
  [2, 6, 6300, 'EGP'],
  [2, 12, 10800, 'EGP'],
  [3, 1, 2200, 'EGP'],
  [3, 6, 10200, 'EGP'],
  [3, 12, 18000, 'EGP'],
  [2, 3, 3150, 'EGP', 'New Year'],
  [2, 6, 5400, 'EGP', 'New Year'],
  [1, 3, 120, 'USD'],
  [2, 3, 180, 'USD'],
  [2, 6, 300, 'USD'],
];
export const OFFERS: LinkOffer[] = ROWS_OF.map(
  ([tierRank, months, price, currency, season], i) => {
    const name = season ? `${season} ${LEVEL[tierRank]}` : LEVEL[tierRank];
    return {
      versionId: `v-${i}`,
      nameEn: name,
      nameAr: name,
      market: currency === 'EGP' ? 'Egypt' : 'International',
      tier: { ar: LEVEL[tierRank], en: LEVEL[tierRank] },
      tierRank,
      durationDays: months * 30,
      durationMonths: months,
      priceMinor: String(price * 100),
      currency,
      commissionBp: 1000,
    };
  },
);
const H = 36e5;
const NAMES = [
  'سلمى عادل',
  'Mariam Adel',
  'عبدالرحمن محمد عبدالفتاح الشرقاوي',
  'Omar Khaled',
  'م',
];
const links = (n: number): Link[] =>
  Array.from({ length: n }, (_, i): Link => {
    const o = OFFERS[(i * 4 + 4) % OFFERS.length]!;
    const made = Date.now() - (i * 9 + 1) * H;
    const used = i % 3 === 2 || i > 12;
    const over = made + 24 * H < Date.now();
    const iso = (t: number) => new Date(t).toISOString();
    return {
      id: `l-${i}`,
      package_version_id: o.versionId,
      name_en: o.nameEn,
      name_ar: o.nameAr,
      market: o.market,
      tier_rank: o.tierRank,
      duration_days: o.durationDays,
      duration_months: o.durationMonths,
      price_minor: o.priceMinor,
      currency: o.currency,
      commission_rate_bp: 1000,
      created_at: iso(made),
      expires_at: iso(made + 24 * H),
      valid_until: iso(made + 24 * H),
      opened_at: i % 2 || used ? iso(made + 0.4 * H) : null,
      consumed_at: used ? iso(made + 0.9 * H) : null,
      status: used ? 'consumed' : over ? 'expired' : i % 2 ? 'opened' : 'valid',
      note: i === 1 ? 'صاحبة سلمى، كلمتني على الواتساب' : null,
      by: 'Mona Nabil',
      client: used
        ? {
            id: `c-${i}`,
            name: NAMES[i % NAMES.length]!,
            approval: i % 2 ? 'approved' : 'waiting',
          }
        : null,
      installments:
        i % 4 === 1
          ? [0, 30, 60].map((due_offset_days, seq) => ({
              seq: seq + 1,
              amount_minor: String(Math.round(Number(o.priceMinor) / 3)),
              due_offset_days,
            }))
          : [],
    };
  });
const isOpen = (l: Link) => l.status === 'valid' || l.status === 'opened';
const inTab = (l: Link, tab: LinksQuery['tab']) =>
  tab === 'all' || (tab === 'open' ? isOpen(l) : l.status === tab);
export function pageFor(scene: string, q: LinksQuery): LinksPage {
  const all = links(scene === 'empty' ? 0 : scene === 'many' ? 24 : 14);
  const term = q.search.trim().toLowerCase();
  const pool = all.filter(
    (l) =>
      inTab(l, q.tab) &&
      (!term ||
        `${l.name_en} ${l.client?.name ?? ''} ${l.note ?? ''}`
          .toLowerCase()
          .includes(term)),
  );
  const list = pool.filter(
    (l) =>
      (!q.payment || (q.payment === 'single') === !l.installments.length) &&
      (!q.market || l.market === q.market) &&
      (!q.currency || l.currency === q.currency) &&
      (!q.duration || l.duration_days === q.duration),
  );
  const count = (f: (l: Link) => string) => {
    const out: Record<string, number> = {};
    for (const l of pool) out[f(l)] = (out[f(l)] ?? 0) + 1;
    return out;
  };
  const used = scene === 'daily' ? 50 : all.filter((_, i) => i < 3).length;
  return {
    now: new Date().toISOString(),
    total: list.length,
    page: q.page,
    page_size: ROWS,
    pool: pool.length,
    first_day: all.at(-1)?.created_at.slice(0, 10) ?? null,
    counts: {
      all: all.length,
      open: all.filter(isOpen).length,
      consumed: all.filter((l) => l.status === 'consumed').length,
      expired: all.filter((l) => l.status === 'expired').length,
    },
    currencies: ['EGP', 'USD'],
    durations: [30, 90, 180, 360],
    months: { 30: 1, 90: 3, 180: 6, 360: 12 },
    facets: {
      payment: count((l) =>
        l.installments.length ? 'installments' : 'single',
      ),
      market: count((l) => l.market ?? ''),
      currency: count((l) => l.currency),
      duration: count((l) => String(l.duration_days)),
    },
    days: count((l) => l.created_at.slice(0, 10)),
    items: list.slice((q.page - 1) * ROWS, q.page * ROWS),
    next: all.filter(isOpen).at(-1) ?? null,
    waiting: all.filter((l) => l.client?.approval === 'waiting').length,
    most: 'v-5',
    can: { links: true, split: true },
    room: { limit: 60, used: 48, waiting: 2 },
    allowance: {
      used,
      limit: 50,
      free_at: used >= 50 ? new Date(Date.now() + 5 * H).toISOString() : null,
    },
  };
}
export const firstFor = (scene: string): LinksFirst | null =>
  scene === 'failed'
    ? null
    : {
        page: pageFor(scene, EVERYTHING),
        offers: scene === 'none' ? [] : OFFERS,
        messages: {
          chosen: null,
          list: [
            {
              id: 'm-1',
              name: 'رد الواتساب',
              ar: [
                'أهلًا، ده لينك التسجيل في ',
                { v: 'workspace' },
                '.\n',
                { v: 'package' },
                ' بـ ',
                { v: 'price' },
                '.\n',
                { v: 'link' },
              ],
              en: [
                'Hi, here is your link to join ',
                { v: 'workspace' },
                '.\n',
                { v: 'link' },
              ],
            },
          ],
        },
        host: 'app.example.com/register/',
      };
