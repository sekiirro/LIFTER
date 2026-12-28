'use client';

/**
 * An open book that can be turned by hand. The leaf follows the finger, keeps its speed when it is let go, and can be
 * caught or sent back halfway. Pages are the printed pages themselves; only their paper is moved here.
 */
import {
  animate,
  motion,
  useTransform,
  motionValue,
  type MotionValue,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { BookPage, type Made } from '../../documents/books/Book';
import { PAGE_W } from '../../documents/books/flow';

/** Clients get single pages. Two lie side by side here, held together by nothing but the turn. */
export const GAP = 18;

type Leaf = {
  id: number;
  from: number;
  to: number;
  p: MotionValue<number>;
  back?: boolean;
  down?: boolean;
};
const turnSpring = { type: 'spring', visualDuration: 0.46, bounce: 0 } as const;
let count = 0;

/** The page on one half: `first` is read first. Counted from 1; 0 is no page. */
const pageOn = (spread: number, first: boolean, total: number) => {
  const n = spread * 2 + (first ? 0 : 1);
  return n >= 1 && n <= total ? n : 0;
};
export const spreadOf = (page: number) => Math.floor(page / 2);

export function Turn({
  made,
  page,
  onPage,
  rtl,
  scope,
  still,
  scale,
  fold,
  both,
  grab,
}: {
  made: Made;
  page: number;
  onPage: (page: number) => void;
  /** Read from right to left. */
  rtl: boolean;
  scope: string;
  /** Pages change without turning. */
  still: boolean;
  /** How large the book is drawn, for fingers. */
  scale: MotionValue<number>;
  /** 1: only the page in question is out, the other half is folded behind it. */
  fold: MotionValue<number>;
  /** The other half is out, or on its way. */
  both: boolean;
  /** It may be taken by hand. */
  grab: boolean;
}) {
  const pages = made.book?.pages;
  const total = pages?.length ?? 0;
  const spread = spreadOf(page);
  const [rest, setRest] = useState(spread);
  const [air, setAir] = useState<Leaf[]>([]);
  const sky = useRef<Leaf[]>([]);
  const put = useCallback((next: Leaf[]) => {
    sky.current = next;
    setAir(next);
  }, []);
  const base = useRef(spread);
  const lay = useCallback((n: number) => {
    base.current = n;
    setRest(n);
  }, []);
  const heading = useCallback(() => {
    const l = sky.current.at(-1);
    return l ? (l.back ? l.from : l.to) : base.current;
  }, []);

  const settle = useCallback(
    (leaf: Leaf) => {
      leaf.down = true;
      let next = sky.current;
      if (leaf.back) next = next.filter((x) => x !== leaf);
      /* Leaves lie down in the order they were turned. */
      while (next[0]?.down && !next[0].back) {
        lay(next[0].to);
        next = next.slice(1);
      }
      put(next);
    },
    [lay, put],
  );
  const send = useCallback(
    (leaf: Leaf, to: 0 | 1, velocity = 0) => {
      leaf.back = to === 0;
      animate(leaf.p, to, { ...turnSpring, velocity }).then(() => {
        if (sky.current.includes(leaf) && leaf.back === (to === 0))
          settle(leaf);
      });
    },
    [settle],
  );
  const lift = useCallback(
    (to: number): Leaf => {
      let from = heading();
      const last = sky.current.at(-1);
      const forward = to > from;
      if (
        last &&
        (last.back || last.to > last.from !== forward || sky.current.length > 3)
      ) {
        sky.current.forEach((l) => l.p.stop());
        lay(from);
        sky.current = [];
      }
      from = heading();
      const leaf: Leaf = { id: ++count, from, to, p: motionValue(0) };
      put([...sky.current, leaf]);
      return leaf;
    },
    [heading, lay, put],
  );

  /* Another book under the same hands: nothing turns, the pages are simply the new ones. */
  const drawn = useRef(pages);
  useLayoutEffect(() => {
    if (drawn.current !== pages || still) {
      drawn.current = pages;
      sky.current.forEach((l) => l.p.stop());
      put([]);
      lay(spread);
      return;
    }
    const at = heading();
    if (at === spread) return;
    const last = sky.current.at(-1);
    if (last && !last.back && last.from === spread) send(last, 0);
    else send(lift(spread), 1);
  }, [pages, spread, still, heading, lift, send, put, lay]);
  useEffect(() => () => sky.current.forEach((l) => l.p.stop()), []);

  /* ---- by hand */
  const hand = useRef<{
    x: number;
    t: number;
    v: number;
    last: number;
    leaf: Leaf | null;
    id: number;
  } | null>(null);
  const most = spreadOf(total);
  /* A page may be taken anywhere, on a link too. Only a press without a pull follows the link. */
  const pulled = useRef(false);
  const move = (e: PointerEvent) => {
    const h = hand.current;
    if (!h || e.pointerId !== h.id) return;
    const dx = (e.clientX - h.x) * (rtl ? 1 : -1);
    const wide = PAGE_W * scale.get() * 1.7;
    if (!h.leaf) {
      if (Math.abs(dx) < 7) return;
      const to = heading() + (dx > 0 ? 1 : -1);
      if (
        to < 0 ||
        to > most ||
        !(pageOn(to, true, total) || pageOn(to, false, total))
      )
        return;
      e.currentTarget.setPointerCapture(e.pointerId);
      h.leaf = lift(to);
      pulled.current = true;
      h.x = e.clientX;
      return;
    }
    const sign = h.leaf.to > h.leaf.from ? 1 : -1;
    const now = performance.now();
    const p = Math.max(0, Math.min(1, (dx * sign) / wide));
    h.v = 0.7 * ((p - h.last) / Math.max(1, now - h.t)) + 0.3 * h.v;
    h.last = p;
    h.t = now;
    h.leaf.p.set(p);
  };
  const drop = (e: PointerEvent, lost = false) => {
    const h = hand.current;
    hand.current = null;
    if (!h || e.pointerId !== h.id) return;
    if (!h.leaf) {
      if (
        lost ||
        Math.abs(e.clientX - h.x) > 7 ||
        (e.target as Element).closest('a')
      )
        return;
      /* A press on a half turns that way. */
      const box = e.currentTarget.getBoundingClientRect();
      const right = e.clientX > box.left + box.width / 2;
      const to = heading() + (right !== rtl ? 1 : -1);
      if (to >= 0 && (pageOn(to, true, total) || pageOn(to, false, total)))
        onPage(pageOn(to, true, total) || pageOn(to, false, total));
      return;
    }
    const v = performance.now() - h.t > 80 ? 0 : h.v * 1000;
    const go = !lost && (v > 0.6 || (h.last > 0.4 && v > -0.6));
    send(h.leaf, go ? 1 : 0, v);
    if (go)
      onPage(pageOn(h.leaf.to, true, total) || pageOn(h.leaf.to, false, total));
  };
  const press = (e: PointerEvent) => {
    if (!grab || e.button) return;
    pulled.current = false;
    hand.current = {
      x: e.clientX,
      t: performance.now(),
      v: 0,
      last: 0,
      leaf: null,
      id: e.pointerId,
    };
  };

  const forward = air[0] ? air[0].to > air[0].from : true;
  const deep = air.at(-1);
  const first = pageOn(
    air.length ? (forward ? rest : deep!.to) : rest,
    true,
    total,
  );
  const second = pageOn(
    air.length ? (forward ? deep!.to : rest) : rest,
    false,
    total,
  );
  const alone = page % 2 === 0;
  const half = (n: number, isFirst: boolean) => {
    const right = isFirst === rtl;
    const hidden = isFirst !== alone;
    return (
      <Half
        key={isFirst ? 'a' : 'b'}
        rtl={rtl}
        right={right}
        fold={hidden ? fold : null}
      >
        {n && (both || !hidden) ? (
          <BookPage made={made} n={n - 1} scope={scope} live={grab} />
        ) : null}
      </Half>
    );
  };
  return (
    <div
      className="dc-turn"
      data-grab={grab || undefined}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={(e) => drop(e, true)}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (pulled.current) {
          pulled.current = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const a = (e.target as Element).closest<HTMLAnchorElement>(
          'a[href^="#"]',
        );
        if (!a) return;
        e.preventDefault();
        const to = made.book?.places.get(a.hash.slice(scope.length + 2));
        if (to) onPage(to);
      }}
      dir="ltr"
    >
      {half(first, true)}
      {half(second, false)}
      {air.map((l, i) => (
        <Flying key={l.id} leaf={l} i={i} rtl={rtl}>
          {[
            pageOn(l.from, !(l.to > l.from), total),
            pageOn(l.to, l.to > l.from, total),
          ].map((n, k) =>
            n ? (
              <BookPage key={k} made={made} n={n - 1} scope={`${scope}-air`} />
            ) : (
              <div key={k} className="dc-blank" />
            ),
          )}
        </Flying>
      ))}
    </div>
  );
}

function Half({
  right,
  rtl,
  fold,
  children,
}: {
  right: boolean;
  rtl: boolean;
  fold: MotionValue<number> | null;
  children: ReactNode;
}) {
  const none = useMemo(() => motionValue(0), []);
  const f = fold ?? none;
  const rotateY = useTransform(f, (v) => v * 88 * (right ? -1 : 1));
  const opacity = useTransform(f, [0, 0.8, 1], [1, 1, 0]);
  return (
    <motion.div
      className="dc-half"
      dir={rtl ? 'rtl' : 'ltr'}
      data-right={right || undefined}
      style={{
        rotateY,
        opacity,
        transformOrigin: right
          ? `${-GAP / 2}px 50%`
          : `${PAGE_W + GAP / 2}px 50%`,
      }}
    >
      {children}
    </motion.div>
  );
}

function Flying({
  leaf,
  i,
  rtl,
  children,
}: {
  leaf: Leaf;
  i: number;
  rtl: boolean;
  children: [ReactNode, ReactNode] | ReactNode[];
}) {
  const right = leaf.to > leaf.from !== rtl;
  const { p } = leaf;
  const rotateY = useTransform(p, (v) => v * (right ? -180 : 180));
  const zIndex = useTransform(p, (v) => (v < 0.5 ? 20 - i : 20 + i));
  const shade = useTransform(
    p,
    (v) => Math.sin(Math.min(1, Math.max(0, v)) * Math.PI) * 0.26,
  );
  const all = children as ReactNode[];
  return (
    <motion.div
      className="dc-leaf"
      dir={rtl ? 'rtl' : 'ltr'}
      data-right={right || undefined}
      style={{
        rotateY,
        zIndex,
        transformOrigin: right
          ? `${-GAP / 2}px 50%`
          : `${PAGE_W + GAP / 2}px 50%`,
      }}
    >
      <div className="dc-face">
        {all[0]}
        <motion.i className="dc-shade" style={{ opacity: shade }} />
      </div>
      <div className="dc-face" data-back="">
        {all[1]}
        <motion.i className="dc-shade" style={{ opacity: shade }} />
      </div>
    </motion.div>
  );
}
