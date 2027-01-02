'use client';

import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';

/** The Exercise Library: a list of exercises on one sheet, and a body beside it that answers it. */
import { PenLine, Plus, Users, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Exercise, Muscle } from '../../../lib/exercise-catalog/types';
import { EQUIPMENT, type Equipment } from '../../../lib/exercise-catalog/types';
import {
  EQUIPMENT_NAMES,
  MUSCLE_NAMES,
} from '../../../lib/exercise-catalog/vocabulary';
import type { Code, Focus } from './body';
import { DockBar } from './DockBar';
import { Field } from './Field';
import { Glyph } from './glyphs';
import { BodySheet, NumberKeys, PhoneFind, useNarrow } from './Phone';
import { Index, Results } from './Index';
import { Make } from './Make';
import { OpeningLines } from './Opening';
import { otherName } from './model';
import {
  BodyContext,
  EXTRA_NAMES,
  Name,
  Say,
  litOf,
  type Body,
  type Borrowed,
} from './parts';
import { Record } from './Record';
import { Settle } from './Settle';
import { Stage, type Lit } from './Stage';
import { Mark } from './Torso';
import { VideoFilter } from './Video';
import { LibraryStore, useLibrary } from './store';
import type { LibraryPort } from './port';
import type { Locale } from '../../../lib/exercise-catalog/types';

const DARK: Lit = { main: [], help: [] };
/** What the head of the phone page shows when nothing is chosen: the chest and shoulders, unlit. */
const HERO: Focus = { main: ['chest'] };
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A name on screen: where it is and how large it is written. */
type Box = { at: DOMRect; size: number };
const boxOf = (el: Element): Box => ({
  at: el.getBoundingClientRect(),
  size: parseFloat(getComputedStyle(el).fontSize),
});

/** Moves a name from where it was to where it is, growing on the way. Started from what is on screen, so it can be interrupted. */
function travel(el: HTMLElement, from: Box, ms = 460) {
  const to = boxOf(el);
  const rtl = getComputedStyle(el).direction === 'rtl';
  const dx = rtl ? from.at.right - to.at.right : from.at.left - to.at.left;
  const dy = from.at.top - to.at.top;
  const k = from.size / to.size;
  if (
    calm() ||
    (Math.abs(dx) < 1 && Math.abs(dy) < 1 && k === 1) ||
    Math.abs(dy) > 1600
  )
    return;
  el.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${k})`,
        transformOrigin: rtl ? '100% 0' : '0 0',
      },
      { transform: 'none', transformOrigin: rtl ? '100% 0' : '0 0' },
    ],
    { duration: ms, easing: EASE },
  );
}

/** Comes up once what travels past has gone by, so two lines of words never cross. */
const after = (list: Iterable<Element>, wait: number) => {
  if (calm()) return;
  for (const el of list)
    el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      delay: wait,
      easing: 'ease-out',
      fill: 'backwards',
    });
};

function Page() {
  const {
    t,
    locale,
    status,
    place,
    go,
    open,
    queue,
    archive,
    index,
    listed,
    listedIndex,
    now,
    workspace,
    load,
    draft,
  } = useLibrary();
  const field = useRef<HTMLInputElement>(null);
  const phone = useNarrow();
  const [sheet, setSheet] = useState(false);
  const main = useRef<HTMLDivElement>(null);

  /* ------------------------------------------------------------- the body */
  const [pointed, setPointed] = useState<Exercise | Code | null>(null);
  const [borrowed, setBorrowed] = useState<Borrowed | null>(null);
  const body: Body = useMemo(
    () => ({ point: setPointed, borrow: setBorrowed }),
    [],
  );
  const record = place.open
    ? (open.find((e) => e.key === place.open) ?? null)
    : null;
  const typed = place.q.trim();
  const inside = useMemo(
    () =>
      typed && !record
        ? listedIndex.search(typed, {
            muscle: place.muscle ?? undefined,
            equipment: place.equipment ?? undefined,
          })
        : null,
    [typed, record, listedIndex, place.muscle, place.equipment],
  );
  /* What was chosen earlier never hides the only answer: nothing here, so the rest of the library is asked too. */
  const wider = useMemo(() => {
    if (
      !inside ||
      inside.matches.length ||
      !(place.muscle || place.equipment || place.video || place.ours)
    )
      return null;
    const all = index.search(typed);
    return all.matches.length ? all : null;
  }, [
    inside,
    index,
    typed,
    place.muscle,
    place.equipment,
    place.video,
    place.ours,
  ]);
  const result = wider ?? inside;
  const making = place.view === 'new';
  const settling = place.view === 'settle';

  const lit: Lit = useMemo(() => {
    if (borrowed) return borrowed.lit;
    if (pointed)
      return typeof pointed === 'string'
        ? { main: [pointed], help: [], faint: !record }
        : {
            ...litOf(now(pointed)),
            faint: !settling && !making && pointed.key !== record?.key,
          };
    if (record) return litOf(now(record));
    if (result) {
      const said = result.understood.flatMap((u) =>
        u.concept?.kind === 'muscle' ? (u.concept.codes as Muscle[]) : [],
      );
      const top = result.matches[0]?.exercise;
      return said.length
        ? { main: said, help: [] }
        : top &&
            (result.confidence === 'exact' || result.confidence === 'clear')
          ? litOf(top)
          : {
              main: [
                ...new Set(
                  result.matches
                    .slice(0, 12)
                    .flatMap((m) => litOf(m.exercise).main),
                ),
              ],
              help: [],
              faint: true,
            };
    }
    if (place.muscle) return { main: [place.muscle], help: [] };
    return DARK;
  }, [borrowed, pointed, record, result, place.muscle, now, settling, making]);
  /* The light follows attention. The camera follows decisions: a muscle chosen, a record opened. */
  const settlingOne =
    settling && pointed && typeof pointed !== 'string' ? pointed : null;
  /* The camera ignores what is only pointed at, except the exercise being made. */
  const makingOne =
    making && pointed && typeof pointed !== 'string' ? pointed : null;
  const focus: Focus = useMemo(() => {
    if (borrowed) return null;
    const about = record ?? settlingOne ?? makingOne;
    if (about) {
      const l = litOf(now(about));
      return l.main.length ? { ...l, close: true } : null;
    }
    return place.muscle ? { main: [place.muscle] } : null;
  }, [borrowed, record, settlingOne, makingOne, place.muscle, now]);
  const nameOfCode = (c: Code) =>
    (EXTRA_NAMES[c] ?? MUSCLE_NAMES[c as Muscle])[locale];

  /* ----------------------------------------------------- going and returning */
  const flight = useRef<{
    boxes: Map<string, Box>;
    tops: Map<string, number>;
  } | null>(null);
  const home = useRef<{ y: number; whole: number; focus: string | null }>({
    y: 0,
    whole: 0,
    focus: null,
  });
  const [deep, setDeep] = useState(false);
  /** Every name that can be seen, before the page changes. */
  const look = useCallback(() => {
    const boxes = new Map<string, Box>();
    const tops = new Map<string, number>();
    const seen = (x: Element) => {
      const q = x.getBoundingClientRect();
      return q.bottom > 0 && q.top < innerHeight;
    };
    main.current?.querySelectorAll<HTMLElement>('[data-word]').forEach((w) => {
      const name = w.querySelector('[data-name]');
      if (!name || !seen(w)) return;
      boxes.set(w.dataset.word!, boxOf(name));
      tops.set(w.dataset.word!, w.getBoundingClientRect().top);
    });
    const title = document.getElementById('xlb-record-name');
    if (title?.dataset.key) boxes.set(title.dataset.key, boxOf(title));
    return { boxes, tops };
  }, []);
  const openRecord = useCallback(
    (e: Exercise) => {
      if (!record) home.current = { ...home.current, y: scrollY, focus: e.key };
      if (!record) setDeep(scrollY > 300);
      flight.current = look();
      setPointed(null);
      go(
        { open: e.key, view: place.view === 'numbers' ? 'numbers' : 'names' },
        record ? 'replace' : 'push',
      );
    },
    [look, go, record, place.view],
  );
  const back = useCallback(() => {
    flight.current = look();
    setPointed(null);
    if ((window.history.state as { xlb?: boolean } | null)?.xlb)
      window.history.back();
    else
      go(
        { open: null, view: place.view === 'numbers' ? 'numbers' : 'names' },
        'replace',
      );
  }, [look, go, place.view]);
  const show = (view: 'names' | 'numbers') => {
    flight.current = look();
    setDeep(scrollY > 300);
    go({ view }, 'replace');
  };
  /* Browser Back takes the same way home as the button. */
  useEffect(() => {
    const pop = () => (flight.current ??= look());
    // Measured before anything answers the step and draws the other page.
    window.addEventListener('popstate', pop, true);
    return () => window.removeEventListener('popstate', pop, true);
  }, [look]);

  /** Back to the very thing that was pressed, wherever it is listed now. */
  const refocus = (root: HTMLElement) => {
    const key = CSS.escape(home.current.focus ?? '');
    root
      .querySelector<HTMLElement>(
        `[data-word="${key}"], [data-result="${key}"]`,
      )
      ?.focus({ preventScroll: true });
  };
  const where = `${record?.key ?? ''}|${place.view}`;
  const was = useRef({ record: record?.key ?? null, view: place.view });
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { record: record?.key ?? null, view: place.view };
    const f = flight.current;
    flight.current = null;
    if (before.record === (record?.key ?? null) && before.view === place.view)
      return;
    const root = main.current;
    if (!root) return;
    if (record && !before.record)
      window.scrollTo({ top: 0, behavior: 'instant' });
    else if (!record && before.record)
      window.scrollTo({ top: home.current.y, behavior: 'instant' });
    else if (
      before.view !== place.view &&
      (place.view === 'new' ||
        place.view === 'settle' ||
        before.view === 'new' ||
        before.view === 'settle')
    )
      window.scrollTo({ top: 0, behavior: 'instant' });
    if (!record && before.record) refocus(root);
    if (!f) return;
    const near = (list: Iterable<Element>) =>
      [...list].filter((x) => {
        const q = x.getBoundingClientRect();
        return q.bottom > 0 && q.top < innerHeight;
      });
    if (!record && !before.record && before.view !== place.view) {
      /* Names and numbers are the same lines: the one at the top stays where it was, and only the ends change. */
      const anchor = [...f.tops]
        .filter(([, y]) => y > 170)
        .sort((a, b) => a[1] - b[1])[0];
      const el =
        anchor && root.querySelector(`[data-word="${CSS.escape(anchor[0])}"]`);
      if (anchor && el && scrollY > 160)
        window.scrollBy({
          top: el.getBoundingClientRect().top - anchor[1],
          behavior: 'instant',
        });
      after(
        near(
          root.querySelectorAll(
            '.xlb-tool, .xlb-item-go, .xlb-num, .xlb-fill, .xlb-column, .xlb-row-tool, .xlb-row-head h3',
          ),
        ),
        60,
      );
      return;
    }
    if (phone) return;
    /* The name that was pressed becomes the title, and goes back to its line. */
    const key = CSS.escape(record?.key ?? before.record ?? '');
    const el = record
      ? document.getElementById('xlb-record-name')
      : root.querySelector<HTMLElement>(`[data-word="${key}"] [data-name]`);
    const from = f.boxes.get(record?.key ?? before.record ?? '');
    if (el && from && !(record && before.record)) {
      travel(el, from);
      // The other name waits until the title has passed over its place.
      if (record) after(root.querySelectorAll('.xlb-record-other'), 280);
      after(
        record
          ? root.querySelectorAll(
              '.xlb-record-top, .xlb-record-body > :not(.xlb-record-head)',
            )
          : [
              ...root.querySelectorAll('.xlb-head, .xlb-tools-row, .xlb-scope'),
              ...near(
                root.querySelectorAll('.xlb-section-head, .xlb-item, .xlb-row'),
              ).filter((x) => !x.contains(el)),
            ],
        record ? 120 : 90,
      );
    }
    if (record && !before.record)
      document
        .getElementById('xlb-record-name')
        ?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the place changes, reads the rest
  }, [where]);
  /* Another muscle or another tool: the new lines settle in while the body is on its way. */
  const filter = `${place.muscle ?? ''}|${place.equipment ?? ''}${place.video ?? ''}${place.ours ? 'gym' : ''}`;
  const filtered = useRef(filter);
  useLayoutEffect(() => {
    if (filtered.current === filter) return;
    filtered.current = filter;
    /* Everything is listed again: back to the place it was left, once the long list is there. */
    if (filter === '|' && !record)
      window.scrollTo({ top: home.current.whole, behavior: 'instant' });
    if (!record)
      after(
        [
          ...(main.current?.querySelectorAll(
            '.xlb-scope, .xlb-section, .xlb-results',
          ) ?? []),
        ].slice(0, 4),
        60,
      );
  }, [filter, record]);

  /* ------------------------------------------------- leaving what was chosen */
  const listing = !record && !making && !settling && place.view !== 'archive';
  useEffect(() => {
    if (!listing || sheet || borrowed || !main.current) return;
    const create = main.current.querySelector<HTMLButtonElement>(
      '[data-tour="exercise-new"]',
    );
    const clearKeys = tellPageKeys(t.title, [
      ...(open.length || queue.length ? [[t.find, ['/']] as const] : []),
      ...(create ? [[draft ? t.makeOn : t.make, ['N']] as const] : []),
    ]);
    const start = (e: KeyboardEvent) => {
      if (!create || e.code !== 'KeyN' || e.shiftKey || !pageKeyAllowed(e))
        return;
      e.preventDefault();
      create.click();
    };
    document.addEventListener('keydown', start);
    return () => {
      clearKeys();
      document.removeEventListener('keydown', start);
    };
  }, [listing, sheet, borrowed, draft, t, open.length, queue.length]);
  const chosen =
    listing && !!(place.muscle || place.equipment || place.video || place.ours);
  /** The whole body and the whole list again, at the place it was left. */
  const clear = useCallback(() => {
    setPointed(null);
    go({ muscle: null, equipment: null, video: null, ours: false });
  }, [go]);
  useEffect(() => {
    const key = (k: KeyboardEvent) => {
      if (
        k.key !== 'Escape' ||
        k.defaultPrevented ||
        (!record && !chosen) ||
        (k.target as HTMLElement).closest(
          'input, textarea, [role=dialog], .xlb-pop',
        )
      )
        return;
      k.preventDefault();
      if (record) back();
      else clear();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [record, back, chosen, clear]);
  /** Anything that is not a control and not text being selected is empty space. */
  const press = (m: React.MouseEvent) => {
    if (
      !chosen ||
      borrowed ||
      phone ||
      (m.target as Element).closest(
        'button, a, input, textarea, label, [role=dialog], .xlb-dock, .xlb-touch path',
      ) ||
      !getSelection()?.isCollapsed
    )
      return;
    clear();
  };

  const enter = () => {
    const first = result?.matches[0]?.exercise;
    if (
      first &&
      (result.confidence === 'exact' || result.confidence === 'clear')
    )
      openRecord(first);
    else down();
  };
  const pick = (c: Code) => {
    if (borrowed) return borrowed.pick(c as Muscle);
    /* The same muscle again lets it go. */
    if (chosen && place.muscle === c) return (setSheet(false), clear());
    setPointed(null);
    setSheet(false);
    if (!chosen && !record) home.current.whole = scrollY;
    // The step is written first: the browser remembers where the page stood, and Back returns there.
    go({
      muscle: c as Muscle,
      open: null,
      q: '',
      view: place.view === 'numbers' ? 'numbers' : 'names',
    });
    flightless();
  };
  /* The light keeps to the muscle being read, once the scrolling rests. */
  const [read, setRead] = useState<Muscle | null>(null);
  useEffect(() => {
    if (!listing || place.muscle || typed) return;
    let id: ReturnType<typeof setTimeout>;
    const settle = () => {
      const at = [
        ...(main.current?.querySelectorAll<HTMLElement>('[data-section]') ??
          []),
      ]
        .filter(
          (x) =>
            x.getBoundingClientRect().top < (phone ? innerHeight * 0.45 : 190),
        )
        .at(-1);
      setRead(
        at && (phone ? scrollY < 260 : scrollY > 60)
          ? (at.dataset.section as Muscle)
          : null,
      );
    };
    const onScroll = () => (clearTimeout(id), (id = setTimeout(settle, 130)));
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => (
      clearTimeout(id),
      window.removeEventListener('scroll', onScroll)
    );
  }, [phone, listing, place.muscle, typed]);
  const down = () =>
    main.current
      ?.querySelector<HTMLElement>(
        '[data-result], .xlb-index [data-word], .xlb-index [data-cell]',
      )
      ?.focus();
  const shining: Lit =
    lit.main.length ||
    lit.help.length ||
    !read ||
    !listing ||
    place.muscle ||
    typed
      ? lit
      : { main: [read], help: [], reading: true };
  const leave = () => (setPointed(null), go({ view: 'names' }, 'replace'));

  if (status === 'loading') return <OpeningLines locale={locale} />;
  if (status === 'failed')
    return (
      <div className="xlb-page" data-state={status}>
        <header className="xlb-head">
          <Mark lit={DARK} />
          <div>
            <h1 className="xlb-title">{t.title}</h1>
          </div>
        </header>
        <div className="xlb-empty" role="alert">
          <p>{t.loadFailed}</p>
          <p className="xlb-soft">{t.loadFailedWhy}</p>
          <button type="button" className="xlb-go" onClick={() => void load()}>
            {t.retry}
          </button>
        </div>
      </div>
    );
  /* What the light is about, under the body: the other name and the numbers of what is pointed at, or the way out of a muscle. */
  const about =
    pointed &&
    typeof pointed !== 'string' &&
    listing &&
    place.view !== 'numbers'
      ? pointed
      : null;
  const idle =
    listing && !typed && !place.muscle && place.view === 'names' && !pointed;
  const caption = about ? (
    <>
      {otherName(about, locale) && (
        <b>
          <bdi lang={locale === 'ar' ? 'en' : 'ar'}>
            {otherName(about, locale)}
          </bdi>
        </b>
      )}
      <Say p={now(about).defaults} />
    </>
  ) : idle && open.length ? (
    t.bodyCue
  ) : listing && place.muscle && place.view === 'names' && !typed ? (
    <button type="button" className="xlb-second" onClick={clear}>
      <X aria-hidden size={16} />
      {t.allMuscles}
      <kbd>Esc</kbd>
    </button>
  ) : null;
  const nothing = !open.length && !queue.length;
  const ours = workspace ? open.filter((e) => e.workspace).length : 0;
  /* An address that leads nowhere says so. Only the owner is told that a record waits or was archived. */
  const waits = queue.some((e) => e.key === place.open);
  const gone = archive.some((e) => e.key === place.open);
  return (
    <BodyContext.Provider value={body}>
      <div
        className="xlb-page"
        data-view={record ? 'record' : place.view}
        data-own={workspace ? '' : undefined}
        data-phone={phone || undefined}
        onClick={press}
      >
        {phone ? (
          <>
            <Stage
              lit={shining}
              focus={focus ?? HERO}
              nameOf={nameOfCode}
              turn={t.turn}
              still
            />
            {(sheet || borrowed) && (
              <BodySheet
                lit={lit}
                nameOf={nameOfCode}
                borrowed={borrowed}
                onPick={pick}
                onClose={() => (borrowed ? borrowed.done?.() : setSheet(false))}
              />
            )}
          </>
        ) : (
          <Stage
            lit={shining}
            focus={focus}
            quiet={place.view === 'numbers' && !record && !borrowed}
            caption={caption}
            nameOf={nameOfCode}
            turn={t.turn}
            onPoint={(c) => !borrowed && setPointed(c)}
            onPick={pick}
          />
        )}
        <div ref={main} className="xlb-main">
          {(listing || place.view === 'archive') &&
            !record &&
            !settling &&
            !making && (
              <header className="xlb-head">
                <Mark lit={shining} />
                <div>
                  <h1 className="xlb-title">{t.title}</h1>
                  {!nothing && (
                    <p className="xlb-facts-line">
                      <span>{t.countOf(open.length)}</span>
                      {listing && ours > 0 && (
                        <button
                          type="button"
                          className="xlb-quiet xlb-ours"
                          aria-pressed={place.ours}
                          onClick={() => {
                            if (!chosen) home.current.whole = scrollY;
                            go({ ours: !place.ours });
                          }}
                        >
                          <Users aria-hidden size={15} />
                          {t.oursOf(ours)}
                          {place.ours && <X aria-hidden size={14} />}
                        </button>
                      )}
                      {queue.length > 0 && (
                        <button
                          type="button"
                          className="xlb-link"
                          data-tour="exercise-settle"
                          onClick={() =>
                            go({ view: 'settle', q: '', open: null })
                          }
                        >
                          {t.toSettle(queue.length)}
                        </button>
                      )}
                      {listing && (
                        <VideoFilter
                          onPress={() =>
                            !chosen && (home.current.whole = scrollY)
                          }
                        />
                      )}
                    </p>
                  )}
                </div>
                {!nothing && (
                  <button
                    type="button"
                    className="xlb-go xlb-make-go"
                    data-tour="exercise-new"
                    onClick={() => go({ view: 'new' })}
                  >
                    {draft ? (
                      <PenLine aria-hidden size={17} />
                    ) : (
                      <Plus aria-hidden size={18} />
                    )}
                    <span>{draft ? t.makeOn : t.make}</span>
                  </button>
                )}
                {phone && (
                  <button
                    type="button"
                    className="xlb-hero"
                    aria-label={t.chooseOnBody}
                    onClick={() => setSheet(true)}
                  />
                )}
              </header>
            )}
          <div
            className="xlb-paper"
            data-wide={(place.view === 'numbers' && !record) || undefined}
          >
            {record ? (
              <Record e={record} onOpen={openRecord} onBack={back} />
            ) : settling ? (
              <Settle onBack={leave} />
            ) : making ? (
              <Make
                start={typed}
                onBack={leave}
                onMade={(e) => (
                  setPointed(null),
                  go({ view: 'names', q: '', open: e.key }, 'replace')
                )}
              />
            ) : (
              <>
                {place.open && (
                  <p className="xlb-lost" role="status">
                    {waits ? t.itWaits : gone ? t.itsArchived : t.notHere}{' '}
                    {(waits || gone) && (
                      <button
                        type="button"
                        className="xlb-link"
                        onClick={() =>
                          go({ open: null, view: waits ? 'settle' : 'archive' })
                        }
                      >
                        {waits
                          ? t.toSettle(queue.length)
                          : t.archivedList(archive.length)}
                      </button>
                    )}
                    <button
                      type="button"
                      className="xlb-quiet"
                      onClick={() => go({ open: null }, 'replace')}
                    >
                      {t.close}
                    </button>
                  </p>
                )}
                {nothing ? (
                  <div className="xlb-empty">
                    <p>{t.emptyLibrary}</p>
                    <p className="xlb-soft">{t.emptyWhy}</p>
                    <button
                      type="button"
                      className="xlb-go"
                      data-tour="exercise-new"
                      onClick={() => go({ view: 'new' })}
                    >
                      <Plus aria-hidden size={18} />
                      {t.make}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="xlb-bar">
                      {phone ? (
                        <PhoneFind
                          result={result}
                          beyond={!!wider}
                          onOpen={openRecord}
                          onEnter={enter}
                          onBody={() => setSheet(true)}
                          onAdd={() => go({ view: 'new' })}
                        />
                      ) : (
                        <Field ref={field} onEnter={enter} onDown={down} />
                      )}
                      <div
                        className="xlb-switch"
                        role="radiogroup"
                        aria-label={t.view}
                        data-at={place.view}
                      >
                        {(['names', 'numbers'] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={place.view === v}
                            tabIndex={place.view === v ? 0 : -1}
                            onClick={() => place.view !== v && show(v)}
                            onKeyDown={(k) =>
                              ['ArrowLeft', 'ArrowRight'].includes(k.key) &&
                              (k.preventDefault(),
                              show(v === 'names' ? 'numbers' : 'names'),
                              (
                                (v === 'names'
                                  ? k.currentTarget.nextElementSibling
                                  : k.currentTarget
                                      .previousElementSibling) as HTMLElement | null
                              )?.focus())
                            }
                          >
                            {t[v]}
                          </button>
                        ))}
                      </div>
                    </div>
                    {listing && (
                      <Tools
                        onPress={() =>
                          !chosen && (home.current.whole = scrollY)
                        }
                      />
                    )}
                    {phone && place.view === 'numbers' && (
                      <NumberKeys root={main} />
                    )}
                    {listing && place.muscle && (
                      <header className="xlb-scope">
                        <h2>{MUSCLE_NAMES[place.muscle][locale]}</h2>
                        <span>
                          {t.countOf(
                            listed.filter(
                              (e) =>
                                e.primary === place.muscle &&
                                (!place.equipment ||
                                  e.equipment.includes(place.equipment)),
                            ).length,
                          )}
                        </span>
                        <button
                          type="button"
                          className="xlb-second"
                          onClick={clear}
                        >
                          <X aria-hidden size={16} />
                          {t.allMuscles}
                        </button>
                      </header>
                    )}
                    {place.view === 'archive' ? (
                      <Archive />
                    ) : result && place.view !== 'numbers' && !phone ? (
                      <Results
                        result={result}
                        beyond={!!wider}
                        onOpen={openRecord}
                        onUp={() => field.current?.focus()}
                        onAdd={() => go({ view: 'new' })}
                      />
                    ) : (
                      <Index
                        whole={deep}
                        beyond={!!wider}
                        only={place.view === 'numbers' ? result : null}
                        onAdd={() => go({ view: 'new' })}
                        onOpen={openRecord}
                        onSection={() => (
                          (home.current.whole = scrollY),
                          window.scrollTo({ top: 0, behavior: 'instant' })
                        )}
                      />
                    )}
                    {archive.length > 0 &&
                      !result &&
                      place.view !== 'archive' && (
                        <button
                          type="button"
                          className="xlb-quiet xlb-archive-link"
                          onClick={() => go({ view: 'archive' })}
                        >
                          {t.archivedList(archive.length)}
                        </button>
                      )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <DockBar />
      </div>
    </BodyContext.Provider>
  );
  function flightless() {
    flight.current = null;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

/** Every kind of equipment the library uses, with its sign. It filters the list and explains it. */
function Tools({ onPress }: { onPress: () => void }) {
  const { t, locale, place, go, open, listed } = useLibrary();
  const here = useMemo(
    () =>
      new Set(
        listed
          .filter(
            (e) =>
              !place.muscle ||
              e.primary === place.muscle ||
              e.secondary.includes(place.muscle),
          )
          .flatMap((e) => e.equipment[0] ?? []),
      ),
    [listed, place.muscle],
  );
  const all = useMemo(
    () => EQUIPMENT.filter((q) => open.some((e) => e.equipment[0] === q)),
    [open],
  );
  if (all.length < 2) return null;
  const press = (q: Equipment) => (
    onPress(),
    go({ equipment: place.equipment === q ? null : q })
  );
  return (
    <div className="xlb-tools-row" role="group" aria-label={t.tool}>
      {all.map((q) => (
        <button
          key={q}
          type="button"
          className="xlb-filter"
          aria-pressed={place.equipment === q}
          disabled={!here.has(q) && place.equipment !== q}
          onClick={() => press(q)}
        >
          <Glyph of={q} size={23} />
          <span>{EQUIPMENT_NAMES[q][locale]}</span>
        </button>
      ))}
    </div>
  );
}

function Archive() {
  const { t, archive, setState, setDock, go } = useLibrary();
  const bring = async (key: string) =>
    void (
      (await setState(key, 'active')) ||
      setDock({ state: 'told', text: t.notDone, bad: true })
    );
  return (
    <section className="xlb-section">
      <header className="xlb-section-head">
        <h2>{t.archived}</h2>
      </header>
      <ul className="xlb-instead">
        {archive.map((e) => (
          <li key={e.key}>
            <span>
              <Name e={e} />
            </span>
            <button
              type="button"
              className="xlb-link"
              onClick={() => void bring(e.key)}
            >
              {t.restore}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="xlb-quiet"
        onClick={() => go({ view: 'names' })}
      >
        {t.settleBack}
      </button>
    </section>
  );
}

export function ExerciseLibrary({
  port,
  locale,
}: {
  port: LibraryPort;
  locale: Locale;
}) {
  return (
    <LibraryStore port={port} locale={locale}>
      <main className="xlb">
        <Page />
      </main>
    </LibraryStore>
  );
}
