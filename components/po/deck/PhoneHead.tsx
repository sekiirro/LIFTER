'use client';

/**
 * The phone's header where a workspace is the highest level: its card, small, with everything else beside it neutral.
 * Mark, name and colour are one piece and only ever move together. Pulled sideways, the next card follows the finger; a
 * tap lays all of them out. However a change is asked for, the name, the colour and the page change in one commit.
 */
import { ArrowLeftRight, Building2 } from 'lucide-react';
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { initialsOf } from '../../shell/wo/types';
import { toldApart, type DeckWorkspace } from './core';
import { GLIDE_MS, glideTo, play, speedOf, type Glide } from './glide';
import { skin } from './skin';
import { hasUnsaved } from './unsaved';
import type { Deck } from './useDeck';
import { track } from './wallet';

const LONG = 16;
const TWO_LINES = 32;
/** Far enough that the next card is what you see, or a flick: then it is meant. */
const FAR = 0.4;
const FLICK = 0.45;
const GAP = 8;
/** A card's width and the room between two. */
const beside = (v: number) => `calc(${v * 100}% + ${v * GAP}px)`;
/** The name goes ahead of its mark: of a card that is half in, what tells it apart is seen first. */
function aheadBy(name: HTMLElement | null, v: number) {
  const plate = name?.closest<HTMLElement>('.dk-plate');
  if (!name || !plate || !v) return 0;
  const start = name.offsetLeft;
  const end = plate.clientWidth - start - name.offsetWidth;
  const much = Math.max(0, Math.min(1, (Math.abs(v) - 0.08) / 0.3));
  return much * (v < 0 ? end - 12 : 12 - start);
}
/** Both cards on their way, whatever the page is busy with. */
function send(room: HTMLElement | null, g: Glide, beyondBy: number) {
  const runs: (Animation | null)[] = [];
  for (const plate of room?.querySelectorAll<HTMLElement>('.dk-plate') ?? []) {
    const by = plate.ariaHidden === 'true' ? beyondBy : 0;
    const wide = plate.offsetWidth + GAP;
    const name = plate.querySelector<HTMLElement>('[data-name]');
    const inner = plate.firstElementChild as HTMLElement;
    runs.push(play(plate, g, (v) => (v + by) * wide));
    /* Read once per end of the way, not once per step. */
    const ends = [aheadBy(name, -1), aheadBy(name, 1)];
    runs.push(
      play(inner, g, (v) => {
        const x = v + by;
        const much = Math.max(0, Math.min(1, (Math.abs(x) - 0.08) / 0.3));
        return much * ends[x < 0 ? 0 : 1]!;
      }),
    );
  }
  return () => runs.forEach((run) => run?.cancel());
}

function stepBack(v: number, pulling: boolean) {
  const page = document.getElementById('po-content');
  if (page)
    page.style.opacity = v
      ? String(
          pulling
            ? 1 - 0.45 * Math.min(1, Math.abs(v) / FAR)
            : Math.abs(v) > 0.5
              ? 0
              : 1,
        )
      : '';
}

function Mark({ w }: { w: DeckWorkspace }) {
  return (
    <span className="dk-head-mark" aria-hidden>
      {w.look?.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the workspace's own published mark
        <img src={w.look.logo} alt="" />
      ) : (
        <bdi>{initialsOf(w.label)}</bdi>
      )}
    </span>
  );
}

/** One workspace's card, in the header's size. */
function Plate({
  shell,
  w,
  by,
  still,
}: {
  shell: Deck;
  w: DeckWorkspace;
  /** How far it lies from its place, in widths. */
  by: MotionValue<number>;
  /** Not the one in use: seen, never read out. */
  still?: boolean;
}) {
  const own = skin(w);
  const x = useTransform(by, beside);
  const long =
    w.label.length > TWO_LINES
      ? 'two'
      : w.label.length > LONG
        ? 'one'
        : undefined;
  /* Two own ones often begin alike: what tells them apart is the line that is read first. */
  const parts = toldApart(
    w.label,
    shell.workspaces.filter((o) => o.id !== w.id).map((o) => o.label),
  );
  const words = useRef<HTMLElement>(null);
  const ahead = useTransform(by, (v) => aheadBy(words.current, v));
  return (
    <motion.span
      className="dk-plate"
      aria-hidden={still}
      data-face={w.id}
      data-long={long}
      data-marked={w.look?.logo ? '' : undefined}
      {...own}
      style={{ ...own.style, x }}
    >
      <motion.span className="dk-plate-in" style={{ x: ahead }}>
        <Mark w={w} />
        <span className="dk-plate-name">
          <span>
            {parts ? (
              <span className="dk-plate-two">
                <bdi>{parts[0]}</bdi>{' '}
                <bdi ref={words} data-name="">
                  {parts[1]}
                </bdi>
              </span>
            ) : (
              <bdi ref={words} data-name="">
                {w.label}
              </bdi>
            )}
          </span>
        </span>
        {shell.several ? <ArrowLeftRight size={16} aria-hidden /> : null}
      </motion.span>
    </motion.span>
  );
}

export function PhoneHead({
  shell,
  gone,
  children,
}: {
  shell: Deck;
  gone: boolean;
  /** Search, the bell and the account: they stay where they are. */
  children: ReactNode;
}) {
  const { c, ws, plan, several, deck, byId } = shell;
  const rtl = shell.dir === 'rtl';
  const sep = shell.locale === 'ar' ? '، ' : ', ';
  const reduced = useReducedMotion();
  /** How far the card in use lies from its place, in widths. The other one lies a full width beside it. */
  const at = useMotionValue(0);
  /** 1 while the page underneath is still the one being pulled away from. */
  const held = useMotionValue(0);
  const [other, setOther] = useState<{ id: string; side: 1 | -1 } | null>(null);
  const beyondBy = other?.side ?? 1;
  const there = useTransform(at, (v) => v + beyondBy);
  /* Pulled, the page steps back but stays readable. Let go, the new one shows as soon as its name does. */
  useMotionValueEvent(at, 'change', (v) => stepBack(v, held.get() === 1));
  useEffect(() => () => stepBack(0, false), []);
  const pulled = useRef(false);
  const room = useRef<HTMLSpanElement>(null);
  /** The way the cards are on now. The script and the played keyframes follow the same one. */
  const way = useRef<{ g: Glide; stop: () => void } | null>(null);
  const now = () => way.current?.g.at(performance.now()) ?? at.get();
  const halt = useCallback(() => {
    const on = way.current;
    way.current = null;
    if (on) at.set(on.g.at(performance.now()));
    on?.stop();
  }, [at]);
  const glide = useCallback(
    (from: number, to: number, speed: number, by: number) => {
      halt();
      at.jump(from);
      const g = glideTo(from, to, speed, performance.now());
      const unplay = send(room.current, g, by);
      const script = animate(0, 1, {
        duration: GLIDE_MS / 1000,
        ease: 'linear',
        onUpdate: () => at.set(g.at(performance.now())),
        onComplete: () => {
          at.set(to);
          way.current = null;
          unplay();
        },
      });
      way.current = {
        g,
        stop: () => {
          script.stop();
          unplay();
        },
      };
    },
    [at, halt],
  );
  useEffect(() => () => way.current?.stop(), []);
  const settle = (speed = 0) => {
    if (reduced) at.jump(0);
    else glide(now(), 0, speed, beyondBy);
  };
  /** The page that is being left, on its way out before the next one is drawn. */
  const going = useRef<Animation | null>(null);

  /* The one that was in use becomes the one beside it, from exactly where both lie now. */
  const last = useRef({ id: ws?.id, picking: false });
  const [shown, setShown] = useState(ws?.id);
  if (shown !== ws?.id) {
    setShown(ws?.id);
    const side =
      other && other.id === ws?.id
        ? other.side
        : deck.findIndex((w) => w.id === ws?.id) >
              deck.findIndex((w) => w.id === shown) !==
            rtl
          ? 1
          : -1;
    setOther(shown && ws ? { id: shown, side: side === 1 ? -1 : 1 } : null);
  }
  useLayoutEffect(() => {
    const was = last.current;
    const picking = !!shell.selecting;
    last.current = {
      id: ws?.id,
      picking,
    };
    if (was.id === ws?.id) return;
    held.set(0);
    going.current?.cancel();
    /* Out of the large cards the chosen one flies here by itself. */
    /* Beside a sidebar nobody sees this header, and nothing may wait for it. */
    const unseen = !room.current?.offsetParent;
    const on = way.current;
    const t = performance.now();
    const from = on ? on.g.at(t) : at.get();
    const speed = on ? speedOf(on.g, t) : 0;
    if (reduced || unseen || was.picking || !other || !was.id) {
      halt();
      return at.jump(0);
    }
    /* Not stopped when this runs again: only a finger or a newer change takes the card over. */
    glide(Math.max(-1, Math.min(1, from - other.side)), 0, speed, other.side);
  }, [ws?.id, shell.selecting, other, reduced, at, held, halt, glide]);

  const open = deck.filter((w) => !w.status);
  const nextBy = (by: 1 | -1) => {
    const i = open.findIndex((w) => w.id === ws?.id);
    return i < 0 || open.length < 2
      ? undefined
      : open[(i + by + open.length) % open.length];
  };
  const onDown = (down: ReactPointerEvent<HTMLElement>) => {
    pulled.current = false;
    if (!several || !ws || down.button !== 0 || down.pointerType === 'mouse')
      return;
    const width =
      down.currentTarget.querySelector<HTMLElement>('.dk-plate')!.offsetWidth;
    let from = 0;
    let begun = down.clientX;
    let on = false;
    let v = { x: down.clientX, t: down.timeStamp, speed: 0 };
    track(
      (e) => {
        const dx = e.clientX - down.clientX;
        if (!on) {
          if (
            Math.abs(dx) < 8 ||
            Math.abs(dx) < Math.abs(e.clientY - down.clientY)
          )
            return;
          on = pulled.current = true;
          held.set(1);
          halt();
          from = at.get();
          begun = e.clientX - Math.sign(dx) * 8;
        }
        const dt = e.timeStamp - v.t;
        v = {
          x: e.clientX,
          t: e.timeStamp,
          speed: dt > 0 ? (e.clientX - v.x) / dt : v.speed,
        };
        const p = Math.max(-1, Math.min(1, from + (e.clientX - begun) / width));
        const side = p < 0 ? 1 : -1;
        const next = nextBy((side === 1) !== rtl ? 1 : -1);
        if (next)
          setOther((o) =>
            o?.id === next.id && o.side === side ? o : { id: next.id, side },
          );
        at.set(p);
      },
      (e) => {
        if (!on) return;
        const p = at.get();
        const meant =
          e.type === 'pointerup' &&
          p !== 0 &&
          (Math.abs(p) > FAR ||
            (Math.abs(p) > 0.08 && v.speed * Math.sign(p) > FLICK));
        const next = nextBy(p < 0 !== rtl ? 1 : -1);
        const speed =
          e.timeStamp - v.t < 60 ? (v.speed * 1000) / (width + GAP) : 0;
        if (!meant || !next) return settle(speed);
        /* It may have to ask about unsaved work first; then the card goes back to its place. */
        if (reduced || hasUnsaved() || !navigator.onLine) {
          if (!shell.swap(next.id)) settle();
          return;
        }
        /* Off at once. Drawing the next page can take a slow phone a tenth of a second, and the finger is already gone. */
        glide(p, Math.sign(p), speed, p < 0 ? 1 : -1);
        going.current =
          document
            .getElementById('po-content')
            ?.animate([{ opacity: 0 }], { duration: 90, fill: 'forwards' }) ??
          null;
        requestAnimationFrame(() =>
          window.setTimeout(() => {
            if (shell.swap(next.id)) return;
            going.current?.cancel();
            settle();
          }),
        );
      },
    );
  };

  const beyond = other ? byId.get(other.id) : undefined;
  const name =
    ws?.label ?? (shell.scope === 'resolving' ? c.loadingWs : c.goneWs);
  const initials = ws && !ws.look?.logo ? initialsOf(ws.label) : '';
  return (
    <header
      className="dk-ph-top dk-head"
      data-gone={gone || undefined}
      data-none={!ws || undefined}
      onPointerDown={onDown}
      onClickCapture={(e) => {
        if (!pulled.current) return;
        pulled.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <span className="dk-head-room" ref={room}>
        {ws ? <Plate shell={shell} w={ws} by={at} /> : null}
        {beyond && beyond.id !== ws?.id ? (
          <Plate shell={shell} w={beyond} by={there} still />
        ) : null}
        <button
          type="button"
          className="dk-head-hit"
          data-tour={plan.tours.scope}
          aria-haspopup={several || !ws ? 'dialog' : undefined}
          aria-label={`${initials ? `${initials} ` : ''}${name}${sep}${several || !ws ? c.switchWs : c.tabHome}`}
          onClick={() =>
            several || !ws
              ? shell.setSelecting({})
              : shell.visit({ key: plan.home(true), ws: ws.id })
          }
        >
          {ws ? null : (
            <>
              <Building2 size={22} aria-hidden /> <bdi>{name}</bdi>
            </>
          )}
        </button>
      </span>
      {children}
    </header>
  );
}
