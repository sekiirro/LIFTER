/**
 * The Deck of a coach (Trainer Portal, T02-C-frame). One level deep like a gym owner's, in the gym that is open; no
 * money, approvals, team or branding. The drawing is the shared one; this plan only says which places, words, letters
 * and counts a coach has. `stage` is the one step between today's coach pages and the new Today (COORDINATION 1, 2).
 */
import {
  CalendarCheck2,
  ClipboardList,
  Dumbbell,
  FileText,
  Gauge,
  House,
  ListTodo,
  Salad,
  Settings2,
  Trophy,
  Users,
  UtensilsCrossed,
  BookOpen,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import type { PriorityItem } from '../../../lib/priorities/contract';
import {
  copyFor,
  duration,
  fill,
  toRow,
  type PriorityRow,
} from '../../../lib/priorities/model';
import { deckCopies, type DeckCopy } from './copy';
import { waitingIn } from './WaitingFigure';
import {
  pageLabel,
  pageWords,
  type DeckKey,
  type Place,
  type Waiting,
} from './core';
import type { DeckPlan, Group } from './plan';
import type { CoachTally } from '../../../lib/trainer-portal/summary';

/** `frame`: the coach's pages as they are (Lab 3). `today`: Priorities has gone into Today (Lab 5). */
export type TpStage = 'frame' | 'today';

/** One update for a coach, in the Deck's shape. `place` is the exact address it is about. */
export type TpItem = Omit<PoPriority, 'kind'> & {
  kind: PriorityItem['kind'];
  source: PriorityItem;
  /** The coach's own sentence for it, in the reader's language. */
  text: string;
  /** What it is, where it has no deadline of its own. */
  say?: PriorityRow['status'];
  /** The server has already called it overdue: never "Due today" for it, even on the day it went late. */
  late?: boolean;
};
const mine = (d: PoPriority) => d as unknown as TpItem;

const PATHS: Partial<Record<DeckKey, string>> = {
  home: '/',
  priorities: '/priority',
  followups: '/trainer-check-ins',
  clients: '/clients',
  requests: '/requests',
  me: '/me',
  leaderboard: '/workspace-leaderboard',
  exerciseLibrary: '/exercise-library',
  workoutTemplates: '/workout-templates',
  foodLibrary: '/food-library',
  nutritionTemplates: '/nutrition-templates',
  forms: '/studio/forms',
  settings: '/settings',
};
/** Addresses that lead to one of these places. */
const ALSO: readonly (readonly [string, DeckKey])[] = [
  ['/workforce/check-ins', 'followups'],
  ['/checkins', 'followups'],
  ['/forms', 'forms'],
  ['/priorities', 'priorities'],
];
/** The Platform Owner's letter wherever the page is the same one. */
const LETTERS: Partial<Record<DeckKey, string>> = {
  home: 'H',
  priorities: 'P',
  followups: 'F',
  clients: 'C',
  requests: 'R',
  me: 'M',
  leaderboard: 'B',
  exerciseLibrary: 'E',
  workoutTemplates: 'X',
  foodLibrary: 'D',
  nutritionTemplates: 'N',
  forms: 'Q',
  settings: 'S',
};
const ICONS = {
  home: House,
  priorities: ListTodo,
  followups: CalendarCheck2,
  clients: Users,
  requests: UtensilsCrossed,
  me: Gauge,
  leaderboard: Trophy,
  exerciseLibrary: Dumbbell,
  workoutTemplates: ClipboardList,
  foodLibrary: BookOpen,
  nutritionTemplates: Salad,
  forms: FileText,
  settings: Settings2,
} satisfies Partial<Record<DeckKey, unknown>>;
/** Product-tour names the coach's pages already use; new rows get the same pattern. */
const TOUR: Partial<Record<DeckKey, string>> = {
  home: 'tp-nav-today',
  priorities: 'tp-nav-priorities',
  followups: 'tp-nav-checkins',
  requests: 'tp-nav-requests',
  clients: 'tp-nav-clients',
  workoutTemplates: 'tp-nav-workouttemplates',
  nutritionTemplates: 'tp-nav-nutritiontemplates',
  exerciseLibrary: 'tp-nav-exerciselibrary',
  foodLibrary: 'tp-nav-foodlibrary',
  forms: 'tp-nav-forms',
  me: 'tp-nav-mywork',
  leaderboard: 'tp-nav-leaderboard',
  settings: 'tp-nav-settings',
};
const label = (key: DeckKey, locale: Locale) => {
  const t = tpCopy(locale);
  switch (key) {
    case 'home':
      return t.today;
    case 'priorities':
      return t.priorities;
    case 'followups':
      return t.checkins;
    case 'requests':
      return t.requests;
    case 'me':
      return t.myWork;
    case 'clients':
      return t.clients;
    case 'forms':
      return t.forms;
    default:
      return pageLabel(key, locale);
  }
};
const EXTRA: Partial<Record<DeckKey, string>> = {
  home: 'dashboard due now النهارده مستحق',
  priorities: 'tasks updates late مهام متأخر',
  followups: 'checkins check in review weekly مراجعة متابعة اسبوعي',
  clients: 'members people مشتركين ناس',
  requests: 'food swap alternatives replacement بدائل بديل اكل',
  me: 'points salary performance نقاط مرتب اداء',
  leaderboard: 'ranking الترتيب',
  settings: 'password language theme keys باسورد لغة شكل',
};
/** What counts in the frame: the coach's own open work, by the feed's own kinds. */
const KIND_PLACE: Record<TpItem['kind'], DeckKey> = {
  review: 'followups',
  plan: 'clients',
  replacement: 'requests',
  notice: 'clients',
  approval: 'none',
  payment: 'none',
};
const COUNTED: readonly DeckKey[] = ['followups', 'requests'];
/** The coach's open work, as the gym card counts it. */
const WORK: readonly TpItem['kind'][] = ['review', 'plan', 'replacement'];

const WORDS: Record<Locale, DeckCopy> = {
  en: {
    ...deckCopies.en,
    nav: 'Menu',
    role: 'Coach',
    placeholder: 'Page or client',
    example: 'check-ins',
    noneHint: 'Try a page or a client’s name.',
    countsFailed: 'Couldn’t check your open work',
    inbox: 'Updates',
    inboxN: 'Updates, {n} unread',
    everywhere: 'Your gyms',
    directory: 'Your gyms',
    goneWs: 'Gym not available',
    chooseWs: 'Choose a gym',
    whichWs: 'Which gym?',
    switchWs: 'Switch gym',
    findWs: 'Find a gym',
    noWs: 'No gym matches “{q}”.',
    loadingWs: 'Opening gym…',
    wsFailed: 'Your gyms didn’t load.',
    noWsYet: 'No gym yet',
    noWsYetHint: 'A gym owner adds you to their gym.',
    secWs: 'Gyms',
    secWaiting: 'Updates',
    cantOpen: '{name} is suspended. Its owner can open it again.',
    waitingYou: '{n} waiting for you',
    gWork: 'Work',
    tabHome: 'Today',
  },
  ar: {
    ...deckCopies.ar,
    nav: 'القايمة',
    role: 'مدرّب',
    placeholder: 'صفحة أو عميل',
    example: 'المتابعات',
    noneHint: 'جرّب اسم صفحة أو اسم عميل.',
    countsFailed: 'مش عارفين نجيب شغلك المفتوح',
    inbox: 'التحديثات',
    inboxN: 'التحديثات، {n} مش مقروءة',
    everywhere: 'جيماتك',
    directory: 'جيماتك',
    goneWs: 'الجيم ده مش متاح',
    chooseWs: 'اختار جيم',
    whichWs: 'أنهي جيم؟',
    switchWs: 'غيّر الجيم',
    findWs: 'دوّر على جيم',
    noWs: 'مفيش جيم اسمه «{q}».',
    loadingWs: 'بنفتح الجيم…',
    wsFailed: 'جيماتك ماتحمّلتش.',
    noWsYet: 'لسه مفيش جيم',
    noWsYetHint: 'صاحب الجيم هو اللي بيضيفك.',
    secWs: 'الجيمات',
    secWaiting: 'التحديثات',
    cantOpen: '{name} متوقف. صاحبه يقدر يفتحه تاني.',
    waitingYou: '{n} مستنيينك',
    tabHome: 'النهارده',
  },
};

/** The day's work first, in the order of the phone's tabs, with food requests beside it; the card is its heading.
 * The libraries are a quieter reference group. How you stand and your preferences close the sheet. */
function menu(stage: TpStage): readonly Group[] {
  const daily: DeckKey[] =
    stage === 'today'
      ? ['home', 'followups', 'clients', 'me', 'requests']
      : ['home', 'priorities', 'clients', 'followups', 'requests', 'me'];
  return [
    { items: daily },
    {
      label: 'gLibrary',
      items: [
        'exerciseLibrary',
        'workoutTemplates',
        'foodLibrary',
        'nutritionTemplates',
        'forms',
      ],
    },
    { items: ['leaderboard', 'settings'] },
  ];
}

export function tpPlan(stage: TpStage = 'frame'): DeckPlan {
  const groups = menu(stage);
  const keys = groups.flatMap((g) => g.items);
  return {
    whole: false,
    wears: true,
    find: {
      keys,
      words: pageWords(keys, label, EXTRA),
      altitude: () => 'needs',
      actions: [],
    },
    letters: Object.fromEntries(
      keys.flatMap((k) => (LETTERS[k] ? [[k, LETTERS[k]]] : [])),
    ),
    icons: ICONS,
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
            keys.find((k) => k !== 'home' && under(PATHS[k]!)) ??
            'none');
      return { key, ws, path };
    },
    groups: () => groups,
    help: groups,
    home: () => 'home',
    tabs:
      stage === 'today'
        ? ['followups', 'clients', 'me']
        : ['priorities', 'clients', 'followups'],
    more: 'rest',
    phone: 'header',
    tour: (key) => TOUR[key],
    tours: {
      scope: 'tp-workspace',
      search: 'tp-search',
      bell: 'tp-notifications',
    },
    itemPlace: (d): Place => {
      const ws = d.workspaceId ?? undefined;
      const key = KIND_PLACE[mine(d).kind];
      return d.href ? { key, ws, href: d.href } : { key, ws };
    },
    itemText: (d) => mine(d).text,
    waits: (items, tally) => {
      const all = new Map<string, Waiting>();
      for (const [id, one] of Object.entries(tally ?? {})) {
        /* COORDINATION.md 14: "waiting for you" is the coach's whole open work in that gym (check-ins, first plans,
           food requests), not only what has a menu count. */
        /* A part that could not be read leaves only "at least": the total carries a "+", never drawn as if whole. */
        const more = !!(one as CoachTally).atLeast;
        const n = WORK.reduce((sum, kind) => sum + (one.kinds[kind] ?? 0), 0);
        if (n) all.set(id, more ? { n, more } : { n });
      }
      void items;
      return all;
    },
    /** Only the coach's own open work, from the count the server gives; never counted from what is loaded. */
    count: (key, _items, ws, tally) => {
      if (!COUNTED.includes(key)) return 0;
      const exact = ws ? tally?.[ws] : undefined;
      if (!exact) return 0;
      return Object.entries(exact.kinds).reduce(
        (n, [kind, some]) =>
          KIND_PLACE[kind as TpItem['kind']] === key ? n + some : n,
        0,
      );
    },
    /* Only the coach's own work (decision 20): a gym's client total is never shown as if it were theirs. */
    line: (w, waiting, c) =>
      w.status
        ? c[w.status]
        : waiting
          ? waitingIn(c.waitingYou, waiting, c)
          : '',
    /* An update leads to the exact client, check-in or request. News is a dot; how many is in the panel. */
    bell: {
      badge: 'dot',
      direct: true,
      /* The old /priority?view=notices (COORDINATION 23). */
      opensOn: 'notices',
      /* Today hands over the summary of its own answer: arriving there, the frame waits for it instead of asking. */
      ...(stage === 'today' ? { handsOver: 'home' as const } : {}),
      of: (items, ws) => items.filter((d) => d.workspaceId === ws),
      rows: (items, locale) => items.map((d) => rowOf(d, locale)),
      copy: (locale) => {
        const base = copyFor(locale);
        const t = tpCopy(locale);
        const ar = locale === 'ar';
        return {
          ...base,
          title: WORDS[ar ? 'ar' : 'en'].inbox,
          ...(stage === 'today'
            ? {
                bp_open: ar ? `افتح ${t.today}` : `Open ${t.today}`,
                bp_go: ar ? 'اعرض {g} في النهارده' : 'Show {g} on Today',
                bp_more: ar ? '{n} كمان في النهارده' : '{n} more on Today',
              }
            : {}),
        };
      },
      all: stage === 'today' ? { key: 'home' } : { key: 'priorities' },
    },
  };
}

function rowOf(d: PoPriority, locale: Locale) {
  const { source, workspaceId, text, href, say, late } = mine(d);
  const now = Date.now();
  const row = toRow(source, locale, now, workspaceId ?? '', {});
  const due = source.dueAt ? Date.parse(source.dueAt) : NaN;
  const lateNow: PriorityRow['status'] | undefined =
    late && row.status.tone !== 'late' && due < now
      ? {
          tone: 'late',
          icon: 'clock',
          label: fill(copyFor(locale).st_late, {
            d: duration(now - due, locale),
          }),
        }
      : undefined;
  return {
    ...row,
    href: href || row.href,
    context: text,
    group: lateNow ? ('late' as const) : row.group,
    status: say ?? lateNow ?? row.status,
  };
}
