'use client';

/** One tour: its page, its card, its script, and trying it. */
import {
  ArrowLeft,
  Ellipsis,
  Link2,
  Monitor,
  Play,
  Redo2,
  RotateCcw,
  Smartphone,
  Trash2,
  Undo2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  move as reorder,
  newTourStep,
  type Tour,
  type TourStep,
} from '../../../lib/platform-owner/releases';
import { pageFor } from '../../../lib/platform-owner/tour-pages';
import { samePath } from '../../../lib/tours/engine';
import {
  isNamed,
  likelyMatch,
  stepHealth,
  todo,
  type Census,
  type Device,
  type Known,
} from '../../../lib/tours/health';
import {
  canPress,
  PORTAL_NAMES,
  pressLeadsTo,
} from '../../../lib/tours/places';
import { Card, Notice, type CardApi, type Press } from './Card';
import { homeDevice, partName, writtenOn, type Look } from './known';
import { Places } from './Places';
import { usePlay } from './play';
import type { Go, Spot } from './place';
import { Rail, type StepActs } from './Rail';
import { Stage, type Aim, type Seen, type StageApi } from './Stage';
import {
  ClashAsk,
  DiscardAsk,
  Float,
  Left,
  MoveTo,
  Name,
  Pointing,
  Saved,
  Strip,
  Update,
} from './parts';
import { isBlank, stored, useStore, type Clash } from './store';
import { useRoom, useTall, useWholeWindow } from './room';
import { useThemeName } from './theme';
import {
  Btn,
  Icon,
  Item,
  LayerScope,
  layerOpen,
  Menu,
  Sheet,
  Tray,
  typingIn,
  useNarrow,
  usePhone,
  useSay,
  useTouch,
  useWords,
} from './ui';

type Waking =
  { for: 'new'; after: string | null } | { for: 'move'; step: string } | null;

/** The server refuses a longer tour, and nobody finishes one. */
const MOST = 40;

export function Editor({
  tour,
  spot,
  go,
  known,
  redesign,
  brand,
  onLeave,
  onUses,
  onDelete,
  startPath,
  writes = false,
}: {
  tour: Tour;
  spot: Spot;
  go: Go;
  known: Known;
  redesign: React.ComponentProps<typeof Stage>['redesign'];
  brand: string | null;
  onLeave: () => void;
  onUses: (tour: Tour) => void;
  onDelete: (tour: Tour) => void;
  /** Page a new tour starts on. */
  startPath: string | null;
  /** It starts with its first step already pointed at, so the words come next. */
  writes?: boolean;
}) {
  const { c, locale } = useWords();
  const theme = useThemeName();
  const store = useStore();
  const say = useSay();
  const phone = usePhone();
  const narrow = useNarrow();
  const touch = useTouch();
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const [rootNode, setRootNode] = useState<HTMLElement | null>(null);
  const stage = useRef<StageApi>(null);
  const card = useRef<CardApi>(null);
  /** The step that was given focus without being asked for it. */
  const handed = useRef<HTMLElement | null>(null);
  /** Play was pressed and is on its way: a key pressed meanwhile is not for the editor any more. */
  const starting = useRef(false);
  /** Going back from a play is on its way. */
  const leaving = useRef(false);
  const first = useRef(true);
  /** How the last play began, or 'edit' when it was left to change a step. */
  const played = useRef<string | null>(null);

  const [lang, setLang] = useState<'en' | 'ar'>(locale);
  const [tone, setTone] = useState<'light' | 'dark' | null>(null);
  const [asked, setAsked] = useState<Device | null>(null);
  const look: Look = useMemo(
    () => ({ locale: lang, theme: tone ?? theme }),
    [lang, tone, theme],
  );

  const steps = tour.steps;
  const wanted = steps.find((s) => s.id === spot.step) ?? null;
  const [waking, setWaking] = useState<Waking>(() =>
    steps.length === 0 ? { for: 'new', after: null } : null,
  );
  const step = waking ? null : (wanted ?? steps[0] ?? null);
  const index = step ? steps.indexOf(step) : -1;
  const [path, setPath] = useState(
    () => wanted?.path ?? steps[0]?.path ?? startPath ?? '/',
  );
  const [seen, setSeen] = useState<Seen | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  const [script, setScript] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  /** The choice between two versions, put off for now. */
  const [putOff, setPutOff] = useState<Clash | null>(null);
  const [byKeys, setByKeys] = useState(false);
  /* The dock changes its height when writing ends. Never under a finger: the press would land on something else. */
  const pressing = useRef(false);
  const restDock = useCallback(() => {
    window.setTimeout(() => {
      if (!typingIn(document.activeElement)) setWriting(false);
    }, 60);
  }, []);
  useEffect(() => {
    const up = () => {
      if (!pressing.current) return;
      pressing.current = false;
      restDock();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [restDock]);
  const playing = spot.play !== null && steps.some((s) => !isBlank(s));
  /* Played straight from the list, going back goes there. */
  const [run, setRun] = useState({ playing: false, fromList: false });
  if (run.playing !== playing)
    setRun({
      playing,
      fromList:
        playing &&
        typeof window !== 'undefined' &&
        window.history.state?.tgPlay === 'list',
    });
  const mode = playing ? 'play' : step ? 'close' : 'awake';
  /*
   * In a hand, the page is the one people see in theirs. Only a step whose place a phone does not show is written on
   * the wide page; playing never cheats.
   */
  const inHand =
    playing ||
    !step?.anchor ||
    (known(tour.portal, step.path, 'phone')?.[step.anchor] ?? 0) > 0;
  const device: Device = phone
    ? inHand
      ? 'phone'
      : 'desktop'
    : (asked ?? homeDevice(tour.portal));
  const full = playing || narrow;

  useWholeWindow(root, full);
  const room = useRoom(narrow);
  const tall = useTall(root, full);

  /* Steps -------------------------------------------------------------------------------------- */

  const change = useCallback(
    (next: Tour, at: string | null, merge?: string) =>
      store.change(next, at, merge),
    [store],
  );
  const patch = (id: string, part: Partial<TourStep>, merge?: string) => {
    const at = steps.findIndex((s) => s.id === id);
    const was = steps[at];
    if (!was) return;
    let name = tour.name;
    // Until the owner names it, a tour is called by its first title.
    if (at === 0 && part.title) {
      const auto =
        !name.trim() ||
        name === was.title[locale] ||
        name === was.title.en ||
        name === was.title.ar;
      if (auto)
        name = (part.title[locale] || part.title.en || part.title.ar).slice(
          0,
          120,
        );
    }
    change(
      {
        ...tour,
        name,
        steps: steps.map((s) => (s.id === id ? { ...s, ...part } : s)),
      },
      id,
      merge,
    );
  };

  const select = (id: string, focus = false) => {
    store.tidy(tour.id, id);
    const next = steps.find((s) => s.id === id);
    if (!next) return;
    setWaking(null);
    setAim(null);
    setPath(next.path);
    go({ step: id }, true);
    if (focus && !touch) requestAnimationFrame(() => card.current?.focus());
  };

  const wake = (
    after: string | null = step?.id ?? steps.at(-1)?.id ?? null,
  ) => {
    if (steps.filter((s) => !isBlank(s)).length >= MOST) return say(c.full);
    const from = steps.find((s) => s.id === after);
    store.tidy(tour.id);
    setAim(null);
    setWaking({
      for: 'new',
      after:
        from && !isBlank(from)
          ? after
          : (steps.filter((s) => !isBlank(s)).at(-1)?.id ?? null),
    });
    // After "press this" people are on the page it opens, so that is where the next step begins.
    const leads = from?.waitForClick ? pressLeadsTo(from.anchor) : null;
    if (leads && pageFor(tour.portal, leads)) setPath(leads);
  };
  const add = (made: TourStep) => {
    const base = steps.filter((s) => !isBlank(s));
    const at =
      waking?.for === 'new' && waking.after
        ? base.findIndex((s) => s.id === waking.after) + 1
        : base.length;
    const next = [...base.slice(0, at), made, ...base.slice(at)];
    change({ ...tour, steps: next }, steps.at(-1)?.id ?? null);
    setWaking(null);
    setAim(null);
    go({ step: made.id }, true);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => card.current?.focus()),
    );
  };
  const pick = (at: Aim) => {
    if (waking?.for === 'move') {
      const id = waking.step;
      const was = steps.find((s) => s.id === id);
      patch(id, {
        path,
        anchor: at.anchor,
        spotlight: true,
        waitForClick: Boolean(was?.waitForClick && canPress(at.anchor)),
      });
      setWaking(null);
      setAim(null);
      go({ step: id }, true);
      return;
    }
    add(newTourStep(path, at.anchor));
  };
  const back = () => {
    if (waking && steps.some((s) => !isBlank(s))) {
      const to =
        waking.for === 'move' ? waking.step : (waking.after ?? steps[0]!.id);
      // The search box is on its way out and must not swallow the next key.
      if (root.current?.contains(document.activeElement))
        (document.activeElement as HTMLElement).blur();
      select(to);
      return;
    }
    leave();
  };
  const leave = () => {
    store.tidy(tour.id);
    onLeave();
  };

  const acts: StepActs = {
    select,
    add: () => wake(),
    move: (from, to) => {
      const id = steps[from]?.id ?? null;
      change({ ...tour, steps: reorder(steps, from, to) }, id);
      say(c.moved(to + 1, steps.length));
    },
    askMove: setMoving,
    duplicate: (id) => {
      const at = steps.findIndex((s) => s.id === id);
      const was = steps[at];
      if (!was) return;
      if (steps.length >= MOST) return say(c.full);
      const copy = {
        ...structuredClone(was),
        id: newTourStep(was.path, null).id,
      };
      change(
        {
          ...tour,
          steps: [...steps.slice(0, at + 1), copy, ...steps.slice(at + 1)],
        },
        id,
      );
      select2(copy);
    },
    remove: (id) => {
      const at = steps.findIndex((s) => s.id === id);
      if (at < 0) return;
      const rest = steps.filter((s) => s.id !== id);
      const blank = isBlank(steps[at]!);
      change({ ...tour, steps: rest }, id);
      const next = rest[Math.min(at, rest.length - 1)];
      if (next) select2(next);
      else {
        setWaking({ for: 'new', after: null });
        go({ step: null }, true);
      }
      if (!blank) say(c.stepGone, { label: c.undo, run: () => undo() });
    },
  };
  /** Selecting a step this render does not know yet. */
  const select2 = (s: TourStep) => {
    setWaking(null);
    setAim(null);
    setPath(s.path);
    go({ step: s.id }, true);
  };

  const time = (way: 'undo' | 'redo') => {
    const at = store[way](tour.id, step?.id ?? null);
    if (at === undefined) return;
    setWaking(null);
    if (at) go({ step: at }, true);
  };
  const undo = () => time('undo');
  // Undo may bring back a step on another page, or take away the one that was open.
  useEffect(() => {
    if (waking || playing) return;
    if (steps.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the last step went away: point again
      setWaking({ for: 'new', after: null });
      return;
    }
    if (step && !samePath(step.path, path)) setPath(step.path);
  }, [step, path, steps.length, waking, playing]);

  const trail = store.trailOf(tour.id);

  /* Focus arrives on the open step, and comes back to the button that started a play. */
  useEffect(() => {
    starting.current = false;
    leaving.current = false;
    if (playing) {
      played.current = spot.play;
      return;
    }
    const from = played.current;
    played.current = null;
    const id = requestAnimationFrame(() => {
      const now = document.activeElement;
      // Writing in the card already, or somewhere else in the studio on purpose.
      if (now && now !== document.body && root.current?.contains(now)) return;
      if (from === 'edit' || (from === null && first.current && writes)) {
        first.current = false;
        return card.current?.focus();
      }
      first.current = false;
      const at =
        from === null
          ? '[aria-current="step"]'
          : from === 'all' || from === 'release'
            ? '[data-play]'
            : '[data-play-here]';
      root.current
        ?.querySelector<HTMLElement>(at)
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when playing starts or stops
  }, [playing]);

  /* Undoing or deleting can take away what had focus. The open step takes it, so the keys go on working. */
  useEffect(() => {
    if (playing || touch) return;
    const id = requestAnimationFrame(() => {
      const now = document.activeElement;
      if ((now !== document.body && now !== handed.current) || layerOpen())
        return;
      const row = root.current?.querySelector<HTMLElement>(
        '[aria-current="step"]',
      );
      row?.focus({ preventScroll: true });
      handed.current = row ?? null;
    });
    return () => cancelAnimationFrame(id);
  }, [step?.id, steps.length, playing, touch]);

  /* Keys ---------------------------------------------------------------------------------------- */

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keys.current = (e) => {
      if (playing || starting.current || e.defaultPrevented || layerOpen())
        return;
      const typing = typingIn(e.target);
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyZ') {
        e.preventDefault();
        time(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if (e.ctrlKey && e.code === 'KeyY') {
        e.preventDefault();
        time('redo');
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        // Out of the card first, then out of the tour.
        if (step && (e.target as Element | null)?.closest?.('.tg-card')) {
          (e.target as HTMLElement).blur();
          root.current
            ?.querySelector<HTMLElement>('[aria-current="step"]')
            ?.focus({ preventScroll: true });
        } else back();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && index >= 0) {
        const to = steps[index + (e.key === 'ArrowDown' ? 1 : -1)];
        if (!to) return;
        e.preventDefault();
        select(to.id);
        requestAnimationFrame(() =>
          root.current
            ?.querySelector<HTMLElement>(`[data-step="${to.id}"]`)
            ?.focus({ preventScroll: true }),
        );
      } else if (e.key === '+' || e.key === 'Insert') {
        e.preventDefault();
        setByKeys(true);
        wake();
      }
    };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  /* What is true about this step ------------------------------------------------------------------ */

  const health = useMemo(
    () => steps.map((s) => stepHealth(s, tour.portal, known, seen)),
    [steps, tour.portal, known, seen],
  );
  const problem = index >= 0 ? (health[index]?.problem ?? null) : null;
  const census: Census =
    seen && step && samePath(seen.path, step.path) ? seen.census : {};
  const maybe =
    step?.anchor && (problem === 'gone_skipped' || problem === 'gone_middle')
      ? likelyMatch(
          step.anchor,
          census,
          steps.flatMap((s) =>
            s.anchor && s.path === step.path ? [s.anchor] : [],
          ),
        )
      : null;
  const lostHere = problem === 'gone_skipped' || problem === 'gone_middle';
  const onPage = (anchor: string | null | undefined) =>
    seen && samePath(seen.path, path)
      ? (seen.order.find((o) => o.anchor === anchor) ?? null)
      : null;
  const risk = onPage(step?.anchor)?.risk;
  const press: Press | null =
    !step?.anchor || lostHere
      ? null
      : canPress(step.anchor)
        ? { allowed: true }
        : { allowed: false, why: risk ? c.noPressWhy(risk) : c.noPressPlain };

  const repaired = (part: Partial<TourStep>) => {
    if (!step) return;
    patch(step.id, part);
    say(c.fixed);
  };
  const notice =
    step && problem && problem !== 'twice' ? (
      <Notice
        text={
          problem === 'gone_skipped'
            ? c.goneSkipped
            : problem === 'gone_middle'
              ? c.goneMiddle
              : problem === 'page_gone'
                ? step.optional
                  ? c.pageGone
                  : c.pageGoneMiddle
                : c.unsafe
        }
        maybe={
          maybe
            ? {
                // A name LIFTER does not know yet is not a word for anybody to read: the page shows which one is meant.
                label:
                  isNamed(maybe) || writtenOn(tour.portal, path, maybe)
                    ? c.maybe(partName(tour.portal, path, maybe, locale))
                    : c.maybeHere,
                use: c.useIt,
                onUse: () =>
                  repaired({
                    anchor: maybe,
                    spotlight: true,
                    waitForClick: step.waitForClick && canPress(maybe),
                  }),
              }
            : null
        }
        acts={
          problem === 'unsafe_press'
            ? [
                {
                  label: c.useNext,
                  onDo: () => repaired({ waitForClick: false }),
                },
              ]
            : [
                {
                  label: c.pointAgain,
                  onDo: () => {
                    if (!pageFor(tour.portal, path))
                      setPath(pageFor(tour.portal, '/')?.path ?? '/home');
                    setWaking({ for: 'move', step: step.id });
                  },
                },
                ...(problem === 'page_gone'
                  ? []
                  : [
                      {
                        label: c.keepMiddle,
                        onDo: () =>
                          repaired({
                            anchor: null,
                            spotlight: false,
                            waitForClick: false,
                          }),
                      },
                    ]),
              ]
        }
      />
    ) : problem === 'twice' ? (
      <Notice
        text={c.twice}
        acts={[
          {
            label: c.pointAgain,
            onDo: () => step && setWaking({ for: 'move', step: step.id }),
          },
        ]}
      />
    ) : null;

  const marks = steps.flatMap((s, i) =>
    s.anchor && samePath(s.path, path) && !isBlank(s)
      ? [{ anchor: s.anchor, n: i + 1 }]
      : [],
  );

  const wider = onPage(aim?.anchor)?.wider ?? null;
  const to = pressLeadsTo(aim?.anchor ?? null);
  const leads = to ? pageFor(tour.portal, to) : null;

  /* Views ----------------------------------------------------------------------------------------- */

  const next = () => {
    const to = steps[index + 1];
    if (to) select(to.id, true);
    else if (step && !isBlank(step)) wake();
    else card.current?.focus();
  };
  const cardFor = (docked: boolean) =>
    step ? (
      <Card
        ref={card}
        key={docked ? 'docked' : 'free'}
        step={step}
        lang={lang}
        onLang={setLang}
        onChange={(part, merge) => patch(step.id, part, merge)}
        onNext={next}
        onTry={isBlank(step) ? null : () => startPlay(step.id)}
        press={press}
        notice={notice}
        onMove={() => setWaking({ for: 'move', step: step.id })}
        onDuplicate={() => acts.duplicate(step.id)}
        onDelete={() => acts.remove(step.id)}
        docked={docked}
      />
    ) : null;

  const play = usePlay({
    active: playing,
    tour: useMemo(() => stored(tour), [tour]),
    from: spot.play,
    stage,
    look,
    device,
    onLook: (l) => {
      setLang(l.locale);
      setTone(l.theme === theme ? null : l.theme);
    },
    onDevice: setAsked,
    onEdit: (id) => {
      const at = steps.find((s) => s.id === id) ?? steps[0];
      if (!at) return;
      played.current = 'edit';
      setWaking(null);
      setPath(at.path);
      go({ play: null, step: at.id }, true);
    },
    backLabel: run.fromList ? c.backToTours : c.backEdit,
    onBack: () => {
      // Pressed twice, it still goes back once.
      if (leaving.current) return;
      leaving.current = true;
      const at = wanted ?? steps[0];
      if (at) setPath(at.path);
      if (window.history.state?.tgPlay) window.history.back();
      else go({ play: null }, true);
    },
  });

  /** An update reaches everyone at once, so it can be taken back at once. */
  const updated = (ok: boolean, before: Tour | null) =>
    ok
      ? say(
          c.updated,
          before
            ? {
                label: c.undo,
                run: () =>
                  void store
                    .putBack(before)
                    .then((r) => say(r.ok ? c.putBack : c.saveFailedLong)),
              }
            : undefined,
        )
      : say(c.saveFailedLong);

  const discard = () =>
    void store
      .discard(tour.id)
      .then((r) => say(r.ok ? c.discarded : c.saveFailedLong));

  const { use, release } = store.heldBy(tour.id);
  const waits = store.waits(tour.id);
  const save = store.state(tour.id);
  const clash = store.clash(tour.id);
  const left = todo(stored(tour));
  const startPlay = (from: 'all' | string) => {
    store.tidy(tour.id, step?.id);
    starting.current = true;
    go({ play: from });
    window.history.replaceState(
      { ...window.history.state, tgPlay: 'edit' },
      '',
    );
  };
  const canPlay = steps.some((s) => !isBlank(s));

  const places = waking ? (
    <Places
      portal={tour.portal}
      path={path}
      device={device}
      look={look}
      seen={seen}
      known={known}
      aim={aim}
      title={
        waking.for === 'move'
          ? c.pointNew(steps.findIndex((s) => s.id === waking.step) + 1)
          : steps.length
            ? c.pointNext
            : c.point
      }
      onAim={setAim}
      onPick={pick}
      onMiddle={
        waking.for === 'new' ? () => add(newTourStep(path, null)) : null
      }
      onPage={(to) => {
        setAim(null);
        setPath(to);
      }}
      onAsk={startPath && !steps.some((s) => !isBlank(s)) ? leave : null}
      onCancel={steps.some((s) => !isBlank(s)) ? back : null}
      onShow={(a) => stage.current?.show(a)}
      autoFocus={byKeys}
    />
  ) : null;

  return (
    <section
      ref={(node) => {
        root.current = node;
        setRootNode(node);
      }}
      className="tg tg-editor"
      data-full={full || undefined}
      data-playing={playing || undefined}
      data-maybe={(!playing && lostHere && maybe !== null) || undefined}
      data-phone={phone || undefined}
      data-tablet={(narrow && !phone && !playing) || undefined}
      data-writing={(phone && writing) || undefined}
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      aria-label={tour.name || c.newTour}
      style={
        full
          ? room && !playing
            ? { height: room.height, top: room.top }
            : undefined
          : tall
            ? { height: tall }
            : undefined
      }
    >
      <LayerScope value={full ? rootNode : null}>
        {playing ? null : (
          <header className="tg-ed-head">
            <Icon
              label={c.backToTours}
              side="bottom"
              className="tg-back"
              onClick={leave}
            >
              <ArrowLeft
                size={20}
                strokeWidth={2}
                className="tg-flip"
                aria-hidden
              />
            </Icon>
            <div className="tg-ed-name">
              <Name
                tour={tour}
                onRename={(name) =>
                  change({ ...tour, name }, step?.id ?? null, 'name')
                }
              />
              {phone ? null : (
                <p>
                  {waits ? null : (
                    <span>
                      {PORTAL_NAMES[tour.portal][locale]}
                      {use ? null : (
                        <>
                          <i aria-hidden />
                          {c.notUsed}
                        </>
                      )}
                    </span>
                  )}
                  {waits ? (
                    <>
                      <span className="tg-wait">{c.waitingNote}</span>
                      {left.length ? (
                        <Left
                          items={left}
                          onGo={(i) => steps[i] && select(steps[i]!.id, true)}
                          setLang={setLang}
                        />
                      ) : null}
                      <button
                        type="button"
                        className="tg-discard"
                        onClick={() => setDiscarding(true)}
                      >
                        {c.discard}
                      </button>
                    </>
                  ) : use === 'live' ? (
                    <button type="button" onClick={() => onUses(tour)}>
                      {c.liveNote(release?.version ?? '')}
                    </button>
                  ) : use === 'scheduled' ? (
                    <button type="button" onClick={() => onUses(tour)}>
                      {c.scheduledNote(release?.version ?? '')}
                    </button>
                  ) : use === 'draft' ? (
                    <button type="button" onClick={() => onUses(tour)}>
                      {c.inDraft}
                    </button>
                  ) : null}
                  {!waits && left.length && steps.some((s) => !isBlank(s)) ? (
                    <Left
                      items={left}
                      onGo={(i) => steps[i] && select(steps[i]!.id, true)}
                      setLang={setLang}
                    />
                  ) : null}
                  <Saved
                    state={save}
                    onRetry={() => void store.retry(tour.id)}
                    onChoose={() => setPutOff(null)}
                  />
                </p>
              )}
            </div>
            <div className="tg-ed-tools">
              {waits && !phone ? (
                <Update tour={tour} left={left.length} onDone={updated} />
              ) : null}
              {phone ? null : (
                <Tray
                  small
                  label={c.device}
                  value={device}
                  onChange={setAsked}
                  options={[
                    {
                      value: 'desktop' as const,
                      name: c.desktop,
                      label: <Monitor size={17} aria-hidden />,
                    },
                    {
                      value: 'phone' as const,
                      name: c.phone,
                      label: <Smartphone size={17} aria-hidden />,
                    },
                  ]}
                />
              )}
              {phone && !trail.undo ? null : (
                <Icon
                  label={c.undo}
                  keys="Ctrl Z"
                  side="bottom"
                  disabled={!trail.undo}
                  onClick={undo}
                >
                  <Undo2 size={18} className="tg-flip" aria-hidden />
                </Icon>
              )}
              {phone ? null : (
                <Icon
                  label={c.redo}
                  keys="Ctrl Y"
                  side="bottom"
                  disabled={!trail.redo}
                  onClick={() => time('redo')}
                >
                  <Redo2 size={18} className="tg-flip" aria-hidden />
                </Icon>
              )}
              {steps.some((s) => !isBlank(s)) && !(phone && writing) ? (
                <Menu
                  label={c.tourMore}
                  trigger={
                    <button
                      type="button"
                      className="tg-icon"
                      aria-label={c.tourMore}
                    >
                      <Ellipsis size={19} aria-hidden />
                    </button>
                  }
                >
                  {phone && trail.redo ? (
                    <Item
                      icon={<Redo2 size={17} className="tg-flip" aria-hidden />}
                      onSelect={() => time('redo')}
                    >
                      {c.redo}
                    </Item>
                  ) : null}
                  <Item
                    icon={<Link2 size={17} aria-hidden />}
                    onSelect={() => onUses(tour)}
                  >
                    {c.uses}
                  </Item>
                  {phone && waits ? (
                    <Item
                      icon={<RotateCcw size={17} aria-hidden />}
                      onSelect={() => setDiscarding(true)}
                    >
                      {c.discard}
                    </Item>
                  ) : null}
                  <Item
                    bad
                    icon={<Trash2 size={17} aria-hidden />}
                    onSelect={() => onDelete(tour)}
                  >
                    {c.delGo}
                  </Item>
                </Menu>
              ) : null}
              <Btn
                look={waits ? 'soft' : 'main'}
                icon={
                  <Play
                    size={15}
                    fill="currentColor"
                    strokeWidth={0}
                    aria-hidden
                  />
                }
                disabled={!canPlay}
                data-play=""
                onClick={() => startPlay('all')}
              >
                {c.play}
              </Btn>
            </div>
          </header>
        )}
        {phone && !playing && (save === 'failed' || clash || waits) ? (
          <div className="tg-banner" role="status">
            {clash ? (
              <>
                <p data-tone="bad">{c.clashShort}</p>
                <Btn onClick={() => setPutOff(null)}>{c.clashLook}</Btn>
              </>
            ) : save === 'failed' ? (
              <>
                <p data-tone="bad">{c.saveFailedLong}</p>
                <Btn onClick={() => void store.retry(tour.id)}>{c.retry}</Btn>
              </>
            ) : (
              <>
                <p>{c.waitingNote}</p>
                {left.length ? (
                  <Left
                    items={left}
                    onGo={(i) => steps[i] && select(steps[i]!.id, true)}
                    setLang={setLang}
                  />
                ) : (
                  <Update tour={tour} left={0} onDone={updated} />
                )}
              </>
            )}
          </div>
        ) : null}
        {play.bar}

        <div className="tg-ed-body">
          <Stage
            ref={stage}
            portal={tour.portal}
            path={path}
            device={device}
            look={look}
            brand={brand}
            mode={mode}
            anchor={lostHere ? maybe : (step?.anchor ?? null)}
            light={step?.spotlight ?? true}
            marks={marks}
            aim={aim}
            onAim={setAim}
            onPick={pick}
            onOpenPage={(to) => {
              setAim(null);
              setPath(to);
            }}
            onSeen={setSeen}
            onWake={() => {
              setByKeys(false);
              wake();
            }}
            onRefuse={() => say(c.noName)}
            redesign={redesign}
            docked={phone}
            over={play.over}
          >
            {(geometry) => (
              <>
                {play.end}
                {mode === 'close' && step && !phone ? (
                  <Float
                    geometry={geometry}
                    step={step}
                    lang={lang}
                    reduced={Boolean(reduced)}
                  >
                    {cardFor(false)}
                  </Float>
                ) : null}
              </>
            )}
          </Stage>
          {playing || phone ? null : (
            <div className="tg-side">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={waking ? 'places' : 'rail'}
                  className="tg-side-in"
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: 1,
                    transition: { duration: 0.2, delay: 0.05 },
                  }}
                  exit={{ opacity: 0, transition: { duration: 0.08 } }}
                >
                  {places ?? (
                    <Rail
                      tour={tour}
                      look={look}
                      health={health}
                      selected={step?.id ?? null}
                      acts={acts}
                      adding={false}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </div>

        {phone && !playing ? (
          <div
            className="tg-dock"
            onFocus={(e) => typingIn(e.target) && setWriting(true)}
            onBlur={() => !pressing.current && restDock()}
            onPointerDownCapture={() => {
              pressing.current = true;
            }}
          >
            {waking ? (
              <Pointing
                aim={aim}
                title={
                  waking.for === 'move'
                    ? c.pointNew(
                        steps.findIndex((s) => s.id === waking.step) + 1,
                      )
                    : steps.length
                      ? c.pointNext
                      : c.point
                }
                onPick={() => aim && pick(aim)}
                onWider={() =>
                  wider &&
                  setAim({
                    anchor: wider,
                    name: partName(tour.portal, path, wider, locale),
                    danger: null,
                  })
                }
                canWiden={wider !== null}
                onOpen={
                  leads && !samePath(leads.path, path)
                    ? {
                        label: c.openPage(leads.name[locale]),
                        run: () => {
                          setAim(null);
                          setPath(leads.path);
                        },
                      }
                    : null
                }
                onClear={() => setAim(null)}
                onCancel={steps.some((s) => !isBlank(s)) ? back : null}
                places={places}
              />
            ) : (
              <>
                {cardFor(true)}
                {writing ? null : (
                  <Strip
                    tour={tour}
                    look={look}
                    health={health}
                    selected={step?.id ?? null}
                    onSelect={(id) => select(id)}
                    onAdd={() => wake()}
                    onAll={() => setScript(true)}
                  />
                )}
              </>
            )}
          </div>
        ) : null}

        <Sheet open={script} onClose={() => setScript(false)} title={c.script}>
          <Rail
            tour={tour}
            look={look}
            health={health}
            selected={step?.id ?? null}
            acts={{
              ...acts,
              select: (id) => {
                setScript(false);
                select(id);
              },
              add: () => {
                setScript(false);
                wake();
              },
            }}
            adding={false}
          />
        </Sheet>
        <DiscardAsk
          open={discarding}
          onClose={() => setDiscarding(false)}
          onDiscard={discard}
        />
        <ClashAsk
          clash={!playing && clash !== putOff ? clash : null}
          onClose={() => setPutOff(clash)}
          onTake={(take) => {
            const gone = clash?.kind === 'gone';
            void store.settle(tour.id, take);
            if (take === 'theirs' && !gone) say(c.clashTaken);
          }}
        />
        <MoveTo
          id={moving}
          steps={steps}
          onClose={() => setMoving(null)}
          onMove={acts.move}
        />
      </LayerScope>
    </section>
  );
}
