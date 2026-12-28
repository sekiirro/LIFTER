'use client';

/** The six books of a workspace, made one after the other: first the one being looked at, then what may be looked at next. */
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMadeBook, type Made } from '../../documents/books/Book';
import type { Book } from '../../documents/books/flow';
import type { Reading } from '../../documents/books/model';
import { buildDocumentBrand } from '../../../lib/documents/branding';
import { getTemplate, resolveAccentHex } from '../../../lib/documents/registry';
import type {
  BookArtwork,
  DocumentBrandInfo,
  DocumentConfig,
  DocumentKind,
  DocumentLocale,
  DocumentDesignId,
} from '../../../lib/documents/types';
import { SAMPLE } from './sample';

/** LIFTER's three. A workspace's own design is the fourth, where there is one. */
export const STYLES: readonly DocumentDesignId[] = [
  'pulse',
  'spectrum',
  'elite',
];
export type Whose = {
  name: string;
  colour: string | null;
  logo: string | null;
};

export function useBrand(
  whose: Whose,
  config: DocumentConfig,
  kind: DocumentKind,
  style: DocumentDesignId,
): DocumentBrandInfo {
  const hex = resolveAccentHex(config[kind], getTemplate(style), whose.colour);
  const logo = config.useWorkspaceLogo ? whose.logo : null;
  return useMemo(
    () => ({
      ...buildDocumentBrand({ workspaceName: whose.name, accentHex: hex }),
      logoUrl: logo,
    }),
    [whose.name, hex, logo],
  );
}
function useOne({
  whose,
  config,
  locale,
  kind,
  style,
  artwork,
  on,
}: {
  whose: Whose;
  config: DocumentConfig;
  locale: DocumentLocale;
  kind: DocumentKind;
  style: DocumentDesignId;
  artwork: BookArtwork | null;
  on: boolean;
}): Made {
  const brand = useBrand(whose, config, kind, style);
  /* A workspace without a design of its own has a place for one, and nothing is made in it. */
  const none = style === 'own' && !artwork;
  return useMadeBook({
    style: none ? 'pulse' : style,
    artwork: style === 'own' ? artwork : null,
    data: SAMPLE[kind],
    brand,
    locale,
    showCover: config.showCover,
    on: on && !none,
  });
}
export type Shelf = {
  of: (kind: DocumentKind, style: DocumentDesignId) => Made;
  galleys: ReactNode;
};

export function useShelf({
  whose,
  config,
  locale,
  kind,
  own,
}: {
  whose: Whose;
  config: DocumentConfig;
  locale: DocumentLocale;
  kind: DocumentKind;
  own: Record<DocumentKind, BookArtwork | null>;
}): Shelf {
  const other: DocumentKind = kind === 'nutrition' ? 'workout' : 'nutrition';
  const mine = config[kind].templateId;
  /* 0: the open book. 1: its two neighbours. 2: the other kind's own. 3: the rest. */
  const turnOf = (k: DocumentKind, s: DocumentDesignId) =>
    k === kind ? (s === mine ? 0 : 1) : s === config[other].templateId ? 2 : 3;
  const [turn, setTurn] = useState(0);
  const one = (k: DocumentKind, s: DocumentDesignId) => ({
    whose,
    config,
    locale,
    kind: k,
    style: s,
    artwork: own[k],
    on: turnOf(k, s) <= turn,
  });
  const all = [
    useOne(one('nutrition', 'pulse')),
    useOne(one('nutrition', 'spectrum')),
    useOne(one('nutrition', 'elite')),
    useOne(one('nutrition', 'own')),
    useOne(one('workout', 'pulse')),
    useOne(one('workout', 'spectrum')),
    useOne(one('workout', 'elite')),
    useOne(one('workout', 'own')),
  ];
  const of = (k: DocumentKind, s: DocumentDesignId) =>
    all[(k === 'nutrition' ? 0 : 4) + (s === 'own' ? 3 : STYLES.indexOf(s))]!;
  const done = (['nutrition', 'workout'] as const).every((k) =>
    [...STYLES, ...(own[k] ? (['own'] as const) : [])].every(
      (s) => turnOf(k, s) > turn || of(k, s).ready,
    ),
  );
  useEffect(() => {
    if (!done || turn > 2) return;
    /* The eye comes first: the next book waits until the page has been still for a moment. */
    const t = window.setTimeout(() => setTurn((n) => n + 1), turn ? 120 : 30);
    return () => window.clearTimeout(t);
  }, [done, turn]);
  return {
    of,
    galleys: all.map((m, i) => <Fragment key={i}>{m.sheet}</Fragment>),
  };
}

/* --------------------------------------------------------------- places */

/** A place in the content, not a page number: it is found again when the design, the language or the cover changes. */
export type Spot = { anchor: string; into: number };
export function spotOf(book: Book, page: number): Spot {
  let best: Spot = { anchor: 'cover', into: page - 1 };
  let at = 0;
  for (const [anchor, n] of book.places)
    if (n <= page && n > at) {
      at = n;
      best = { anchor, into: page - n };
    }
  return best;
}
export function pageAt(book: Book, spot: Spot): number {
  const at = book.places.get(spot.anchor);
  /* Not every design has a last page of its own. */
  if (!at) return spot.anchor === 'last' ? book.pages.length : 1;
  /* A longer design may need more pages for the same thing; it never runs into the next one. */
  const section = book.pages[at - 1]!.section;
  let n = at;
  while (
    n < book.pages.length &&
    n - at < spot.into &&
    book.pages[n]!.section === section
  )
    n++;
  return n;
}
/** The first meal or the first exercise: where the designs differ most and a client spends the time. */
export function firstThing(r: Reading): Spot {
  const c = r.chapters[0];
  const thing = c && (c.kind === 'work' ? c.day.exercises[0] : c.day.meals[0]);
  return { anchor: c && thing ? `${c.id}-${thing.id}` : 'contents', into: 0 };
}
/** What a page is about, in the book's own words. */
export function nameOf(
  made: Made,
  page: number,
  c: { cover: string; last: string },
): string {
  const { book, reading: r } = made;
  if (!book) return '';
  const p = book.pages[Math.min(page, book.pages.length) - 1]!;
  if (p.section === 'cover') return c.cover;
  if (p.section === 'last') return c.last;
  if (p.section === 'contents')
    return r.week.length
      ? r.week.length === 7
        ? r.w.week
        : r.w.days
      : r.w.contents;
  if (p.section === 'notes') return r.w.notes;
  if (p.section === 'numbers') return r.w.numbers;
  const day = r.chapters.find((x) => x.id === p.section);
  if (!day) return '';
  const group = p.placed
    .map(({ i }) => book.pieces[i]!.group)
    .find(
      (g) =>
        g?.startsWith(`${day.id}-`) &&
        !g.endsWith('-g') &&
        !g.endsWith('-note'),
    );
  if (!group || p.bleed) return day.name;
  const id = group.slice(day.id.length + 1);
  const l = r.locale;
  const thing =
    day.kind === 'work'
      ? day.day.exercises.find((x) => x.id === id)?.name
      : day.day.meals.find((x) => x.id === id)?.name[l];
  return thing ?? day.name;
}
/** Where chapters begin, for the marks on the line under the book. */
export function marksOf(made: Made): number[] {
  const { book } = made;
  if (!book) return [];
  const out: number[] = [];
  book.pages.forEach((p, i) => {
    if (!i || book.pages[i - 1]!.section !== p.section) out.push(i + 1);
  });
  return out;
}
