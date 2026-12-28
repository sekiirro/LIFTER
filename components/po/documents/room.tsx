'use client';

/** What the desk and the hand share: which books are out, which place in them, and what is written to the draft. */
import { usePathname } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Made } from '../../documents/books/Book';
import type {
  BookArtwork,
  DocumentColorMode,
  DocumentKind,
  DocumentLocale,
  DocumentDesignId,
} from '../../../lib/documents/types';
import { useStudio } from '../studio/store';
import { LOGO } from '../studio/picture-file';
import { Upload } from './own/Upload';
import type { OwnDesign } from './port';
import {
  firstThing,
  pageAt,
  spotOf,
  STYLES,
  useShelf,
  type Shelf,
  type Spot,
  type Whose,
} from './shelf';
import { kindAhead, KINDS, useBooks } from './store';
import { booksCopy, type BooksCopy } from './words';

export type View = 'line' | 'open' | 'whole';
type Room = {
  c: BooksCopy;
  ar: boolean;
  whose: Whose;
  kind: DocumentKind;
  setKind: (k: DocumentKind) => void;
  view: View;
  setView: (v: View) => void;
  /** The draft's design for the plans that are out. */
  style: DocumentDesignId;
  use: (s: DocumentDesignId, artwork?: string) => void;
  /** What there is to choose from: LIFTER's three, and the workspace's own where it has one. */
  styles: readonly DocumentDesignId[];
  /** The own design that is out: the draft's, or the newest. */
  own: OwnDesign | null;
  /** Opens and closes the place where a PDF becomes an own design. */
  upload: (open: boolean, file?: File) => void;
  /** The pages of any own design, for a book that is not the draft's. */
  pagesOf: (id: string | undefined) => BookArtwork | null;
  paint: (mode: DocumentColorMode, hex?: string) => void;
  /** One change back. The book it belongs to comes out, so it is seen. */
  back: () => void;
  /** The language the books are shown in now. */
  shown: DocumentLocale;
  show: (l: DocumentLocale) => void;
  shelf: Shelf;
  made: Made;
  /** The same place in each design. */
  pageIn: (m: Made) => number;
  page: number;
  setPage: (n: number) => void;
};
const START: Spot = { anchor: 'cover', into: 0 };
const Context = createContext<Room | null>(null);
export const useRoom = () => useContext(Context)!;

export function Room({
  top,
  children,
}: {
  /** Starts at the first page, not at the first meal. */ top: boolean;
  children: ReactNode;
}) {
  const { model, locale } = useStudio();
  const books = useBooks();
  const path = usePathname();
  const [asked] = useState(
    () =>
      new URLSearchParams(
        typeof window === 'undefined' ? '' : window.location.search,
      ),
  );
  const [kind, setKind] = useState<DocumentKind>(
    asked.get('book') === 'workout' ? 'workout' : 'nutrition',
  );
  const [view, setView] = useState<View>(
    asked.get('view') === 'open'
      ? 'open'
      : asked.get('view') === 'whole'
        ? 'whole'
        : 'line',
  );
  const [spots, setSpots] = useState<Partial<Record<DocumentKind, Spot>>>({});
  const [look, setLook] = useState<DocumentLocale | null>(null);
  /* A colour being dragged is drawn as fast as this device can, never faster. */
  const config = useDeferredValue(books.draft);
  const forced = books.draft.localeMode;
  const shown: DocumentLocale = forced === 'client' ? (look ?? locale) : forced;
  const logo = model.look.images[LOGO.id] ?? null;
  const whose = useMemo<Whose>(
    () => ({ name: model.name, colour: model.look.colour, logo }),
    [model.name, model.look.colour, logo],
  );
  const [up, setUp] = useState<{ open: boolean; file: File | null; n: number }>(
    {
      open: false,
      file: null,
      n: 0,
    },
  );
  const { designs } = books;
  const pagesOf = useCallback(
    (id: string | undefined) =>
      designs?.find((d) => d.id === id)?.artwork ?? null,
    [designs],
  );
  const ownOf = (k: DocumentKind) =>
    designs?.find((d) => d.id === books.draft[k].artwork) ??
    designs?.[0] ??
    null;
  const own = ownOf(kind);
  const shelf = useShelf({
    whose,
    config,
    locale: shown,
    kind,
    own: {
      nutrition: ownOf('nutrition')?.artwork ?? null,
      workout: ownOf('workout')?.artwork ?? null,
    },
  });
  const style = books.draft[kind].templateId;
  const styles = useMemo(
    () => (own ? [...STYLES, 'own' as const] : STYLES),
    [own],
  );
  const made = shelf.of(kind, style);
  const spot = spots[kind] ?? (top ? START : firstThing(made.reading));
  const pageIn = (m: Made) => (m.book ? pageAt(m.book, spot) : 1);
  const page = pageIn(made);
  const { book } = made;
  const setPage = useCallback(
    (n: number) => {
      if (book)
        setSpots((s) => ({
          ...s,
          [kind]: spotOf(book, Math.max(1, Math.min(book.pages.length, n))),
        }));
    },
    [book, kind],
  );
  /* The address says which books are open, so coming back or sharing it lands in the same place. */
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('section') !== 'documents') return;
    if (kind === 'workout') q.set('book', kind);
    else q.delete('book');
    if (view === 'line') q.delete('view');
    else q.set('view', view);
    window.history.replaceState(null, '', `${path}?${q}`);
  }, [kind, view, path]);
  const { edit, undo, draft } = books;
  const back = useCallback(() => {
    const to = undo();
    const other = to && KINDS.filter((k) => kindAhead(draft, to, k));
    if (other?.length && !other.includes(kind)) setKind(other[0]!);
  }, [undo, draft, kind]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey)) return;
      if (e.shiftKey || e.altKey || e.defaultPrevented) return;
      /* Letters being typed have an undo of their own. */
      const at = e.target as HTMLElement;
      if (
        at.closest?.('input:not([type="range"]), textarea, [contenteditable]')
      )
        return;
      e.preventDefault();
      back();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [back]);
  const value: Room = {
    c: booksCopy(locale),
    ar: locale === 'ar',
    whose,
    kind,
    setKind,
    view,
    setView,
    style,
    use: (s, artwork = own?.id) =>
      edit((c) => {
        if (s === 'own')
          return artwork
            ? {
                ...c,
                [kind]: {
                  edition: 2,
                  templateId: 'own',
                  colorMode: 'workspace',
                  accentColor: null,
                  artwork,
                },
              }
            : c;
        const { colorMode, accentColor } = c[kind];
        return {
          ...c,
          [kind]: { edition: 2, templateId: s, colorMode, accentColor },
        };
      }),
    styles,
    own,
    upload: (open, file) =>
      setUp((u) => ({ open, file: file ?? null, n: u.n + 1 })),
    pagesOf,
    paint: (mode, hex) =>
      edit((c) => ({
        ...c,
        [kind]: {
          ...c[kind],
          colorMode: mode,
          accentColor: mode === 'custom' ? hex! : null,
        },
      })),
    back,
    shown,
    show: setLook,
    shelf,
    made,
    pageIn,
    page,
    setPage,
  };
  return (
    <Context.Provider value={value}>
      {shelf.galleys}
      {children}
      <Upload
        key={up.n}
        open={up.open}
        file={up.file}
        onClose={() => setUp((u) => ({ ...u, open: false }))}
      />
    </Context.Provider>
  );
}
