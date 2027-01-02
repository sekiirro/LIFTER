/**
 * Presentation-free core of the Platform Owner shell: destinations and how each relates to a workspace, addresses,
 * and one bilingual search that resolves a page, a workspace, or both together ("payments nile").
 */
import type { Locale } from '../../../lib/design/preferences';
import { poCopy } from '../../../lib/platform-owner/copy';
import {
  activePoDestination,
  poHref,
  type PoDestination,
} from '../../../lib/platform-owner/navigation';
import {
  retiredThemeAddress,
  type CornerStyle,
  type SurfaceTone,
} from '../../../lib/platform-owner/themes';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { deckCopies, deckCopy } from './copy';

/**
 * `workforce`, `settings` and `none` (an address the shell does not know) are places, but not in the navigation.
 * `look` and `books` are two sections of a workspace that people ask for by name.
 */
export type DeckKey =
  | PoDestination
  | 'home'
  | 'look'
  | 'books'
  | 'workforce'
  | 'followups'
  /* A coach's own pages (Trainer Portal): food requests and My work. */
  | 'requests'
  | 'me'
  | 'settings'
  | 'none';
export type DeckWorkspace = {
  id: string;
  label: string;
  /** Card finish, 0–7. The palette is LIFTER's own (deck.css), never the workspace's brand colour. */
  finish: number;
  /** Unknown until the counts arrive, or when they cannot be read. */
  clients: number | null;
  since: number | null;
  status?: 'suspended' | 'archived';
  /** What the workspace published for itself. Only where the whole frame belongs to it, so never for the platform. */
  look?: WorkspaceLook;
};
export type WorkspaceLook = {
  color?: string;
  logo?: string;
  cornerStyle?: CornerStyle;
  backgroundTone?: SurfaceTone;
};
export type Place = {
  key: DeckKey;
  ws?: string;
  /** An exact address inside `key`, such as one client. */
  href?: string;
  /** Filters that mean the same in any workspace, carried along when only the workspace changes. */
  keep?: string;
};

/* ------------------------------------------------------------ altitude */

/**
 * needs = opens inside one workspace; may = works across all of them and narrows to one;
 * never = belongs to the platform itself. Decided per destination from what its data can answer today.
 */
export type Altitude = 'needs' | 'may' | 'never';
const ALTITUDE: Record<DeckKey, Altitude> = {
  overview: 'never',
  priorities: 'never',
  workspaces: 'never',
  people: 'never',
  payroll: 'never',
  releases: 'never',
  tours: 'never',
  approvals: 'may',
  clients: 'may',
  payments: 'may',
  reports: 'may',
  // The shared exercises, or what one workspace made of them.
  exerciseLibrary: 'may',
  // Both kinds of template are read per workspace; nothing can list them across all.
  workoutTemplates: 'needs',
  foodLibrary: 'may',
  nutritionTemplates: 'needs',
  home: 'needs',
  look: 'needs',
  books: 'needs',
  registrationLinks: 'needs',
  packages: 'needs',
  themes: 'needs',
  forms: 'needs',
  leaderboard: 'may',
  workforce: 'needs',
  followups: 'needs',
  requests: 'needs',
  me: 'needs',
  settings: 'may',
  none: 'may',
};
export const altitude = (key: DeckKey): Altitude => ALTITUDE[key];

/** Where a page goes when its workspace is put back: itself, its closest platform view, or the overview. */
export function platformPlace(key: DeckKey): Place {
  if (altitude(key) !== 'needs') return { key };
  return { key: 'overview' };
}

/** Letter after G. Unique across every destination. */
export const LETTER: Partial<Record<DeckKey, string>> = {
  overview: 'H',
  priorities: 'P',
  workspaces: 'W',
  people: 'T',
  clients: 'C',
  approvals: 'A',
  registrationLinks: 'L',
  payments: 'Y',
  packages: 'K',
  reports: 'R',
  payroll: 'O',
  look: 'M',
  books: 'I',
  releases: 'S',
  tours: 'U',
  forms: 'Q',
  exerciseLibrary: 'E',
  workoutTemplates: 'X',
  foodLibrary: 'D',
  nutritionTemplates: 'N',
  leaderboard: 'B',
  home: 'V',
};
export const ALL_KEYS = Object.keys(LETTER) as DeckKey[];

export function pageLabel(key: DeckKey, locale: Locale): string {
  const c = deckCopy(locale);
  if (key === 'home') return c.home;
  if (key === 'look') return c.look;
  if (key === 'books') return c.books;
  if (key === 'settings') return c.settings;
  if (key === 'none') return c.platform;
  /* Only a coach has these; the coach's plan names them. */
  if (key === 'requests' || key === 'me') return '';
  return poCopy(locale)[
    key === 'workforce' || key === 'followups' ? 'people' : key
  ];
}

/* ---------------------------------------------------------- addresses */

const KEEP = ['month', 'tab', 'status', 'view', 'sort'];

/** The place an address names. `base` is the preview prefix; the real portal has none. */
export function placeFrom(
  pathname: string,
  query: { get(name: string): string | null },
  base = '',
): Place & { path: string } {
  const path = pathname.slice(base.length) || '/';
  const studio = /^\/workspaces\/([^/]+)/.exec(path);
  if (studio) return { key: 'home', ws: studio[1], path };
  const asked = query.get('workspace');
  const ws = asked && asked !== 'all' ? asked : undefined;
  const at = (root: string) => path === root || path.startsWith(`${root}/`);
  if (at('/workforce') || at('/trainer-check-ins'))
    return { key: 'workforce', ws, path };
  /* The theme studio is now two sections of the workspace itself. Its old addresses lead there. */
  if (at('/studio/themes') || at('/branding')) {
    const { page, keep } = retiredThemeAddress(query.get('tab'));
    return { key: ws ? 'home' : page, ws, keep, path };
  }
  if (at('/settings')) return { key: 'settings', ws, path };
  return { key: activePoDestination(path) ?? 'none', ws, path };
}

export function hrefOf(to: Place, base = ''): string {
  if (to.href) return base + to.href;
  const scoped = altitude(to.key) !== 'never' && to.ws ? to.ws : undefined;
  if (to.key === 'home')
    return `${base}/workspaces${scoped ? `/${encodeURIComponent(scoped)}` : ''}${scoped && to.keep ? `?${to.keep}` : ''}`;
  if (to.key === 'look' || to.key === 'books') {
    if (!scoped) return `${base}/workspaces`;
    const section = to.key === 'look' ? 'appearance' : 'documents';
    return `${base}/workspaces/${encodeURIComponent(scoped)}?section=${section}${to.keep ? `&${to.keep}` : ''}`;
  }
  let href: string;
  if (to.key === 'none' || to.key === 'requests' || to.key === 'me') href = '/';
  else if (
    to.key === 'settings' ||
    to.key === 'workforce' ||
    to.key === 'followups'
  ) {
    href = to.key === 'settings' ? '/settings' : '/team?view=performance';
    if (scoped)
      href += `${href.includes('?') ? '&' : '?'}workspace=${encodeURIComponent(scoped)}`;
  } else href = poHref(to.key, scoped);
  if (to.keep) href += (href.includes('?') ? '&' : '?') + to.keep;
  return base + href;
}

/** What a page may keep when its workspace changes: a month or a tab, never a record that belongs to the last one. */
export function keepFrom(query: URLSearchParams): string | undefined {
  const kept = new URLSearchParams();
  for (const name of KEEP) {
    const value = query.get(name);
    if (value) kept.set(name, value);
  }
  return kept.toString() || undefined;
}

/* ----------------------------------------------------------- workspaces */

const hash = (s: string) =>
  [...s].reduce((n, ch) => (n * 31 + ch.codePointAt(0)!) >>> 0, 7);
export const FINISHES = 8;
/** A workspace keeps the same card for good: its finish comes from its id, never from a list position. */
export const finishOf = (id: string) => hash(id) % FINISHES;

/** A name as [what it shares with another one, what tells it apart], in whole words. Undefined where nothing is shared. */
export function toldApart(
  name: string,
  others: readonly string[],
): readonly [string, string] | undefined {
  const mine = name.trim().split(/\s+/);
  let same = 0;
  for (const other of others) {
    const theirs = other.trim().split(/\s+/);
    let n = 0;
    while (n < mine.length && fold(mine[n]!) === fold(theirs[n] ?? '')) n++;
    same = Math.max(same, n);
  }
  return same && same < mine.length
    ? [mine.slice(0, same).join(' '), mine.slice(same).join(' ')]
    : undefined;
}

/* ----------------------------------------------------------- decisions */

/** Where a decision is made. The backend's own link says so; the kind is only a fallback. */
export function decisionPlace(d: PoPriority): Place {
  const ws = d.workspaceId ?? undefined;
  if (d.kind === 'capacity') return { key: 'home', ws };
  if (d.href.startsWith('/')) {
    const [path = '/', query] = d.href.split('?');
    const at = new URLSearchParams(query);
    const { key } = placeFrom(path, at);
    // Salaries wait in the month they belong to, not in the one that is open now.
    const month = key === 'payroll' ? at.get('month') : null;
    if (key !== 'none')
      return { key, ws, ...(month ? { keep: `month=${month}` } : {}) };
  }
  const key: DeckKey = {
    registration: 'approvals',
    fx_pending: 'payments',
    payroll: 'payroll',
    overdue: 'payments',
    smaller: 'clients',
    release: 'releases',
  }[d.kind] as DeckKey;
  return { key, ws };
}
/** `why` is missing where only the number is known. `more`: a part could not be read, so there are at least `n`. */
export type Waiting = { n: number; why?: PoPriority; more?: boolean };
/** Everything waiting, per workspace, with the latest reason. Read once, looked up by every card and row. */
export function waitingByWorkspace(decisions: readonly PoPriority[]) {
  const all = new Map<string, Waiting>();
  for (const d of decisions) {
    if (!d.workspaceId) continue;
    const had = all.get(d.workspaceId);
    if (had) had.n += d.quantity;
    else all.set(d.workspaceId, { n: d.quantity, why: d });
  }
  return all;
}

/* ------------------------------------------------------------- search */

/** Arabic letter variants, diacritics, tatweel and the article fold together so typing stays forgiving. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[“”«»"'’]/g, '')
    .trim();
}
const words = (s: string) =>
  fold(s)
    .split(/[\s·&/-]+/)
    .filter(Boolean)
    .flatMap((w) =>
      w.startsWith('ال') && w.length > 4 ? [w, w.slice(2)] : [w],
    );

function near(a: string, b: string): boolean {
  // One edit (insert, delete, replace, swap) against the same-length prefix.
  if (a.length < 4) return false;
  for (const t of [
    b.slice(0, a.length),
    b.slice(0, a.length + 1),
    b.slice(0, a.length - 1),
  ]) {
    if (Math.abs(t.length - a.length) > 1) continue;
    let i = 0;
    while (i < a.length && a[i] === t[i]) i++;
    if (
      a.slice(i + 1) === t.slice(i + 1) ||
      a.slice(i + 1) === t.slice(i) ||
      a.slice(i) === t.slice(i + 1) ||
      (a[i] === t[i + 1] &&
        a[i + 1] === t[i] &&
        a.slice(i + 2) === t.slice(i + 2))
    )
      return true;
  }
  return false;
}
function hit(token: string, hay: readonly string[]): number {
  let best = 0;
  for (const w of hay) {
    if (w === token) return 4;
    if (w.startsWith(token)) best = Math.max(best, 3);
    else if (token.length > 2 && w.includes(token)) best = Math.max(best, 1);
    else if (near(token, w)) best = Math.max(best, 1.5);
  }
  return best;
}

const EXTRA: Partial<Record<DeckKey, string>> = {
  overview: 'home dashboard الرئيسية',
  people:
    'team staff coaches trainers performance workforce check-ins points results strikes مدربين اداء متابعات نقط نتايج',
  reports: 'revenue finance refunds ايراد ماليات',
  payments: 'invoices installments دفع اقساط',
  approvals: 'registrations requests تسجيلات',
  payroll: 'salaries رواتب',
  look: 'branding theme themes studio logo colours colors pictures mascot login ثيم ثيمات استوديو الوان لوجو صور دخول',
  books:
    'pdf documents document templates download print theme studio مستندات قوالب ملفات تحميل طباعة',
  home: 'capacity features سعة',
};
/** Every word a page answers to, in both languages. */
export const pageWords = (
  keys: readonly DeckKey[],
  label: (key: DeckKey, locale: Locale) => string,
  extra: Partial<Record<DeckKey, string>>,
) =>
  new Map(
    keys.map((key) => [
      key,
      words(`${label(key, 'en')} ${label(key, 'ar')} ${extra[key] ?? ''}`),
    ]),
  );
/** What the search may offer. The platform's is the default; another plan brings its own (plan.ts). */
export type Findable = {
  keys: readonly DeckKey[];
  words: ReadonlyMap<DeckKey, readonly string[]>;
  altitude: (key: DeckKey) => Altitude;
  actions: readonly ActionId[];
};
const GLUE = new Set([
  ...words(deckCopies.en.in),
  ...words(deckCopies.ar.in),
  'across',
  'for',
]);

export type Result =
  | { type: 'place'; id: string; place: Place }
  | { type: 'workspace'; id: string; ws: string }
  | { type: 'decision'; id: string; decision: PoPriority }
  | { type: 'client'; id: string; client: DeckClient; ws: string }
  | { type: 'action'; id: string; action: ActionId };
export type DeckClient = { clientId: string; name: string };
export type ActionId =
  'newWorkspace' | 'newStaff' | 'newRelease' | 'newTour' | 'masterIntake';
export const ACTIONS: Record<
  ActionId,
  {
    label:
      | 'actionNewWorkspace'
      | 'actionNewStaff'
      | 'actionNewRelease'
      | 'actionNewTour'
      | 'actionMasterIntake';
    to: Place;
    /** Found by its name only, never offered before something is typed. */
    asked?: true;
  }
> = {
  newWorkspace: {
    label: 'actionNewWorkspace',
    to: { key: 'workspaces', href: '/workspaces?new=1' },
  },
  newStaff: {
    label: 'actionNewStaff',
    to: { key: 'people', href: '/team?new=1' },
  },
  newRelease: { label: 'actionNewRelease', to: { key: 'releases' } },
  newTour: { label: 'actionNewTour', to: { key: 'tours' } },
  // One form for the whole platform: it belongs to no workspace.
  masterIntake: {
    label: 'actionMasterIntake',
    to: { key: 'forms', href: '/forms?tab=master' },
    asked: true,
  },
};
export const PLATFORM_FIND: Findable = {
  keys: ALL_KEYS,
  words: pageWords(ALL_KEYS, pageLabel, EXTRA),
  altitude,
  actions: Object.keys(ACTIONS) as ActionId[],
};
export type Section = {
  id: 'waiting' | 'recent' | 'go' | 'workspaces' | 'clients' | 'do';
  results: Result[];
};
const place = (key: DeckKey, ws?: string): Result => ({
  type: 'place',
  id: `p:${key}:${ws ?? ''}`,
  place: { key, ws },
});

export function search(
  query: string,
  ctx: {
    workspaces: readonly DeckWorkspace[];
    ws?: string;
    recents: readonly Place[];
    decisions: readonly PoPriority[];
    /** Clients of the workspace in scope that the server found for this query. */
    clients?: readonly DeckClient[];
  },
  find: Findable = PLATFORM_FIND,
): Section[] {
  const tokens = words(query).filter(
    (t, i, all) => !GLUE.has(t) || all.length === 1,
  );
  // words() adds an article-less twin; keep one form per typed word.
  const typed = fold(query)
    .split(/\s+/)
    .filter((t) => t && (!GLUE.has(t) || tokens.length === 1));
  if (!typed.length) {
    return [
      {
        id: 'waiting',
        results: ctx.decisions
          .filter((d) => !d.read)
          .slice(0, 3)
          .map((decision) => ({
            type: 'decision' as const,
            id: `d:${decision.eventKey}`,
            decision,
          })),
      },
      {
        id: 'recent',
        results: ctx.recents
          .filter((r) => !r.ws || ctx.workspaces.some((w) => w.id === r.ws))
          .slice(0, 4)
          .map((r) => place(r.key, r.ws)),
      },
      {
        id: 'do',
        results: find.actions
          .filter((action) => !ACTIONS[action].asked)
          .map((action) => ({
            type: 'action' as const,
            id: `a:${action}`,
            action,
          })),
      },
    ].filter((s) => s.results.length) as Section[];
  }
  const strip = (t: string) =>
    t.startsWith('ال') && t.length > 4 ? t.slice(2) : t;
  const score = (t: string, hay: readonly string[]) =>
    Math.max(hit(t, hay), hit(strip(t), hay));

  const pageHits = find.keys.map((key) => ({
    key,
    s: typed.map((t) => score(t, find.words.get(key)!)),
  }));
  const wsHits = ctx.workspaces.map((w) => ({
    w,
    s: typed.map((t) => score(t, words(w.label))),
  }));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const go: { r: Result; n: number }[] = [];

  for (const p of pageHits) {
    const alt = find.altitude(p.key);
    if (p.s.every(Boolean)) {
      if (alt === 'needs') {
        // The honest answer to "payments" with no workspace is one sentence per workspace.
        const order = [
          ...new Set([
            ...(ctx.ws ? [ctx.ws] : []),
            ...ctx.recents.flatMap((r) => (r.ws ? [r.ws] : [])),
            ...ctx.workspaces.map((w) => w.id),
          ]),
        ].filter((id) => ctx.workspaces.some((w) => w.id === id));
        order
          .slice(0, ctx.ws ? 3 : 5)
          .forEach((id, i) =>
            go.push({ r: place(p.key, id), n: sum(p.s) * 2 - i * 0.1 }),
          );
      } else {
        go.push({ r: place(p.key), n: sum(p.s) * 2 + 0.4 });
        // Inside a workspace, its own version of the page comes first.
        if (alt === 'may' && ctx.ws)
          go.push({ r: place(p.key, ctx.ws), n: sum(p.s) * 2 + 0.5 });
      }
    }
    if (alt === 'never' || typed.length < 2) continue;
    for (const w of wsHits) {
      const pageOnly = p.s.some((v, i) => v > w.s[i]!);
      const wsOnly = w.s.some((v, i) => v > p.s[i]!);
      if (pageOnly && wsOnly && typed.every((_, i) => p.s[i] || w.s[i]))
        go.push({
          r: place(p.key, w.w.id),
          n: 10 + typed.reduce((n, _, i) => n + Math.max(p.s[i]!, w.s[i]!), 0),
        });
    }
  }
  // A clear match hides typo guesses.
  const best = Math.max(0, ...go.map((g) => g.n));
  const seen = new Set<string>();
  const results = go
    .filter((g) => g.n >= best * 0.6)
    .sort((a, b) => b.n - a.n)
    .map((g) => g.r)
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .slice(0, 7);
  const spaces: Result[] = wsHits
    .filter((w) => w.s.every(Boolean))
    .sort((a, b) => sum(b.s) - sum(a.s))
    .slice(0, 5)
    .map(({ w }) => ({ type: 'workspace', id: `w:${w.id}`, ws: w.id }));
  const acts = find.actions
    .filter((id) => {
      const hay = words(
        `${poCopy('en')[ACTIONS[id].label]} ${poCopy('ar')[ACTIONS[id].label]}`,
      );
      return typed.every((t) => score(t, hay));
    })
    .map((action): Result => ({ type: 'action', id: `a:${action}`, action }));
  const sections: Section[] = [
    { id: 'go', results },
    { id: 'workspaces', results: spaces },
    {
      id: 'clients',
      results: ctx.ws
        ? (ctx.clients ?? []).map((client) => ({
            type: 'client' as const,
            id: `c:${client.clientId}`,
            client,
            ws: ctx.ws!,
          }))
        : [],
    },
    { id: 'do', results: acts },
  ];
  return sections.filter((s) => s.results.length);
}

/** The part of a query that names no page: what to look a workspace up by when it is not already here. */
export function workspaceTerm(
  query: string,
  find: Findable = PLATFORM_FIND,
): string {
  const typed = query.trim().split(/\s+/).filter(Boolean);
  const rest = typed.filter((t) => {
    const f = fold(t);
    return (
      !GLUE.has(f) && !find.keys.some((k) => hit(f, find.words.get(k)!) >= 3)
    );
  });
  return (rest.length ? rest : typed).join(' ');
}
