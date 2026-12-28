/*
 * What the Releases page and What's New both need to know about an update. Pure: no React, no server.
 * The stored shape is `Release` from lib/platform-owner/releases and is not changed here.
 */
import { pageFor, pagesFor } from '../platform-owner/tour-pages';
import {
  PORTALS,
  screensFor,
  VERSION,
  type Bilingual,
  type Block,
  type ButtonAction,
  type Portal,
  type Reach,
  type Release,
  type Screen,
  type Tour,
} from '../platform-owner/releases';
import { canTake } from '../tours/health';

export type Lang = 'en' | 'ar';
export const other = (l: Lang): Lang => (l === 'en' ? 'ar' : 'en');

/** One text inside a block, by name: `text`, `alt`, `caption`, `primary`, `item:<id>:title`... */
export type Field = string;

export function readText(block: Block, field: Field): Bilingual | null {
  if (block.type === 'highlights') {
    const [, id, part] = field.split(':');
    const item = block.items.find((i) => i.id === id);
    return item ? (part === 'body' ? item.body : item.title) : null;
  }
  if (block.type === 'buttons')
    return field === 'secondary'
      ? (block.secondary?.label ?? null)
      : block.primary.label;
  const value = (block as Record<string, unknown>)[field];
  return value && typeof value === 'object' ? (value as Bilingual) : null;
}

export function writeText(
  block: Block,
  field: Field,
  lang: Lang,
  value: string,
): Block {
  const set = (b: Bilingual): Bilingual => ({ ...b, [lang]: value });
  if (block.type === 'highlights') {
    const [, id, part] = field.split(':');
    return {
      ...block,
      items: block.items.map((i) =>
        i.id !== id
          ? i
          : part === 'body'
            ? { ...i, body: set(i.body) }
            : { ...i, title: set(i.title) },
      ),
    };
  }
  if (block.type === 'buttons')
    return field === 'secondary' && block.secondary
      ? {
          ...block,
          secondary: { ...block.secondary, label: set(block.secondary.label) },
        }
      : {
          ...block,
          primary: { ...block.primary, label: set(block.primary.label) },
        };
  const was = readText(block, field);
  return was ? ({ ...block, [field]: set(was) } as Block) : block;
}

/** The texts of a block that must be written in both languages before it can go out. */
export function neededFields(block: Block): Field[] {
  switch (block.type) {
    case 'heading':
    case 'text':
      return ['text'];
    case 'highlights':
      return block.items.map((i) => `item:${i.id}:title`);
    case 'buttons':
      return block.secondary ? ['primary', 'secondary'] : ['primary'];
    default:
      return [];
  }
}

export type Place = {
  portal: Portal | null;
  screen: number;
  blockId: string;
  field: Field | null;
};
export type Trouble =
  | { kind: 'title' | 'summary'; lang: Lang }
  | {
      kind:
        | 'version'
        | 'version_form'
        | 'version_used'
        | 'nobody'
        | 'nowhere'
        | 'past';
    }
  | { kind: 'no_screen'; portal: Portal | null }
  | { kind: 'words'; lang: Lang; at: Place; type: Block['type'] }
  | { kind: 'media'; at: Place; type: Block['type'] }
  | { kind: 'page' | 'tour'; portal: Portal; at: Place; reason: string };

/** The sets of screens that exist: one for everybody, or one for each audience. */
export function sets(
  release: Release,
): { portal: Portal | null; screens: Screen[] }[] {
  return release.contentMode === 'shared'
    ? [{ portal: null, screens: release.screens }]
    : release.portals.map((p) => ({
        portal: p,
        screens: screensFor(release, p),
      }));
}

export function destinationTrouble(
  action: ButtonAction,
  portal: Portal,
  tours: readonly Tour[],
): { kind: 'page' | 'tour'; reason: string } | null {
  if (action.kind === 'open')
    return !action.path
      ? { kind: 'page', reason: 'none' }
      : pageFor(portal, action.path)
        ? null
        : { kind: 'page', reason: 'not_theirs' };
  if (action.kind === 'tour') {
    if (!action.tourId) return { kind: 'tour', reason: 'none' };
    const take = canTake(
      tours.find((t) => t.id === action.tourId),
      portal,
    );
    return take.ok ? null : { kind: 'tour', reason: take.reason };
  }
  return null;
}

/** Everything that stops an update from going out, in the order it is met while reading. */
export function troubles(
  release: Release,
  tours: readonly Tour[],
  at: { sendAt?: Date | null; now?: Date; used?: readonly string[] } = {},
): Trouble[] {
  const list: Trouble[] = [];
  for (const lang of ['en', 'ar'] as const) {
    if (!release.title[lang].trim()) list.push({ kind: 'title', lang });
    // Only half a summary is a mistake; none at all is a choice.
    if (!release.summary[lang].trim() && release.summary[other(lang)].trim())
      list.push({ kind: 'summary', lang });
  }
  const version = release.version.trim();
  if (!version) list.push({ kind: 'version' });
  else if (!VERSION.test(version)) list.push({ kind: 'version_form' });
  else if (at.used?.includes(version)) list.push({ kind: 'version_used' });
  if (release.portals.length === 0) list.push({ kind: 'nobody' });
  if (
    release.audience.scope === 'workspaces' &&
    release.audience.workspaceIds.length === 0
  )
    list.push({ kind: 'nowhere' });
  for (const { portal, screens } of sets(release)) {
    if (screens.length === 0) list.push({ kind: 'no_screen', portal });
    screens.forEach((s, screen) => {
      if (s.blocks.length === 0) list.push({ kind: 'no_screen', portal });
      for (const block of s.blocks) {
        const place = (field: Field | null): Place => ({
          portal,
          screen,
          blockId: block.id,
          field,
        });
        for (const field of neededFields(block)) {
          const text = readText(block, field)!;
          for (const lang of ['en', 'ar'] as const)
            if (!text[lang].trim())
              list.push({
                kind: 'words',
                lang,
                at: place(field),
                type: block.type,
              });
        }
        if (
          ((block.type === 'image' || block.type === 'video') && !block.src) ||
          (block.type === 'compare' && (!block.before || !block.after))
        )
          list.push({ kind: 'media', at: place(null), type: block.type });
        if (block.type === 'buttons')
          for (const side of ['primary', 'secondary'] as const) {
            const button = block[side];
            if (!button) continue;
            for (const p of portal ? [portal] : release.portals) {
              const t = destinationTrouble(button.action, p, tours);
              if (t) list.push({ ...t, portal: p, at: place(side) });
            }
          }
      }
    });
  }
  if (at.sendAt && at.sendAt <= (at.now ?? new Date()))
    list.push({ kind: 'past' });
  return list;
}

export const wordsMissing = (list: readonly Trouble[]) =>
  list.filter(
    (t) => t.kind === 'words' || t.kind === 'title' || t.kind === 'summary',
  ).length;

/** Pages every one of these audiences has, for a button that opens a page. */
export const pagesForAll = (portals: readonly Portal[]) =>
  portals.length === 0
    ? []
    : pagesFor(portals[0]!).filter((p) =>
        portals.every((q) => pageFor(q, p.path)),
      );

/** The tours the buttons start; the server only sends people tours that are listed here. */
export function toursUsed(release: Release): string[] {
  const ids = new Set<string>();
  for (const { screens } of sets(release))
    for (const s of screens)
      for (const b of s.blocks)
        if (b.type === 'buttons')
          for (const x of [b.primary, b.secondary])
            if (x?.action.kind === 'tour' && x.action.tourId)
              ids.add(x.action.tourId);
  return [...ids];
}

export const mapSet = (
  release: Release,
  portal: Portal | null,
  change: (screens: Screen[]) => Screen[],
): Release =>
  release.contentMode === 'shared' || portal === null
    ? { ...release, screens: change(release.screens) }
    : {
        ...release,
        screensByPortal: {
          ...release.screensByPortal,
          [portal]: change(screensFor(release, portal)),
        },
      };

/** Numbers of the updates that went out or are planned: each belongs to one of them. */
export const usedVersions = (releases: readonly Release[], but: string) =>
  releases
    .filter(
      (r) =>
        r.id !== but && (r.status === 'published' || r.status === 'scheduled'),
    )
    .map((r) => r.version);

/** The number after the highest one used: 2.5.1 gives 2.6. */
export function nextVersion(releases: readonly Release[]): string {
  const nums = releases
    .map((r) => /^(\d+)\.(\d+)/.exec(r.version))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [Number(m[1]), Number(m[2])] as const)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return nums[0] ? `${nums[0][0]}.${nums[0][1] + 1}` : '1.0';
}

/* What a person gets ------------------------------------------------------------------------- */

const when = (r: Release) => Date.parse(r.publishAt ?? r.updatedAt);
export const newestFirst = (list: readonly Release[]) =>
  [...list].sort((a, b) => when(b) - when(a));
/** New for this person. What went out before they joined is there to be read, but nothing about it is new. */
export const unread = (r: Release) =>
  !r.viewerState?.seenAt && !r.viewerState?.before;
/** An important one that was opened and not finished. */
export const unfinished = (r: Release) =>
  r.dismissal === 'until_finished' && !unread(r) && !r.viewerState?.finishedAt;

/** The one that may open by itself now: first what must be finished, then the newest that was never seen. */
export function opensNow(list: readonly Release[]): Release | null {
  const auto = newestFirst(list).filter(
    (r) => r.delivery === 'automatic' && !r.viewerState?.finishedAt,
  );
  return (
    auto.find((r) => r.dismissal === 'until_finished') ??
    auto.find((r) => unread(r) && !r.viewerState?.dismissedAt) ??
    null
  );
}

export const inOrder = (portals: readonly Portal[]) =>
  PORTALS.filter((p) => portals.includes(p));

/** An update in the form this person can use: a button whose page or tour they do not have closes it, instead of doing
 * nothing. The owner cannot send one out like that; a tour or a page may still go away later. */
export function forPeople(
  r: Release,
  portal: Portal,
  tours: readonly Tour[],
): Release {
  const safe = (a: ButtonAction): ButtonAction =>
    destinationTrouble(a, portal, tours) ? { kind: 'close' } : a;
  return {
    ...r,
    screens: r.screens.map((s) => ({
      ...s,
      blocks: s.blocks.map((b) => {
        if (b.type !== 'buttons') return b;
        const second =
          b.secondary && !destinationTrouble(b.secondary.action, portal, tours)
            ? b.secondary
            : null;
        return {
          ...b,
          primary: { ...b.primary, action: safe(b.primary.action) },
          secondary: second,
        };
      }),
    })),
  };
}

/* What the Releases page keeps about an update --------------------------------------------------------- */

/** One press of Publish whose answer is not certain, kept on this computer until it is. */
export type Attempt = {
  at: string;
  result: 'unknown' | 'not_sent';
  key: string;
};
export type Row = Release & {
  revision?: number;
  plannedAt?: string | null;
  reach?: Reach | null;
  attempt?: Attempt | null;
};

/** What is known about an update, or changes with every save. None of it is written by anybody. */
const KNOWN = new Set([
  'attempt',
  'reach',
  'revision',
  'plannedAt',
  'viewerState',
  'updatedAt',
]);
/** The words and choices of an update alone, the same whatever order they come in: nothing is saved while these stay as they are. */
export function wordsOf(row: Row): string {
  return JSON.stringify(row, (key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return value;
    const all = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
    return Object.fromEntries(
      key === '' ? all.filter(([k]) => !KNOWN.has(k)) : all,
    );
  });
}
