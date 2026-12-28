/**
 * The Deck of somebody who owns one workspace or a few. There is no level above them, so nothing here names a platform:
 * no platform page, no other people's workspaces, no salary, no Platform Owner action. The drawing is the shared one.
 */
import { House, MessageCircleReply, Zap } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { PriorityItem } from '../../../lib/priorities/contract';
import { copyFor, toRow } from '../../../lib/priorities/model';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { clientsText, deckCopies, type DeckCopy } from './copy';
import {
  pageLabel,
  pageWords,
  type DeckKey,
  type Place,
  type Waiting,
} from './core';
import type { DeckPlan, Group } from './plan';

/** One thing that waits in an own workspace. `who` is whose turn it is: the owner's, or a coach's. */
export type OwnerItem = Omit<PoPriority, 'kind'> & {
  kind: PriorityItem['kind'];
  who: 'you' | { id: string; name: string };
  person?: string;
  source: PriorityItem;
  facts?: { trainer: string | null; packageName: string | null };
};
/* The feed's own kinds differ from the platform's; this is the one place that knows. */
const mine = (d: PoPriority) => d as unknown as OwnerItem;
const yours = (d: PoPriority) => mine(d).who === 'you';

/** Daily places first and in the order of the phone's tabs; the card is their heading. */
const MENU: readonly Group[] = [
  { items: ['home', 'priorities', 'clients', 'reports', 'payments'] },
  {
    label: 'gRegistration',
    items: ['approvals', 'registrationLinks', 'forms', 'packages'],
  },
  { label: 'gCoaches', items: ['followups', 'people', 'leaderboard'] },
  {
    label: 'gLibrary',
    items: [
      'exerciseLibrary',
      'workoutTemplates',
      'foodLibrary',
      'nutritionTemplates',
    ],
  },
  { items: ['settings'] },
];
/**
 * Money opens on Revenue, which leads on to Payments and Reports, until the merged Money page exists (owner decision 2,
 * stream D). Then this becomes '/reports' and '/revenue' leads there.
 */
const MONEY = '/revenue';
const PATHS: Partial<Record<DeckKey, string>> = {
  home: '/',
  priorities: '/priority',
  clients: '/clients',
  reports: MONEY,
  payments: '/payments',
  approvals: '/registration-approvals',
  registrationLinks: '/registration-links',
  forms: '/forms',
  packages: '/packages',
  followups: '/trainer-check-ins',
  people: '/team',
  leaderboard: '/workspace-leaderboard',
  exerciseLibrary: '/exercise-library',
  workoutTemplates: '/workout-templates',
  foodLibrary: '/food-library',
  nutritionTemplates: '/nutrition-templates',
  settings: '/settings',
};
/** Addresses that lead to one of these places. */
const ALSO: readonly (readonly [string, DeckKey])[] = [
  ['/reports', 'reports'],
  ['/workforce/check-ins', 'followups'],
  ['/workforce', 'people'],
  ['/branding', 'settings'],
];
const KEYS = Object.keys(PATHS) as DeckKey[];
/** The Platform Owner's letters wherever the page is the same one. */
const LETTERS: Partial<Record<DeckKey, string>> = {
  home: 'H',
  priorities: 'P',
  clients: 'C',
  reports: 'R',
  payments: 'Y',
  approvals: 'A',
  registrationLinks: 'L',
  forms: 'Q',
  packages: 'K',
  followups: 'F',
  people: 'T',
  leaderboard: 'B',
  exerciseLibrary: 'E',
  workoutTemplates: 'X',
  foodLibrary: 'D',
  nutritionTemplates: 'N',
  settings: 'S',
};
const label = (key: DeckKey, locale: Locale) => {
  if (key === 'home') return locale === 'ar' ? 'الرئيسية' : 'Home';
  if (key === 'followups') return locale === 'ar' ? 'المتابعات' : 'Follow-ups';
  if (key === 'people') return locale === 'ar' ? 'الفريق' : 'Team';
  return pageLabel(key, locale);
};
const EXTRA: Partial<Record<DeckKey, string>> = {
  home: 'dashboard overview نظرة عامة',
  priorities: 'waiting late مستني متأخر',
  clients: 'members people مشتركين ناس',
  reports: 'revenue finance reports ايراد ايرادات تقارير ماليات',
  payments: 'invoices installments دفعات دفع اقساط',
  approvals: 'registrations requests needs approval تسجيلات محتاج موافقة',
  registrationLinks: 'invite join دعوة لينك',
  followups: 'check-ins checkins coaches متابعة شيك ان مدربين',
  people: 'coaches trainers staff مدربين',
  leaderboard: 'ranking الترتيب',
  settings: 'branding appearance logo colours colors الشكل الوان لوجو',
};
const KIND_PLACE: Record<OwnerItem['kind'], DeckKey> = {
  approval: 'approvals',
  payment: 'payments',
  review: 'followups',
  plan: 'clients',
  replacement: 'clients',
  notice: 'clients',
};
/** Whose turn it is, by kind, until the server says it for each item (CONTRACT, section 3). */
export const withCoach = (kind: string) => kind === 'review' || kind === 'plan';
const sum = (
  kinds: Readonly<Record<string, number>>,
  here: (kind: OwnerItem['kind']) => boolean,
) =>
  Object.entries(kinds).reduce(
    (n, [kind, some]) =>
      kind in KIND_PLACE && !withCoach(kind) && here(kind as OwnerItem['kind'])
        ? n + some
        : n,
    0,
  );
/** What waits for the owner: the database's own answer, or by kind where it does not give one. */
const forYou = (
  {
    kinds,
    yours,
  }: { kinds: Record<string, number>; yours?: Record<string, number> },
  here: (kind: OwnerItem['kind']) => boolean = () => true,
) =>
  yours
    ? Object.entries(yours).reduce(
        (n, [kind, some]) =>
          kind in KIND_PLACE && here(kind as OwnerItem['kind']) ? n + some : n,
        0,
      )
    : sum(kinds, here);
const ofWs = (items: readonly PoPriority[], ws?: string) =>
  items.filter((d) => d.workspaceId === ws);

const WORDS: Record<Locale, DeckCopy> = {
  en: {
    ...deckCopies.en,
    nav: 'Menu',
    role: 'Workspace owner',
    placeholder: 'Page or client',
    example: 'settings',
    noneHint: 'Try a page or a client’s name.',
    countsFailed: 'Couldn’t check what’s waiting',
    everywhere: 'Your workspaces',
    directory: 'Your workspaces',
    goneWs: 'Workspace not available',
    chooseWs: 'Choose a workspace',
    noWsYetHint: 'LIFTER opens your workspace for you.',
  },
  ar: {
    ...deckCopies.ar,
    nav: 'القايمة',
    role: 'صاحب مساحة العمل',
    placeholder: 'صفحة أو عميل',
    example: 'الإعدادات',
    noneHint: 'جرّب اسم صفحة أو اسم عميل.',
    countsFailed: 'مش عارفين نجيب اللي مستنيك',
    everywhere: 'مساحاتك',
    directory: 'مساحاتك',
    noWsYetHint: 'LIFTER هي اللي بتفتحلك مساحتك.',
  },
};

export const ownerPlan: DeckPlan = {
  whole: false,
  wears: true,
  find: {
    keys: KEYS,
    words: pageWords(KEYS, label, EXTRA),
    altitude: () => 'needs',
    actions: [],
  },
  letters: LETTERS,
  icons: { home: House, priorities: Zap, followups: MessageCircleReply },
  label,
  words: (locale) => WORDS[locale === 'ar' ? 'ar' : 'en'],
  hrefOf: (to, base = '') => {
    if (to.href) return base + to.href;
    const q = new URLSearchParams(to.ws ? { workspace: to.ws } : {});
    for (const [name, value] of new URLSearchParams(to.keep ?? ''))
      q.set(name, value);
    const path = PATHS[to.key] ?? '/';
    return `${base}${path === '/' && base ? '' : path}${q.size ? `?${q}` : ''}`;
  },
  placeFrom: (pathname, query, base = '') => {
    const path = pathname.slice(base.length) || '/';
    const ws = query.get('workspace') || undefined;
    const under = (root: string) =>
      path === root || path.startsWith(`${root}/`);
    const key =
      path === '/'
        ? 'home'
        : (ALSO.find(([root]) => under(root))?.[1] ??
          KEYS.find((k) => k !== 'home' && under(PATHS[k]!)) ??
          'none');
    return { key, ws, path };
  },
  groups: () => MENU,
  help: MENU,
  home: () => 'home',
  tabs: ['priorities', 'clients', 'reports'],
  more: 'rest',
  phone: 'header',
  tour: (key) =>
    ({
      priorities: 'wo-nav-priority',
      approvals: 'wo-nav-needs-approval',
      registrationLinks: 'wo-nav-registration-links',
      people: 'wo-nav-team',
      followups: 'wo-nav-check-ins',
      exerciseLibrary: 'wo-nav-exercise-library',
      workoutTemplates: 'wo-nav-workout-templates',
      foodLibrary: 'wo-nav-food-library',
      nutritionTemplates: 'wo-nav-nutrition-templates',
    })[key as string] ?? `wo-nav-${key}`,
  tours: {
    scope: 'wo-workspace',
    search: 'wo-search',
    bell: 'wo-notifications',
  },
  itemPlace: (d): Place => {
    const ws = d.workspaceId ?? undefined;
    const key = KIND_PLACE[mine(d).kind];
    return d.href ? { key, ws, href: d.href } : { key, ws };
  },
  itemText: (d, locale) => {
    const row = rowOf(d, locale);
    return `${row.name}, ${row.status.label}`;
  },
  waits: (items, tally) => {
    const all = new Map<string, Waiting>();
    for (const [id, one] of Object.entries(tally ?? {})) {
      const n = forYou(one);
      if (n) all.set(id, { n });
    }
    for (const d of items) {
      if (!d.workspaceId || !yours(d) || tally?.[d.workspaceId]) continue;
      const had = all.get(d.workspaceId);
      if (had) had.n += d.quantity;
      else all.set(d.workspaceId, { n: d.quantity, why: d });
    }
    return all;
  },
  /** Only the reader's own turn. What is with a coach is said in Priorities, with the coach's name. */
  count: (key, items, ws, tally) => {
    const here = (kind: OwnerItem['kind']) =>
      key === 'priorities' || (key !== 'clients' && KIND_PLACE[kind] === key);
    const exact = ws ? tally?.[ws] : undefined;
    return exact
      ? forYou(exact, here)
      : ofWs(items, ws).filter((d) => yours(d) && here(mine(d).kind)).length;
  },
  line: (w, waiting, c, locale) =>
    w.status
      ? c[w.status]
      : waiting
        ? c.waitingYou.replace('{n}', String(waiting.n))
        : w.clients === null
          ? ''
          : clientsText(w.clients, locale),
  /* The only number in the frame is what waits for the owner. News is a dot; how many is in the panel. */
  bell: {
    badge: 'dot',
    of: (items, ws) => ofWs(items, ws),
    rows: (items, locale) => items.map((d) => rowOf(d, locale)),
    copy: (locale) => copyFor(locale),
  },
};

function rowOf(d: PoPriority, locale: Locale) {
  const { source, facts, workspaceId } = mine(d);
  const row = toRow(source, locale, Date.now(), workspaceId ?? '', {});
  return {
    ...row,
    trainer: facts?.trainer ?? '',
    context: [row.context, facts?.packageName ?? facts?.trainer]
      .filter(Boolean)
      .join(' · '),
  };
}
