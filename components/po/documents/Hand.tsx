'use client';

/**
 * The books in one hand. The page is as wide as the phone, exactly as a client reads it, and scrolls like one. Everything
 * that is decided often sits under the thumb: three names, and the colour, which opens in the same bar.
 */
import { Check, Palette, X } from 'lucide-react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { DEFAULT_BRAND } from '../../../lib/design/color';
import { getTemplate } from '../../../lib/documents/registry';
import type { DocumentDesignId } from '../../../lib/documents/types';
import { BookPage } from '../../documents/books/Book';
import { PAGE_H, PAGE_W } from '../../documents/books/flow';
import { Panel } from '../deck/shared';
import { travel } from '../studio/move';
import { PALETTE } from '../studio/palette';
import { css } from '../studio/parts';
import { useStudio } from '../studio/store';
import {
  hexOf,
  Hold,
  Kinds,
  LiveNow,
  More,
  OtherLanguage,
  OwnColour,
  Publish,
  Shared,
  Standing,
} from './controls';
import { useRoom } from './room';
import { nameOf } from './shelf';
import { stateOf, useBooks } from './store';

/** The page whose top half is on the screen counts as the one being read. */
const LINE = 0.38;
const GAP = 10;

export function Hand() {
  const { c } = useRoom();
  const { ahead } = useBooks();
  const [held, setHeld] = useState(false);
  const [near, setNear] = useState(false);
  const [wide, setWide] = useState(0);
  return (
    <div className="dc dc-hand">
      <header className="dc-top">
        <Kinds high={40} />
        <OtherLanguage />
        <More>
          <h2 className="dc-more-title" aria-hidden>
            {c.shared}
          </h2>
          <Shared />
        </More>
      </header>
      <div className="dc-say">
        <Standing />
        <div>
          <Hold held={held} onHold={setHeld} near={() => setNear(true)} />
          <Publish />
        </div>
      </div>
      <Pages onWide={setWide} />
      {near && ahead && wide ? (
        <LiveNow
          single
          on={held}
          high={(wide * PAGE_H) / PAGE_W}
          onClose={() => setHeld(false)}
        />
      ) : null}
      <Bar />
      <p className="sr-only">{c.swipe}</p>
    </div>
  );
}

function Pages({ onWide }: { onWide: (w: number) => void }) {
  const {
    c,
    made,
    style,
    styles,
    use,
    shelf,
    kind,
    page,
    setPage,
    pageIn,
    ar,
  } = useRoom();
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(0);
  const still = useReducedMotion();
  const total = made.book?.pages.length ?? 0;
  const s = wide / PAGE_W;
  const high = PAGE_H * s;
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => {
      setWide(el.clientWidth);
      onWide(el.clientWidth);
    };
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [onWide]);

  /* Scrolling turns the pages; what is under the eye is the place that is kept. */
  const byHand = useRef(0);
  const mine = useRef(page);
  useEffect(() => {
    if (!wide || !total) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      if (Date.now() < byHand.current) return;
      const top = box.current!.getBoundingClientRect().top;
      const n = Math.max(
        1,
        Math.min(
          total,
          1 + Math.floor((window.innerHeight * LINE - top) / (high + GAP)),
        ),
      );
      if (n !== mine.current) {
        mine.current = n;
        setPage(n);
      }
    };
    const on = () => (frame ||= requestAnimationFrame(read));
    window.addEventListener('scroll', on, { passive: true });
    return () => {
      window.removeEventListener('scroll', on);
      cancelAnimationFrame(frame);
    };
  }, [wide, high, total, setPage]);

  /* Another design, language or kind: the same words stay at the same height on the screen. */
  const drawn = useRef({ made: made.book?.pages, off: 0 });
  const pages = made.book?.pages;
  useLayoutEffect(() => {
    if (!wide || !pages || drawn.current.made === pages) return;
    const first = !drawn.current.made;
    drawn.current.made = pages;
    const to = pageIn(made);
    mine.current = to;
    byHand.current = Date.now() + 400;
    /* The first sight is the top of the page, with everything that can be decided about it. */
    if (first) return;
    const top =
      box.current!.getBoundingClientRect().top + (to - 1) * (high + GAP);
    window.scrollBy({ top: top - drawn.current.off, behavior: 'instant' });
  }, [pages, wide, high, made, pageIn]);
  const mark = useCallback(() => {
    drawn.current.off =
      box.current!.getBoundingClientRect().top +
      (mine.current - 1) * (high + GAP);
  }, [high]);
  useEffect(() => {
    window.addEventListener('pointerdown', mark, { passive: true });
    window.addEventListener('keydown', mark);
    return () => {
      window.removeEventListener('pointerdown', mark);
      window.removeEventListener('keydown', mark);
    };
  }, [mark]);

  /* ---- sideways: the next design */
  const x = useMotionValue(0);
  const [side, setSide] = useState(0);
  const hand = useRef<{
    x: number;
    y: number;
    t: number;
    v: number;
    dx: number;
    on: boolean;
    id: number;
  } | null>(null);
  const dir = ar ? -1 : 1;
  const nextOf = (by: number): DocumentDesignId | null =>
    styles[styles.indexOf(style) + by * dir] ?? null;
  const press = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button) return;
    hand.current = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      v: 0,
      dx: 0,
      on: false,
      id: e.pointerId,
    };
  };
  const move = (e: PointerEvent) => {
    const h = hand.current;
    if (!h || h.id !== e.pointerId) return;
    const dx = e.clientX - h.x;
    if (!h.on) {
      if (Math.abs(e.clientY - h.y) > 10) hand.current = null;
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - h.y) * 1.4)
        return;
      h.on = true;
      h.x = e.clientX;
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const by = dx < 0 ? 1 : -1;
    if (side !== by) setSide(by);
    const now = performance.now();
    h.v = 0.7 * ((dx - h.dx) / Math.max(1, now - h.t)) + 0.3 * h.v;
    h.t = now;
    h.dx = dx;
    /* Past the last design it gives, and comes back. */
    x.set(nextOf(by) ? dx : dx * 0.22);
  };
  const drop = (lost: boolean) => {
    const h = hand.current;
    hand.current = null;
    if (!h?.on) return;
    const by = h.dx < 0 ? 1 : -1;
    const next = nextOf(by);
    const go =
      !lost && next && (Math.abs(h.dx) > wide * 0.32 || h.v * -by > 0.45);
    animate(x, go ? -by * (wide + 16) : 0, {
      ...(still ? { duration: 0 } : { ...travel, visualDuration: 0.26 }),
      velocity: h.v * 1000,
    }).then(() => {
      if (go) {
        mark();
        use(next);
      }
      x.set(0);
      setSide(0);
    });
  };
  const peek = side ? nextOf(side) : null;
  const other = peek ? shelf.of(kind, peek) : null;
  const at = other ? pageIn(other) : 0;
  return (
    <div
      className="dc-pages"
      ref={box}
      style={{ minBlockSize: high || '160vw' }}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={() => drop(false)}
      onPointerCancel={() => drop(true)}
    >
      {!wide || !total ? (
        <div className="dc-blank" style={{ blockSize: high || '160vw' }} />
      ) : null}
      <motion.ol style={{ x, gap: GAP }}>
        {wide
          ? pages?.map((_, i) => (
              <li
                key={i}
                style={{ blockSize: high }}
                aria-label={`${nameOf(made, i + 1, c)}, ${c.of(i + 1, total)}`}
              >
                {/* Only what is near the screen is drawn. */}
                {Math.abs(i + 1 - page) < 4 ? (
                  <span style={{ scale: s }}>
                    <div className={made.root.className} {...made.root.props}>
                      <BookPage made={made} n={i} scope="dc-hand" />
                    </div>
                  </span>
                ) : null}
              </li>
            ))
          : null}
      </motion.ol>
      {other?.book && wide ? (
        <motion.div
          className="dc-peek"
          style={{
            x,
            left: side * (wide + 16),
            top: (page - 1) * (high + GAP),
            inlineSize: wide,
            blockSize: high,
          }}
          aria-hidden
          inert
        >
          <span style={{ scale: s }}>
            <div className={other.root.className} {...other.root.props}>
              <BookPage made={other} n={at - 1} scope="dc-peek" />
            </div>
          </span>
        </motion.div>
      ) : null}
    </div>
  );
}

/** Three names and a colour. The colours take the names' place, so the thumb never travels. The two that follow something
    stay put and say what they follow; only the free ones slide. */
function Bar() {
  const { c, style, styles, use, kind, whose, paint } = useRoom();
  const { locale } = useStudio();
  const books = useBooks();
  const { draft } = books;
  const [open, setColours] = useState(false);
  /* An own design has its colours in it. */
  const colours = open && style !== 'own';
  const [own, setOwn] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const slot = draft[kind];
  const hex = hexOf(slot, whose.colour);
  useEffect(() => {
    if (colours)
      row.current
        ?.querySelector<HTMLElement>('[aria-pressed="true"]')
        ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [colours]);
  const dot = (
    key: string,
    label: string,
    colour: string,
    on: boolean,
    pick: () => void,
    text?: string,
  ) => (
    <button
      key={key}
      type="button"
      className="dc-dot"
      aria-pressed={on}
      aria-label={label}
      style={css({ '--c': colour })}
      onClick={pick}
      data-worded={text ? '' : undefined}
    >
      <i>{on ? <Check size={16} strokeWidth={3} aria-hidden /> : null}</i>
      {text ? <span>{text}</span> : null}
    </button>
  );
  return (
    <div className="dc-bar" data-colours={colours || undefined}>
      {colours ? (
        <div className="dc-bar-colours" role="group" aria-label={c.colour}>
          {dot(
            'ws',
            c.colours.workspace,
            whose.colour ?? DEFAULT_BRAND,
            slot.colorMode === 'workspace',
            () => paint('workspace'),
            c.colours.short,
          )}
          {dot(
            'own',
            c.colours.template(c.design(style)),
            getTemplate(style).defaultAccent,
            slot.colorMode === 'template',
            () => paint('template'),
            c.design(style),
          )}
          <i className="dc-bar-gap" aria-hidden />
          <div className="dc-bar-row" ref={row}>
            <Panel
              open={own}
              onOpenChange={setOwn}
              label={c.colours.custom}
              className="st-about dc-wide"
              trigger={
                <button
                  type="button"
                  className="dc-dot"
                  data-any=""
                  aria-label={c.colours.custom}
                >
                  <i>
                    <Palette size={18} aria-hidden />
                  </i>
                </button>
              }
            >
              <OwnColour />
            </Panel>
            {PALETTE.map((p) =>
              dot(
                p.id,
                p.name[locale],
                p.color,
                slot.colorMode === 'custom' &&
                  slot.accentColor?.toUpperCase() === p.color,
                () => paint('custom', p.color),
              ),
            )}
          </div>
        </div>
      ) : (
        <div
          className="dc-bar-names"
          data-four={styles.length > 3 || undefined}
          role="radiogroup"
          aria-label={c.designs}
        >
          {styles.map((s) => {
            const state = stateOf(books, kind, s);
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={s === style}
                onClick={() => use(s)}
              >
                {s === style ? (
                  <motion.i
                    layoutId="dc-bar"
                    className="dc-thumb"
                    layoutDependency={style}
                    transition={travel}
                  />
                ) : null}
                <span>{c.design(s)}</span>
                {state ? <small data-state={state}>{c[state]}</small> : null}
              </button>
            );
          })}
        </div>
      )}
      {style === 'own' ? null : (
        <button
          type="button"
          className="dc-bar-colour"
          aria-expanded={colours}
          aria-label={colours ? c.close : c.colour}
          style={css({ '--c': hex })}
          onClick={() => setColours((v) => !v)}
        >
          {colours ? <X size={20} aria-hidden /> : <i />}
        </button>
      )}
    </div>
  );
}
