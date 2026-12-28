'use client';

/**
 * A book as pieces that flow into pages. The pieces are drawn once out of sight at their real width in their real fonts,
 * measured, cut into pages by `paginate`, and drawn again in place. The studio, its thumbnails and the exported PDF all
 * come through here, so what is seen is what is printed.
 */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  paginate,
  type Cut,
  type Frame,
  type Lines,
  type Measured,
  type Page,
  type PieceSpec,
} from '../../../lib/documents/paginate';

/**
 * The page, 120.6 x 201 mm. As wide as a phone at reading size; two side by side are an A4 sheet at full size. Both sides are
 * multiples of eight, which a browser prints exactly: at 120 x 200 mm every dark page ended in a hairline of white.
 */
export const PAGE_W = 456;
export const PAGE_H = 760;

/**
 * Lowers what stands on a page. Never by moving or transforming it: a link in the printed file would then land on another page,
 * or nowhere.
 */
export const down = (px: number) =>
  px ? ({ '--down': `${px}px` } as CSSProperties) : undefined;

/** No word alone on the last line. The text keeps its length, so a cut found in it still holds. */
export const tie = (text: string) =>
  text.replace(/ (\S{1,14})\s*$/, (whole) => `\u00a0${whole.slice(1)}`);

export type Piece = PieceSpec & {
  /** A place a reader can be sent to, and that is found again when the design changes. */
  anchor?: string;
  /** What is said again when the group goes on over the page. */
  again?: ReactNode;
  node: ReactNode;
  /** Text that may be cut between lines. `node` holds a <Cuttable/> for it. */
  text?: string;
};
export type Book = {
  pages: Page[];
  pieces: Piece[];
  /** Where every place is, counted from 1. */
  places: ReadonlyMap<string, number>;
};

const CutContext = createContext<Cut | null>(null);
/** The part of a long text that belongs on this page. */
export function Cuttable({ children }: { children: string }) {
  const cut = useContext(CutContext);
  /* The last two words stay together. */
  const whole = tie(children);
  const text = cut
    ? whole.slice(cut.from, cut.to === Infinity ? undefined : cut.to)
    : whole;
  return (
    <span data-cut="" dir="auto">
      {text}
    </span>
  );
}
/** True on every part but the first, where a heading would be said twice. */
export const useGoesOn = () => {
  const cut = useContext(CutContext);
  return Boolean(cut && !cut.first);
};

type Turn = { book: Book | null; scope: string; live: boolean };
export const TurnContext = createContext<Turn>({
  book: null,
  scope: 'book',
  live: false,
});
/** The page a place is on. Two digits stand in for it while the book is being measured. */
export function usePageOf(place: string): string {
  const { book } = useContext(TurnContext);
  return String(book?.places.get(place) ?? 88);
}
/** A link inside the book. It works in the exported PDF too. */
export function To({
  place,
  children,
  className,
  label,
  many,
}: {
  place: string;
  children: ReactNode;
  className?: string;
  label?: string;
  /** One of so many that they stand closer. */
  many?: boolean;
}) {
  const { book, scope, live } = useContext(TurnContext);
  if (book && !book.places.has(place)) return null;
  return live ? (
    <a
      className={className}
      data-many={many || undefined}
      href={`#${scope}-${place}`}
      aria-label={label}
    >
      {children}
    </a>
  ) : (
    <span className={className} data-many={many || undefined}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------- measure */

/** Where each line of a text begins, read from the browser's own layout. */
function linesOf(el: HTMLElement, k: number): Lines | undefined {
  const node = el.querySelector('[data-cut]')?.firstChild;
  if (!(node instanceof Text)) return;
  const text = node.data;
  const range = document.createRange();
  const at = [0];
  let top: number | null = null;
  /* Words, not letters: a line only ever breaks between them. */
  for (const w of text.matchAll(/\S+/g)) {
    range.setStart(node, w.index);
    range.setEnd(node, w.index + 1);
    const r = range.getBoundingClientRect();
    const mid = r.top + r.height / 2;
    if (top === null) top = mid;
    else if (mid > top + r.height * 0.6) {
      at.push(w.index);
      top = mid;
    }
  }
  const high = parseFloat(getComputedStyle(node.parentElement!).lineHeight);
  return Number.isFinite(high) && at.length > 1
    ? { at, high: high * k }
    : undefined;
}

function measure(galley: HTMLElement, pieces: Piece[], frame: Frame): Book {
  /* The page may be zoomed: everything is read back in the page's own pixels. */
  const k = PAGE_W / (galley.getBoundingClientRect().width || PAGE_W);
  const box = (name: string) =>
    galley.querySelector<HTMLElement>(`[data-p="${name}"]`);
  const size: Measured[] = pieces.map((p, i) => {
    const el = box(String(i))!;
    const high = el.getBoundingClientRect().height * k;
    const first = el.querySelector<HTMLElement>('[data-lead]');
    const lead = first
      ? parseFloat(getComputedStyle(first).paddingTop) || 0
      : 0;
    return p.text ? { high, lead, lines: linesOf(el, 1) } : { high, lead };
  });
  const again = new Map<string, number>();
  pieces.forEach((p, i) => {
    if (p.again && p.group)
      again.set(p.group, box(`a${i}`)!.getBoundingClientRect().height * k);
  });
  const pages = paginate(pieces, size, (g) => again.get(g) ?? 0, frame);
  const places = new Map<string, number>();
  pages.forEach((page, n) =>
    page.placed.forEach(({ i, again: said }) => {
      const a = pieces[i]!.anchor;
      if (a && !said && !places.has(a)) places.set(a, n + 1);
    }),
  );
  return { pages, pieces, places };
}

/** Pages of a book, and the hidden sheet they are measured on. `book` is null until its fonts are here. */
export function useBook({
  id,
  pieces,
  frame,
  className,
  rootProps,
  on = true,
}: {
  /** False until somebody is about to look at it. */
  on?: boolean;
  /** Everything that can move a line: design, content, language, cover. Colour is not part of it. */
  id: string;
  pieces: Piece[];
  frame: Frame;
  className: string;
  rootProps: Record<string, unknown>;
}) {
  const galley = useRef<HTMLDivElement>(null);
  const [made, setMade] = useState<{
    id: string;
    pages: Page[];
    places: ReadonlyMap<string, number>;
  } | null>(null);
  const ready = made?.id === id;
  useLayoutEffect(() => {
    const el = galley.current;
    if (ready || !el || !on) return;
    let here = true;
    const run = () => {
      if (here && el.isConnected) {
        const { pages, places } = measure(el, pieces, frame);
        setMade({ id, pages, places });
      }
    };
    /* Asking for the fonts after the text is there: only the ones it uses are waited for. */
    if (document.fonts.status === 'loaded') {
      void el.offsetHeight;
      if ((document.fonts.status as string) === 'loaded') {
        run();
        return () => void (here = false);
      }
    }
    void Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 4000)),
    ]).then(run);
    return () => {
      here = false;
    };
  }, [id, ready, on, pieces, frame]);
  const book = useMemo<Book | null>(
    () => (made ? { ...made, pieces } : null),
    [made, pieces],
  );
  const sheet =
    ready || !on ? null : (
      <div className="bx-galley" aria-hidden="true" inert>
        <div ref={galley} className={className} {...rootProps}>
          {pieces.map((p, i) => (
            <div key={p.id} data-section={p.section}>
              <div className="bx-piece" data-p={i}>
                {p.whole ? null : p.node}
              </div>
              {p.again && p.group ? (
                <div className="bx-piece" data-p={`a${i}`}>
                  {p.again}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  /* While a changed book is measured, the pages of the one before stay where they are. */
  return { book: made && made.pages.length ? book : null, ready, sheet };
}

/** What stands on one page, without the page itself. */
export function PageBody({ book, n }: { book: Book; n: number }) {
  const { scope, live } = useContext(TurnContext);
  const page = book.pages[n]!;
  return page.placed.map(({ i, again, cut, fit }, at) => {
    const p = book.pieces[i];
    if (!p) return null;
    return (
      <div
        key={`${p.id}:${at}`}
        className="bx-piece"
        id={
          live && p.anchor && !again && (!cut || cut.first)
            ? `${scope}-${p.anchor}`
            : undefined
        }
        data-anchor={p.anchor}
        data-whole={p.whole || undefined}
        style={fit ? { zoom: fit } : undefined}
      >
        <CutContext.Provider value={cut ?? null}>
          {again ? p.again : p.node}
        </CutContext.Provider>
      </div>
    );
  });
}
