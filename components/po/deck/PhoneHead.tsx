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
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { initialsOf } from '../../shell/wo/types';
import { toldApart, type DeckWorkspace } from './core';
import { skin } from './skin';
import type { Deck } from './useDeck';
import { track } from './wallet';

const LONG = 16;
const TWO_LINES = 32;
/** Far enough that the next card is what you see, or a flick: then it is meant. */
const FAR = 0.4;
const FLICK = 0.45;
const SETTLE = GYM_SETTLE;
/** A card's width and the room between two. */
const beside = (v: number) => `calc(${v * 100}% + ${v * 8}px)`;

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
  /* The name goes ahead of its mark: of a card that is half in, what tells it apart is seen first. */
  const words = useRef<HTMLElement>(null);
  const ahead = useTransform(by, (v) => {
    const name = words.current;
    const plate = name?.closest<HTMLElement>('.dk-plate');
    if (!name || !plate || !v) return 0;
    const start = name.offsetLeft;
    const end = plate.clientWidth - start - name.offsetWidth;
    const much = Math.max(0, Math.min(1, (Math.abs(v) - 0.08) / 0.3));
    return much * (v < 0 ? end - 12 : 12 - start);
  });
  return (
    <motion.span
      className="dk-plate"
      aria-hidden={still}
      data-face={w.id}
      data-long={long}
      {...own}
      style={{ ...own.style, x }}
    >
      <motion.span className="dk-plate-in" style={{ x: ahead }}>
        <Mark w={w} />
        <span className="dk-plate-name">
          <span>
            {parts ? (
              <span className="dk-plate-two">
                <bdi>{parts[0]}</bdi> <bdi ref={words}>{parts[1]}</bdi>
              </span>
            ) : (
              <bdi ref={words}>{w.label}</bdi>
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
  const settle = () => {
    if (reduced) at.jump(0);
    else animate(at, 0, SETTLE);
  };
  const pulled = useRef(false);
  const room = useRef<HTMLSpanElement>(null);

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
    /* Out of the large cards the chosen one flies here by itself. */
    /* Beside a sidebar nobody sees this header, and nothing may wait for it. */
    const unseen = !room.current?.offsetParent;
    if (reduced || unseen || was.picking || !other || !was.id)
      return at.jump(0);
    at.jump(Math.max(-1, Math.min(1, at.get() - other.side)));
    /* Not stopped when this runs again: only a finger or a newer change takes the card over. */
    animate(at, 0, SETTLE);
  }, [ws?.id, shell.selecting, other, reduced, at, held]);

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
    const from = at.get();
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
          at.stop();
        }
        const dt = e.timeStamp - v.t;
        v = {
          x: e.clientX,
          t: e.timeStamp,
          speed: dt > 0 ? (e.clientX - v.x) / dt : v.speed,
        };
        const p = Math.max(-1, Math.min(1, from + dx / width));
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
        /* It may have to ask about unsaved work first; then the card goes back to its place. */
        if (meant && next && shell.swap(next.id)) return;
        settle();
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
