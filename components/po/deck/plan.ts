/**
 * What a Deck is for. The drawing (DeckView, wallet, shared) is one for everybody; the plan says which places, words,
 * keys and counts exist, and the port (port.ts) says where they are read. A role is another plan, never a question
 * inside the drawing.
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  mapPoPrioritiesToRows,
  poPriorityCopy,
} from '../../../lib/platform-owner/priority-rows';
import {
  isOpenDecision,
  waitingSince,
} from '../../../lib/platform-owner/priority-order';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import type { PriorityCopy } from '../../../lib/i18n/messages/s101-priorities.en';
import type { PriorityRow } from '../../../lib/priorities/model';
import { clientsText, decisionText, deckCopy, type DeckCopy } from './copy';
import {
  decisionPlace,
  hrefOf,
  LETTER,
  pageLabel,
  placeFrom,
  PLATFORM_FIND,
  waitingByWorkspace,
  type DeckKey,
  type DeckWorkspace,
  type Findable,
  type Place,
  type Waiting,
} from './core';
import type { DeckTally } from './port';

export type Group = { label?: keyof DeckCopy; items: readonly DeckKey[] };
export type DeckPlan = {
  /** There is a level above the workspaces that a person can stand on. */
  whole: boolean;
  /** The frame belongs to the workspace in use, so it wears that workspace's colour. */
  wears: boolean;
  find: Findable;
  letters: Partial<Record<DeckKey, string>>;
  icons?: Partial<Record<DeckKey, LucideIcon>>;
  label: (key: DeckKey, locale: Locale) => string;
  words: (locale: Locale) => DeckCopy;
  hrefOf: (to: Place, base?: string) => string;
  placeFrom: typeof placeFrom;

  /** The menu, on the platform and inside a workspace. */
  groups: (inside: boolean) => readonly Group[];
  /** The headings of the list of shortcuts. */
  help: readonly Group[];
  home: (inside: boolean) => DeckKey;
  /** The phone's places after the first. */
  tabs: readonly DeckKey[];
  /** What "More" holds on the phone: every page, or those the tab bar does not already show. */
  more: 'all' | 'rest';
  /** Where the phone shows the workspace: its card above the tabs, or its mark and name in the header. */
  phone: 'card' | 'header';
  /** Name of a menu row for product tours. */
  tour: (key: DeckKey) => string | undefined;
  tours: { scope: string; search: string; bell: string };

  itemPlace: (d: PoPriority) => Place;
  itemText: (d: PoPriority, locale: Locale) => string;
  waits: (
    items: readonly PoPriority[],
    tally?: DeckTally,
  ) => Map<string, Waiting>;
  /** What still needs doing on one page. Reading an item clears the bell, not the work. */
  count: (
    key: DeckKey,
    items: readonly PoPriority[],
    ws?: string,
    tally?: DeckTally,
  ) => number;
  /** The line under a workspace's name: what waits there, else what is wrong with it, else how many it serves. */
  line: (
    w: DeckWorkspace,
    waiting: Waiting | undefined,
    c: DeckCopy,
    locale: Locale,
  ) => ReactNode;
  bell: {
    /** How the button says that something is new: how many, or only that there is. */
    badge: 'count' | 'dot';
    /** The items the bell shows here. */
    of: (items: readonly PoPriority[], ws?: string) => readonly PoPriority[];
    rows: (items: readonly PoPriority[], locale: Locale) => PriorityRow[];
    copy: (locale: Locale) => PriorityCopy;
    /** An item leads straight to its own place (`itemPlace`) instead of the page that lists them all. */
    direct?: boolean;
    /** The page that holds them all. Left out, Priorities. */
    all?: Place;
    /** The address's `view` that opens the bell on arrival (once, not after a reload or a step back). Left out, none. */
    opensOn?: string;
    /** The page that hands over the work summary of its own answer: arriving there, the frame waits for it. */
    handsOver?: DeckKey;
  };
};

/** Pages whose own work the shell counts. */
const COUNTED: readonly DeckKey[] = [
  'approvals',
  'payments',
  'payroll',
  'reports',
];
/**
 * The original five groups, in the same order at both levels, so a page is always under the same heading.
 * Pages that belong to one workspace close their group on the platform level and say that they will ask.
 */
const PLATFORM: readonly Group[] = [
  { label: 'gOverview', items: ['overview', 'priorities'] },
  {
    label: 'gWork',
    items: [
      'approvals',
      'clients',
      'workspaces',
      'people',
      'registrationLinks',
    ],
  },
  {
    label: 'gMoney',
    items: ['reports', 'payments', 'payroll', 'packages'],
  },
  {
    label: 'gLibrary',
    items: [
      'exerciseLibrary',
      'workoutTemplates',
      'foodLibrary',
      'nutritionTemplates',
    ],
  },
  {
    label: 'gExperience',
    items: ['releases', 'tours', 'forms', 'leaderboard'],
  },
];
/** Inside, the card itself is the heading of the first group. */
const INSIDE: readonly Group[] = [
  { items: ['home'] },
  {
    label: 'gWork',
    items: ['approvals', 'clients', 'registrationLinks'],
  },
  {
    label: 'gMoney',
    items: ['reports', 'payments', 'packages'],
  },
  {
    label: 'gLibrary',
    items: [
      'exerciseLibrary',
      'workoutTemplates',
      'foodLibrary',
      'nutritionTemplates',
    ],
  },
  { label: 'gExperience', items: ['forms', 'leaderboard'] },
];

/** LIFTER's own people: a platform, and every workspace on it. */
export const platformPlan: DeckPlan = {
  whole: true,
  wears: false,
  find: PLATFORM_FIND,
  letters: LETTER,
  label: pageLabel,
  words: deckCopy,
  hrefOf,
  placeFrom,
  groups: (inside) => (inside ? INSIDE : PLATFORM),
  help: PLATFORM.map(({ label, items }) => ({
    label,
    items: label === 'gOverview' ? [...items, 'home'] : items,
  })),
  home: (inside) => (inside ? 'home' : 'overview'),
  tabs: ['approvals', 'payments'],
  more: 'all',
  phone: 'card',
  tour: (key) => (key === 'home' ? undefined : `po-nav-${key}`),
  tours: { scope: 'po-scope', search: 'po-search', bell: 'po-notifications' },
  itemPlace: decisionPlace,
  itemText: (d, locale) => decisionText(d.kind, d.quantity, locale),
  waits: (items) => waitingByWorkspace(items),
  count: (key, items, ws) => {
    if (key === 'priorities')
      return items.filter((d) => isOpenDecision(d.kind)).length;
    if (!COUNTED.includes(key)) return 0;
    return items.reduce(
      (n, d) =>
        decisionPlace(d).key === key && (!ws || d.workspaceId === ws)
          ? n + d.quantity
          : n,
      0,
    );
  },
  line: (w, waiting, c, locale) => {
    const why = waiting?.why;
    if (why) return decisionText(why.kind, why.quantity, locale);
    if (w.status) return c[w.status];
    return w.clients === null ? '' : clientsText(w.clients, locale);
  },
  bell: {
    badge: 'count',
    of: (items) => items,
    rows: (items, locale) => mapPoPrioritiesToRows(items, locale === 'ar'),
    copy: (locale) => poPriorityCopy(locale),
  },
};
export { waitingSince };
