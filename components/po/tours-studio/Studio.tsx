'use client';

/** Product Tours: every tour, choosing a page for a new one, and the tour that is open. */
import { Link2 } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { Tooltip } from 'radix-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  effectiveStatus,
  newTourStep,
  type Release,
  type Tour,
} from '../../../lib/platform-owner/releases';
import type { Role } from '../../../lib/tours/find';
import type { Known } from '../../../lib/tours/health';
import { isSignOut } from '../../../lib/device/here';
import { useReportUnsaved } from '../deck/useReportUnsaved';
import { Editor } from './Editor';
import { Flight, useFlight } from './Flight';
import type { Phase } from './Dusk';
import { refreshCaptures, useCaptureTurn } from './captures';
import type { Look } from './known';
import { Library, useRows } from './Library';
import { useSpot } from './place';
import { Start, type Chosen } from './Start';
import {
  isBlank,
  StoreCtx,
  stored,
  useStore,
  useToursStore,
  type GivenTour,
  type Keep,
  type ToursPort,
} from './store';
import { useThemeName } from './theme';
import { TileMark } from './TileMark';
import {
  Ask,
  Btn,
  ToastLine,
  ToastScope,
  useNarrow,
  usePhone,
  useSay,
  useToasts,
  useWords,
  WordsScope,
  useFocusHomes,
} from './ui';
import './base.css';
import './library.css';
import './editor.css';
import './start.css';

export type StudioProps = {
  locale: 'en' | 'ar';
  tours: readonly GivenTour[];
  releases: Release[];
  load?: 'ready' | 'loading' | 'error';
  onReload?: () => void;
  port: ToursPort;
  known: Known;
  keep: Keep;
  redesign?: React.ComponentProps<typeof Editor>['redesign'];
  brand?: string | null;
  /** Everybody LIFTER has pages for. */
  roles?: readonly Role[];
  /** Where releases live, for the links that go there. */
  releasesHref: string;
};

export function Studio(props: StudioProps) {
  return (
    <WordsScope locale={props.locale}>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delayDuration={380} skipDelayDuration={250}>
          <Room {...props} />
        </Tooltip.Provider>
      </MotionConfig>
    </WordsScope>
  );
}

function Room({
  tours,
  releases,
  load = 'ready',
  onReload,
  port,
  known,
  keep,
  redesign,
  brand = null,
  roles,
  releasesHref,
}: StudioProps) {
  const { c, locale, dir } = useWords();
  const store = useToursStore({ tours, releases, port, keep });
  const theme = useThemeName();
  const look: Look = useMemo(() => ({ locale, theme }), [locale, theme]);
  const { spot, go } = useSpot();
  const { toast, say, clear } = useToasts();
  const phone = usePhone();
  const narrow = useNarrow();
  const root = useRef<HTMLElement>(null);
  const [fresh, setFresh] = useState<{
    tour: Tour;
    path: string;
    pointed: boolean;
  } | null>(null);
  const [asking, setAsking] = useState<{
    what: 'delete' | 'uses';
    tour: Tour;
  } | null>(null);
  const flight = useFlight();
  useFocusHomes();
  // Signing out: what is kept on this device is still this person's afterwards, and the shelf itself says if it is not.
  useReportUnsaved((asked) => !isSignOut(asked) && store.risky());
  // Captures retaken since this page was built. What is drawn from them is drawn again; the tours stay as they are.
  const taken = useCaptureTurn();
  useEffect(() => void refreshCaptures(), []);

  const kept = useRef(false);
  useEffect(() => {
    if (kept.current || store.restored.length === 0) return;
    kept.current = true;
    say(c.kept);
  }, [store.restored, say, c]);

  const open = spot.tour
    ? (store.get(spot.tour) ??
      (fresh?.tour.id === spot.tour ? fresh.tour : null))
    : null;
  // An address of a tour that is not there any more goes to the list, and says why.
  const missing = spot.tour !== null && open === null && load === 'ready';
  useEffect(() => {
    if (!missing) return;
    go({ tour: null, step: null, play: null }, true);
    say(c.gone);
  }, [missing, go, say, c]);

  const place = open
    ? 'tour'
    : spot.fresh || (load === 'ready' && store.list.length === 0)
      ? 'pages'
      : 'list';

  /* Going from one to the other: which one was left, and what is still on its way. */
  const [way, setWay] = useState<{ place: string; from: string | null }>({
    place,
    from: null,
  });
  const [rise, setRise] = useState<Exclude<Phase, 'asleep'> | null>(null);
  const [dim, setDim] = useState<number | null>(null);
  if (way.place !== place) {
    setWay({ place, from: way.place });
    if (place !== 'tour') setRise(null);
  }
  const settle = useCallback(() => setRise(null), []);
  useEffect(() => {
    if (rise !== 'gone') return;
    const t = window.setTimeout(settle, 180);
    return () => window.clearTimeout(t);
  }, [rise, settle]);
  useEffect(() => {
    if (dim === null) return;
    const t = window.setTimeout(() => setDim(null), 170);
    return () => window.clearTimeout(t);
  }, [dim]);

  /* The list keeps its place while a tour is open. */
  const scroll = useRef<{ y: number; top: number | null }>({ y: 0, top: null });
  const last = useRef<string | null>(null);
  const wasPlace = useRef(place);
  useEffect(() => {
    if (wasPlace.current === place) return;
    const from = wasPlace.current;
    wasPlace.current = place;
    // Back from a tour that was made here means the list, not the question it began with.
    if (from === 'tour' && place === 'pages' && madeRef.current) {
      window.history.back();
      return;
    }
    if (place === 'list') {
      const id = last.current;
      const tile = () =>
        id === null
          ? null
          : (root.current?.querySelector<HTMLElement>(
              `[data-tour-id="${id}"] .tg-open`,
            ) ?? null);
      window.scrollTo(0, scroll.current.y);
      // Tiles further down learn their height as they come into view, so the tour is held where it was for a moment.
      let left = 5;
      let frame = requestAnimationFrame(function hold() {
        const el = tile();
        if (!el || scroll.current.top === null) return;
        const off = el.getBoundingClientRect().top - scroll.current.top;
        if (Math.abs(off) > 1) window.scrollBy(0, off);
        if (left-- > 0) frame = requestAnimationFrame(hold);
      });
      if (from === 'tour')
        requestAnimationFrame(() => tile()?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(frame);
    } else window.scrollTo(0, 0);
  }, [place]);

  const enter = useCallback(
    (tour: Tour, step?: string | null, play: string | null = null) => {
      scroll.current = {
        y: window.scrollY,
        top:
          root.current
            ?.querySelector(`[data-tour-id="${tour.id}"] .tg-open`)
            ?.getBoundingClientRect().top ?? null,
      };
      last.current = tour.id;
      if (!play) flight.leave(tour, look);
      go({ tour: tour.id, step: step ?? null, play, fresh: false });
      if (play)
        window.history.replaceState(
          { ...window.history.state, tgPlay: 'list' },
          '',
        );
    },
    [flight, go, look],
  );
  /** The page looked at last, for coming back to the question. */
  const at = useRef<string | null>(spot.at);
  const wait = useRef(0);
  const lookAt = useCallback(
    (id: string) => {
      at.current = id;
      // Browsers allow only so many address changes a minute.
      window.clearTimeout(wait.current);
      wait.current = window.setTimeout(() => go({ at: id }, true), 300);
    },
    [go],
  );
  useEffect(() => () => window.clearTimeout(wait.current), []);
  const begin = ({ page, anchor }: Chosen) => {
    const id = crypto.randomUUID();
    const blank: Tour = {
      id,
      name: '',
      portal: page.portal,
      steps: [],
      updatedAt: new Date().toISOString(),
    };
    window.clearTimeout(wait.current);
    go({ at: page.id }, true);
    at.current = page.id;
    setFresh({ tour: blank, path: page.path, pointed: anchor !== null });
    last.current = id;
    // Pointed at a part already: that is the first step.
    const step = anchor ? newTourStep(page.path, anchor) : null;
    if (step) store.change({ ...blank, steps: [step] }, null);
    if (step && !narrow) flight.wake(id);
    setRise(step ? 'gone' : 'rising');
    go({ tour: id, step: step?.id ?? null, fresh: false, at: null });
    window.history.replaceState(
      { ...window.history.state, tgFrom: 'start' },
      '',
    );
  };
  const made = open?.steps.some((s) => !isBlank(s)) ?? false;
  const madeRef = useRef(made);
  useEffect(() => {
    if (open) madeRef.current = made;
  }, [open, made]);
  const toList = useCallback(() => {
    // Nothing was pointed at yet: back to the question, with the same page lit.
    if (spot.tour && spot.tour === fresh?.tour.id && !madeRef.current) {
      if (window.history.state?.tgFrom === 'start') window.history.back();
      else go({ tour: null, step: null, fresh: true, at: at.current }, true);
      return;
    }
    if (spot.tour) {
      last.current = spot.tour;
      flight.home(spot.tour);
    }
    go({ tour: null, step: null, play: null, fresh: false });
  }, [flight, go, spot.tour, fresh]);

  const rows = useRows(store, known);
  const duplicate = (tour: Tour) => {
    const copy: Tour = {
      ...structuredClone(stored(tour)),
      id: crypto.randomUUID(),
      name: c.copyOf(tour.name.slice(0, 100)),
      updatedAt: new Date().toISOString(),
    };
    copy.steps = copy.steps.map((s) => ({
      ...s,
      id: `t-${crypto.randomUUID().slice(0, 8)}`,
    }));
    store.change(copy, null);
    say(c.duplicated, { label: c.edit, run: () => enter(copy) });
  };

  return (
    <StoreCtx.Provider value={store}>
      <ToastScope value={say}>
        <main
          ref={root}
          className="tg tg-page"
          dir={dir}
          lang={locale}
          data-place={place}
          data-flying={flight.quiet || undefined}
          data-rising={rise ?? undefined}
          data-product-tours=""
        >
          {load === 'loading' ? (
            <Waiting label={c.loading} title={c.title} />
          ) : load === 'error' ? (
            <div className="tg-none" role="alert">
              <h1>{c.loadFailed}</h1>
              <p>{c.loadFailedBody}</p>
              <Btn look="main" onClick={onReload}>
                {c.tryAgain}
              </Btn>
            </div>
          ) : place === 'tour' && open ? (
            <Editor
              key={`${open.id}:${taken}`}
              tour={open}
              spot={spot}
              go={go}
              known={known}
              redesign={redesign ?? null}
              brand={brand}
              onLeave={toList}
              onUses={(tour) => setAsking({ what: 'uses', tour })}
              onDelete={(tour) => setAsking({ what: 'delete', tour })}
              startPath={fresh?.tour.id === open.id ? fresh.path : null}
              writes={fresh?.tour.id === open.id && fresh.pointed}
            />
          ) : null}
          {load === 'ready' && (place === 'list' || dim !== null) ? (
            <div
              key="list"
              className="tg-list"
              data-dim={dim === null ? undefined : ''}
              data-lit={way.from === 'pages' ? '' : undefined}
              inert={dim !== null}
              style={dim ? { translate: `0 ${-dim}px` } : undefined}
            >
              <Library
                key={taken}
                rows={rows}
                look={look}
                spot={spot}
                go={go}
                onOpen={enter}
                onPlay={(tour) => enter(tour, null, 'all')}
                onDuplicate={duplicate}
                onDelete={(tour) => setAsking({ what: 'delete', tour })}
                onUses={(tour) => setAsking({ what: 'uses', tour })}
                onNew={() => {
                  scroll.current = { y: window.scrollY, top: null };
                  setDim(window.scrollY);
                  // The list says whose tours are on it: most likely the next one is for them too.
                  go({
                    fresh: true,
                    at:
                      at.current ??
                      (spot.who === 'all' ? null : `${spot.who}:`),
                  });
                }}
              />
            </div>
          ) : null}
          {load === 'ready' && (place === 'pages' || rise) ? (
            <Start
              key={`start:${taken}`}
              roles={roles}
              look={look}
              known={known}
              at={spot.at}
              empty={store.list.length === 0 && fresh === null}
              phase={place === 'pages' ? 'asleep' : (rise ?? 'rising')}
              opens={way.from === 'tour' ? 'from-page' : 'from-part'}
              onAt={lookAt}
              onChoose={begin}
              onBack={() => go({ fresh: false, at: null })}
              onRisen={settle}
            />
          ) : null}
          <Flight flight={flight} inTour={place === 'tour'} />
          <Delete
            tour={asking?.what === 'delete' ? asking.tour : null}
            onClose={() => setAsking(null)}
            onGone={() => {
              if (spot.tour) go({ tour: null, step: null, play: null }, true);
            }}
            releasesHref={releasesHref}
          />
          <Uses
            tour={asking?.what === 'uses' ? asking.tour : null}
            onClose={() => setAsking(null)}
            onTry={(tour) => {
              setAsking(null);
              enter(tour, spot.step, 'release');
            }}
            releasesHref={releasesHref}
          />
          <ToastLine
            toast={toast}
            clear={clear}
            full={narrow && place === 'tour'}
            docked={phone && place === 'tour'}
          />
        </main>
      </ToastScope>
    </StoreCtx.Provider>
  );
}

function Waiting({ label, title }: { label: string; title: string }) {
  return (
    <div aria-busy>
      <header className="tg-head">
        <TileMark />
        <div className="tg-head-words">
          <h1>{title}</h1>
          <p className="tg-facts" role="status">
            {label}
          </p>
        </div>
      </header>
      <ul className="tg-grid tg-ghosts" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i}>
            <i />
            <b />
            <span />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReleaseList({ releases }: { releases: Release[] }) {
  const { c, locale } = useWords();
  const day = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Cairo',
    },
  );
  const now = new Date();
  return (
    <ul className="tg-releases">
      {releases.map((r) => {
        const status = effectiveStatus(r, now);
        return (
          <li key={r.id}>
            <b>
              <bdi>{r.title[locale] || r.title.en || r.title.ar}</bdi>
            </b>
            <span data-tone={status === 'published' ? 'tint' : undefined}>
              {r.version ? (
                <>
                  <bdi>{r.version}</bdi>
                  <i aria-hidden />
                </>
              ) : null}
              {status === 'published'
                ? c.published
                : status === 'scheduled' && r.publishAt
                  ? c.scheduled(day.format(new Date(r.publishAt)))
                  : c.draft}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Uses({
  tour,
  onClose,
  onTry,
  releasesHref,
}: {
  tour: Tour | null;
  onClose: () => void;
  onTry: (tour: Tour) => void;
  releasesHref: string;
}) {
  const { c } = useWords();
  const { usesOf } = useStore();
  const held = useHeld(tour);
  const list = held ? usesOf(held.id) : [];
  return (
    <Ask open={tour !== null} onClose={onClose} title={c.uses}>
      {list.length ? <ReleaseList releases={list} /> : <p>{c.usesNone}</p>}
      <footer>
        <a className="tg-btn tg-quiet" href={releasesHref}>
          <Link2 size={17} aria-hidden />
          <span>{c.openReleases}</span>
        </a>
        {list.length && held ? (
          <Btn look="main" onClick={() => onTry(held)}>
            {c.tryRelease}
          </Btn>
        ) : (
          <Btn onClick={onClose}>{c.close}</Btn>
        )}
      </footer>
    </Ask>
  );
}

function Delete({
  tour,
  onClose,
  onGone,
  releasesHref,
}: {
  tour: Tour | null;
  onClose: () => void;
  onGone: () => void;
  releasesHref: string;
}) {
  const { c, locale } = useWords();
  const store = useStore();
  const say = useSay();
  const held = useHeld(tour);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const uses = held ? store.usesOf(held.id) : [];
  const now = new Date();
  const holding = uses.filter((r) => effectiveStatus(r, now) !== 'draft');
  const drafts = uses.filter((r) => effectiveStatus(r, now) === 'draft');
  const name = held?.name || held?.steps[0]?.title[locale] || c.untitled;
  const close = () => {
    setWrong(null);
    onClose();
  };
  return (
    <Ask
      open={tour !== null}
      onClose={close}
      title={holding.length ? c.delLiveTitle : c.delTitle(name)}
    >
      {holding.length ? (
        <>
          <p>{c.delLive}</p>
          <ReleaseList releases={holding} />
        </>
      ) : (
        <>
          <p>{c.delBody}</p>
          {drafts.length ? (
            <>
              <p>{c.delDraft(drafts.length)}</p>
              <ReleaseList releases={drafts} />
            </>
          ) : null}
        </>
      )}
      {wrong ? (
        <p role="alert" data-tone="bad">
          {wrong}
        </p>
      ) : null}
      <footer>
        <Btn onClick={close}>{holding.length ? c.close : c.keep}</Btn>
        {holding.length ? (
          <a className="tg-btn tg-main" href={releasesHref}>
            <span>{c.openReleases}</span>
          </a>
        ) : (
          <Btn
            look="danger"
            disabled={busy}
            onClick={async () => {
              if (!held) return;
              setBusy(true);
              const result = await store.remove(held.id);
              setBusy(false);
              if (!result.ok)
                return setWrong(
                  result.code === 'tour_in_use' ? c.delInUse : c.delFailed,
                );
              close();
              onGone();
              say(c.deleted);
            }}
          >
            {c.delGo}
          </Btn>
        )}
      </footer>
    </Ask>
  );
}

/** A dialog keeps its words while it closes. */
function useHeld(tour: Tour | null) {
  const [held, setHeld] = useState(tour);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- remembers the last one while the dialog leaves
  useEffect(() => void (tour && setHeld(tour)), [tour]);
  return tour ?? held;
}
