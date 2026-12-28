/*
 * A tool that is given more room arranges itself again. Its cards are the same cards, so they travel to their new
 * places; only what was not there before comes in.
 */
import { flushSync } from 'react-dom';
import {
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { reduced } from './motion';

const SETTLE = 'cubic-bezier(0.32, 0.72, 0, 1)';
type Seen = Map<string, DOMRect>;
const seen = new WeakMap<Element, { at: number; rects: Seen }>();

const cardsIn = (root: Element) => [
  ...root.querySelectorAll<HTMLElement>('[data-card]'),
];
/** The tool that is on screen; a phone's sheet has one and no more. */
const shown = (root: Element) =>
  root.querySelector('.nx-tool[data-here]') ?? root;
/** Where every card is now. Called just before they are arranged again. */
export function rememberCards(root: Element | null | undefined) {
  const tool = root && shown(root);
  if (!tool) return;
  seen.set(tool, {
    at: performance.now(),
    rects: new Map(
      cardsIn(tool).map((card) => [
        card.dataset.card!,
        card.getBoundingClientRect(),
      ]),
    ),
  });
}
/** Something inside a tool that arranges its cards again, for example a page opened beside them. */
export function usePlay<T extends HTMLElement>(key: unknown) {
  const node = useRef<T>(null);
  useLayoutEffect(() => {
    playCards(node.current?.closest('.nx-tool') ?? null);
  }, [key]);
  return node;
}
export function playCards(tool: Element | null) {
  const was = tool && seen.get(tool);
  if (!tool || !was || performance.now() - was.at > 400) return;
  seen.delete(tool);
  const calm = reduced();
  const view = tool.getBoundingClientRect();
  const cards = cardsIn(tool);
  const now = cards.map((card) => card.getBoundingClientRect());
  /* A card keeps the edge it is read from. When it only gets wider or narrower it does not go anywhere. */
  const rtl = getComputedStyle(tool).direction === 'rtl';
  cards.forEach((card, i) => {
    if (card.parentElement?.closest('[data-card]')) return;
    const to = now[i]!;
    const from = was.rects.get(card.dataset.card!);
    if (to.top > view.bottom + 200 && (!from || from.top > view.bottom)) return;
    /* Coming from outside the box it now scrolls in, it would be cut off on the way: it comes in where it stands. */
    const box = card.closest('.nx-scrollbox-in')?.getBoundingClientRect();
    const cut =
      from !== undefined &&
      box !== undefined &&
      (from.right > box.right + 8 || from.left < box.left - 8) &&
      Math.abs(rtl ? from.right - to.right : from.left - to.left) > 1;
    if (!from?.width || calm || cut) {
      card.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: calm ? 160 : 320,
        delay: calm ? 0 : 90,
        easing: 'ease-out',
        fill: 'backwards',
      });
      return;
    }
    const x = rtl ? from.right - to.right : from.left - to.left;
    const y = from.top - to.top;
    if (Math.abs(x) < 1 && Math.abs(y) < 1) return;
    card.animate(
      [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
      { duration: 460, easing: SETTLE },
    );
  });
}

/**
 * How much room a tool has: 0 is a narrow column, 1 has space for two of them, 2 for three. It changes with a little
 * give, so a hand that rests on the edge does not make it flicker.
 */
export type Room = 0 | 1 | 2;
/** Said once for all three tools, by the place they stand in. On a phone there is only ever the narrow one. */
export const RoomContext = createContext<Room>(0);
const STEPS = [650, 1020] as const;
export function useRoom<T extends HTMLElement>() {
  const [room, setRoom] = useState<Room>(0);
  const now = useRef<Room>(0);
  const node = useRef<T | null>(null);
  const watch = useRef<ResizeObserver | null>(null);
  const [low, high] = STEPS;
  const ref = useCallback(
    (next: T | null) => {
      watch.current?.disconnect();
      node.current = next;
      if (!next) return;
      const read = (width: number): Room => {
        const give = 24;
        const over = (edge: number, level: Room) =>
          width >= edge - (now.current >= level ? give : 0);
        return over(high, 2) ? 2 : over(low, 1) ? 1 : 0;
      };
      const apply = (width: number, first: boolean) => {
        if (!width) return;
        const level = read(width);
        if (level === now.current) return;
        now.current = level;
        /* Drawn in the same frame, or the old arrangement would flash at the new width. */
        if (first) setRoom(level);
        else flushSync(() => setRoom(level));
      };
      apply(next.clientWidth, true);
      watch.current = new ResizeObserver(([entry]) =>
        apply(entry!.contentRect.width, false),
      );
      watch.current.observe(next);
    },
    [low, high],
  );
  useLayoutEffect(() => {
    if (node.current) playCards(shown(node.current));
  }, [room]);
  return [ref, room] as const;
}
