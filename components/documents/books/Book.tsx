'use client';

/** The client's book: one engine, three families, and the workspace's own pages. Everything that shows a page of it comes through here. */
import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react';
import { bookInk, type BookStyle } from '../../../lib/documents/book-ink';
import type {
  BookArtwork,
  DocumentBrandInfo,
  DocumentData,
  DocumentLocale,
} from '../../../lib/documents/types';
import type { Frame } from '../../../lib/documents/paginate';
import {
  PAGE_H,
  PAGE_W,
  PageBody,
  TurnContext,
  useBook,
  type Book,
} from './flow';
import { readBook, type Reading } from './model';
import { assemble, type Family } from './assemble';
import { elite, EliteSheet } from './elite';
import { lastPiece, ownFamily, ownFrame, ownRoot, OwnSheet } from './own';
import { pulse, PulseSheet } from './pulse';
import { spectrum, SpectrumSheet } from './spectrum';
import './base.css';
import './pulse.css';
import './spectrum.css';
import './elite.css';
import './own.css';

type SheetProps = {
  r: Reading;
  section: string;
  here: ReadonlySet<string>;
  n: number;
  total: number;
  bare: boolean;
  /** Empty space under the last line. */
  free: number;
  children: ReactNode;
};
type Design = {
  frame: Frame;
  family: Family;
  Sheet: (p: SheetProps) => ReactNode;
};
const FAMILY: Record<BookStyle, Design> = {
  pulse: {
    frame: { high: PAGE_H, top: 70, foot: 62 },
    family: pulse,
    Sheet: PulseSheet,
  },
  spectrum: {
    frame: { high: PAGE_H, top: 66, foot: 50 },
    family: spectrum,
    Sheet: SpectrumSheet,
  },
  elite: {
    frame: { high: PAGE_H, top: 78, foot: 66 },
    family: elite,
    Sheet: EliteSheet,
  },
};

/** One of LIFTER's three, or `own` together with its pages. */
export type AnyStyle = BookStyle | 'own';
const owns = new WeakMap<BookArtwork, Design>();
function designOf(style: AnyStyle, artwork?: BookArtwork | null): Design {
  if (style !== 'own') return FAMILY[style];
  if (!artwork) throw new Error('An own design without its pages');
  let it = owns.get(artwork);
  if (!it)
    owns.set(
      artwork,
      (it = {
        frame: ownFrame(artwork),
        family: ownFamily(artwork),
        Sheet: OwnSheet,
      }),
    );
  return it;
}

export type BookProps = {
  style: AnyStyle;
  artwork?: BookArtwork | null;
  data: DocumentData;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover: boolean;
  /** Ink on white, for a printer. Only Pulse has another set of inks for it. */
  onPaper?: boolean;
  /** False until somebody is about to look at it. */
  on?: boolean;
};
export type Made = {
  /** null until the first measuring is done. */
  book: Book | null;
  /** False while a change is being measured; the pages before it stay. */
  ready: boolean;
  /** Has to be somewhere on the page for the measuring to happen. */
  sheet: ReactNode;
  reading: Reading;
  root: { className: string; props: Record<string, unknown> };
  style: AnyStyle;
};
const ids = new WeakMap<object, number>();
let last = 0;
const idOf = (o: object) => ids.get(o) ?? (ids.set(o, ++last), last);

export function useMadeBook({
  style,
  artwork = null,
  data,
  brand,
  locale,
  showCover,
  onPaper = false,
  on = true,
}: BookProps): Made {
  const design = designOf(style, artwork);
  const reading = useMemo(
    () => readBook({ data, brand, locale, showCover, onPaper, artwork }),
    [data, brand, locale, showCover, onPaper, artwork],
  );
  const pieces = useMemo(
    () => [
      ...assemble(reading, design.family),
      ...(reading.artwork ? lastPiece(reading.artwork) : []),
    ],
    [design, reading],
  );
  const root = useMemo(
    () => ({
      className: 'bx',
      props: {
        'data-book': style,
        lang: locale,
        dir: locale === 'ar' ? 'rtl' : 'ltr',
        style:
          style === 'own'
            ? ownRoot(artwork!)
            : (Object.fromEntries(
                Object.entries(bookInk(brand.accentHex, style, onPaper)).map(
                  ([k, v]) => [`--${k}`, v],
                ),
              ) as CSSProperties),
      },
    }),
    [style, artwork, locale, brand.accentHex, onPaper],
  );
  const { book, ready, sheet } = useBook({
    id: `${style}|${idOf(data)}|${locale}|${showCover}|${brand.workspaceName}|${brand.logoUrl ? 1 : 0}|${artwork?.id ?? ''}`,
    pieces,
    frame: design.frame,
    className: root.className,
    rootProps: root.props,
    on,
  });
  return { book, ready, sheet, reading, root, style };
}

/** One page. `live` only where its links should work. */
export function BookPage({
  made,
  n,
  scope = 'book',
  live = false,
  className,
}: {
  made: Made;
  n: number;
  scope?: string;
  live?: boolean;
  className?: string;
}) {
  const { book, reading, style } = made;
  const page = book?.pages[n];
  const here = useMemo(
    () =>
      new Set(
        (page?.placed ?? [])
          .map(({ i }) => book?.pieces[i]?.anchor ?? book?.pieces[i]?.group)
          .filter((x): x is string => Boolean(x)),
      ),
    [page, book],
  );
  const turn = useMemo(() => ({ book, scope, live }), [book, scope, live]);
  if (!book || !page) return null;
  const { Sheet } = designOf(style, reading.artwork);
  return (
    <TurnContext.Provider value={turn}>
      <section
        className={`bx-page ${className ?? ''}`}
        data-section={page.section}
        data-kind={
          reading.chapters.some((c) => c.id === page.section)
            ? reading.data.kind === 'workout'
              ? 'work'
              : 'food'
            : undefined
        }
        data-bleed={page.bleed || undefined}
        data-whole={page.whole || undefined}
      >
        <Sheet
          r={reading}
          section={page.section}
          here={here}
          n={n + 1}
          total={book.pages.length}
          bare={page.bleed || page.whole}
          free={page.free}
        >
          <div className="bx-body">
            <PageBody book={book} n={n} />
          </div>
        </Sheet>
      </section>
    </TurnContext.Provider>
  );
}

/** The whole book, page after page: what is printed. */
export function WholeBook({
  scope = 'book',
  onReady,
  ...props
}: BookProps & { scope?: string; onReady?: (ready: boolean) => void }) {
  const made = useMadeBook(props);
  const { ready } = made;
  const paper =
    props.style === 'own'
      ? '#FFFFFF'
      : bookInk(props.brand.accentHex, props.style, props.onPaper).paper;
  useEffect(() => onReady?.(ready), [ready, onReady]);
  return (
    <div
      className="bx-book"
      data-book-state={made.ready ? 'ready' : 'measuring'}
    >
      {made.sheet}
      {/* A sheet is a hair taller than a page can be drawn; without this it shows as a white line under dark paper. */}
      <style>{`@page{size:${PAGE_W}px ${PAGE_H}px;margin:0}@media print{html,body{background:${paper}!important}}`}</style>
      <div className={made.root.className} {...made.root.props}>
        {made.book?.pages.map((_, n) => (
          <BookPage key={n} made={made} n={n} scope={scope} live />
        ))}
      </div>
    </div>
  );
}
