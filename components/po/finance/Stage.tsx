'use client';

/** The place itself: steps, people, and nothing that belongs to one page only. It never unmounts while somebody walks through finance. */
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Staff } from './model';
import { useGlide, type Values } from './motion';
import { useFin } from './store';
import { Peep, type Tone } from '../people/Peep';
import { Ground } from './ground';
import { airOf, type Put } from './world';

export type Body = Put & {
  tone: Tone;
  /** Their name and amount under their feet. */ tag?: ReactNode;
  say: string;
  off?: boolean;
  hot?: boolean;
  dim?: boolean;
  rest?: boolean;
  /** They have just been paid. */ hop?: boolean;
  mark?: 'paid';
};
const BLEED = 150,
  SIDE = 32;

function rgb(css: string): [number, number, number] {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = css;
  g.fillRect(0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return [d[0]! / 255, d[1]! / 255, d[2]! / 255];
}

export type Frame = (v: Values) => void;
export function Stage({
  W,
  H,
  box,
  v,
  bodies,
  staff,
  frames,
  warp,
  again: ask,
  secs = 0.62,
  enter,
  onWho,
  children,
  still,
  foot,
  ltr,
}: {
  /** Time runs this way in every language. */ ltr?: boolean;
  W: number;
  H: number;
  box: RefObject<HTMLDivElement | null>;
  v: Values;
  bodies: Map<string, Body>;
  staff: Staff[];
  /** Drawn by a page on every frame, beside the light and the people. */ frames: RefObject<
    Set<Frame>
  >;
  warp?: (v: Values) => Values;
  /** Filled with a way to draw the same moment again. */ again?: RefObject<
    (() => void) | null
  >;
  secs?: number;
  enter?: (key: string, had: Values) => number | undefined;
  onWho: (id: string) => void;
  children?: ReactNode;
  still?: boolean;
  foot?: ReactNode;
}) {
  const { rtl: right, figure } = useFin(),
    rtl = right && !ltr;
  const canvas = useRef<HTMLCanvasElement>(null),
    lamp = useRef<Ground | null>(null),
    els = useRef(new Map<string, HTMLButtonElement>()),
    at = useRef<Values>({}),
    ids = staff.map((s) => s.id);
  const live = useRef({ ids, bodies, rtl, warp });
  useLayoutEffect(() => {
    live.current = { ids, bodies, rtl, warp };
  });
  const draw = useCallback(
    (raw: Values) => {
      const { ids: who, bodies: them, rtl: r, warp: w0 } = live.current,
        now = w0 ? w0(raw) : raw;
      at.current = now;
      lamp.current?.move(airOf(now, r, who));
      for (const id of who) {
        const el = els.current.get(id),
          x = now[`p|${id}|x`];
        if (!el || x === undefined) continue;
        const to = them.get(id)?.w ?? 60,
          w = now[`p|${id}|w`]!,
          o = now[`p|${id}|o`]! / 100;
        el.style.transform = `translate3d(${(x - to / 2).toFixed(2)}px, ${(now[`p|${id}|y`]! - to * 1.2312).toFixed(2)}px, 0) scale(${(w / to).toFixed(4)})`;
        el.style.opacity = o > 0.995 ? '' : String(Math.max(0, o));
        el.style.visibility = o < 0.01 ? 'hidden' : '';
      }
      frames.current.forEach((f) => f(now));
    },
    [frames],
  );

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const l = new Ground(el);
    lamp.current = l;
    const paint = () => {
      const s = getComputedStyle(el),
        dark =
          document.documentElement.dataset.theme === 'dark' ||
          (!document.documentElement.dataset.theme &&
            matchMedia('(prefers-color-scheme: dark)').matches),
        tint = s.getPropertyValue('--tint-fill') || '#0071e3';
      l.dress({
        dark,
        ink: rgb(s.getPropertyValue('--label') || (dark ? '#fff' : '#000')),
        tint: rgb(tint),
      });
    };
    paint();
    const see = new MutationObserver(() => requestAnimationFrame(paint));
    see.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'style', 'class'],
    });
    return () => {
      see.disconnect();
      l.end();
      lamp.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    lamp.current?.size(W + SIDE * 2, H + BLEED, -SIDE, -BLEED);
  }, [W, H]);
  /* Whoever leaves is gone before anything else arrives, so nobody is ever seen through a page. */
  const again = useGlide(v, draw, {
    secs,
    still,
    enter,
    quick: (k, to) => to === 0 && k.endsWith('|o'),
  });
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- whoever asked for it is handed the way to draw again
    if (ask) ask.current = again;
    again();
  });
  useLook(box, els, live, at);

  return (
    <>
      <canvas
        ref={canvas}
        className="sx-air"
        style={{
          inlineSize: W + SIDE * 2,
          blockSize: H + BLEED,
          insetBlockStart: -BLEED,
          left: -SIDE,
        }}
        aria-hidden
      />
      {children}
      <div className="sx-people">
        {staff.map((s) => {
          const b = bodies.get(s.id);
          return b ? (
            <One
              key={s.id}
              id={s.id}
              b={b}
              figure={figure(s)}
              onWho={onWho}
              keep={els}
            />
          ) : null;
        })}
      </div>
      {foot}
    </>
  );
}

const One = memo(
  function One({
    id,
    b,
    figure,
    onWho,
    keep,
  }: {
    id: string;
    b: Body;
    figure: Parameters<typeof Peep>[0]['f'];
    onWho: (id: string) => void;
    keep: RefObject<Map<string, HTMLButtonElement>>;
  }) {
    return (
      <button
        ref={(el) => {
          if (el) keep.current.set(id, el);
          else keep.current.delete(id);
        }}
        type="button"
        className="sx-one"
        data-who={id}
        data-tone={b.tone}
        data-hot={b.hot || undefined}
        data-dim={b.dim || undefined}
        data-mark={b.mark}
        data-hop={b.hop || undefined}
        aria-label={b.say}
        aria-hidden={b.off || undefined}
        tabIndex={b.off ? -1 : 0}
        disabled={b.off}
        style={{ inlineSize: b.w }}
        onClick={() => onWho(id)}
      >
        <span className="sx-body">
          <Peep f={figure} tone={b.tone} asleep={b.rest} grounds="blues" />
        </span>
        {b.tag ? (
          <span className="sx-tag" aria-hidden>
            {b.tag}
          </span>
        ) : null}
      </button>
    );
  },
  (a, b) =>
    a.id === b.id &&
    a.onWho === b.onWho &&
    a.figure === b.figure &&
    a.b.w === b.b.w &&
    a.b.tone === b.b.tone &&
    a.b.tag === b.b.tag &&
    a.b.say === b.b.say &&
    a.b.off === b.b.off &&
    a.b.hot === b.b.hot &&
    a.b.dim === b.b.dim &&
    a.b.rest === b.b.rest &&
    a.b.mark === b.b.mark &&
    a.b.hop === b.b.hop,
);

/** Now and then somebody blinks, and eyes follow the hand when it comes near. Nothing moves on its own otherwise. */
function useLook(
  box: RefObject<HTMLDivElement | null>,
  els: RefObject<Map<string, HTMLButtonElement>>,
  live: RefObject<{ rtl: boolean }>,
  spot: RefObject<Values>,
) {
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0,
      at: { x: number; y: number } | null = null;
    const look = () => {
      raf = 0;
      /* Where everybody stands is known, so nobody has to be measured. */
      const o = at ? el.getBoundingClientRect() : null,
        v = spot.current;
      els.current.forEach((b, id) => {
        const pk = b.querySelector<HTMLElement>('.ptr-pk');
        if (!pk) return;
        if (!at || !o) {
          pk.style.removeProperty('--gx');
          pk.style.removeProperty('--gy');
          return;
        }
        const w = v[`p|${id}|w`] ?? 0,
          dx = at.x - o.left - (v[`p|${id}|x`] ?? 0),
          dy = at.y - o.top - ((v[`p|${id}|y`] ?? 0) - w * 0.86),
          far = Math.hypot(dx, dy),
          k = Math.max(0, 1 - far / 420);
        pk.style.setProperty(
          '--gx',
          ((dx / (far + 40)) * k * (live.current.rtl ? -1 : 1)).toFixed(3),
        );
        pk.style.setProperty('--gy', ((dy / (far + 40)) * k).toFixed(3));
      });
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      at = { x: e.clientX, y: e.clientY };
      raf ||= requestAnimationFrame(look);
    };
    const out = () => {
      at = null;
      raf ||= requestAnimationFrame(look);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', out);
    const blink = window.setInterval(() => {
      if (document.hidden) return;
      const all = [...els.current.values()].filter(
          (b) => !b.disabled && b.dataset.tone === 'full',
        ),
        b =
          all[
            Math.floor(Math.random() * all.length)
          ]?.querySelector<HTMLElement>('.ptr-pk');
      if (!b) return;
      b.dataset.blink = '';
      window.setTimeout(() => {
        delete b.dataset.blink;
      }, 220);
    }, 3400);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(blink);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', out);
    };
  }, [box, els, live, spot]);
}
