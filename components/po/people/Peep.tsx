'use client';

/** One drawn person. The parts are the original vectors; paint, state and life are all decided in CSS. */
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  BLUES,
  HAIRS,
  HUES,
  SKINS,
  WEARS,
  type Figure,
  type Grounds,
} from './figure';
import './peep.css';

type Layer = {
  k: 'ink' | 'skin' | 'hair' | 'wear' | 'item' | 'white' | 'tongue';
  d: string;
  e?: 1;
  c?: string[];
  b?: [number, number, number, number];
};
export type Cat = 'body' | 'head' | 'face' | 'facial-hair' | 'accessories';
type Parts = Record<Cat, Record<string, Layer[]>>;
let parts: Parts | null = null,
  asked = false;
const heard = new Set<() => void>();
export function useParts() {
  useEffect(() => {
    if (asked) return;
    asked = true;
    void fetch(new URL('./peeps.json', import.meta.url))
      .then((r) => r.json())
      .then((p: Parts) => {
        if (!p || typeof p !== 'object' || !('body' in p)) return;
        parts = p;
        heard.forEach((f) => f());
      })
      .catch(() => {
        asked = false;
      });
  }, []);
  return useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => parts,
    () => null,
  );
}
export const partOf = (cat: Cat, name?: string) =>
  (name && parts?.[cat]?.[name]) || [];

let clips = 0;
const Path = ({ l }: { l: Layer }) => {
  const [id] = useState(() => (l.c ? `pk-c${++clips}` : ''));
  return (
    <>
      {l.c ? (
        <clipPath id={id}>
          <path d={l.c[0]} />
        </clipPath>
      ) : null}
      <path
        className={`ptr-pk-${l.k}`}
        d={l.d}
        fillRule={l.e ? 'evenodd' : undefined}
        clipPath={l.c ? `url(#${id})` : undefined}
      />
    </>
  );
};
export const Shapes = memo(function Shapes({
  cat,
  name,
}: {
  cat: Cat;
  name?: string;
}) {
  return partOf(cat, name).map((l, i) => <Path key={i} l={l} />);
});

/* The pack does not say which stroke is an eye. Their places do. */
const isEye = ({ b }: Layer) => {
  if (!b) return false;
  const cx = (b[0] + b[2]) / 2,
    cy = (b[1] + b[3]) / 2;
  return (
    cy > 468 &&
    cy < 570 &&
    b[2] - b[0] <= 110 &&
    !(cy >= 515 && cx >= 685 && cx <= 715)
  );
};
export const Face = memo(function Face({ name }: { name: string }) {
  const all = partOf('face', name),
    eyes = all.filter(isEye);
  const at = [623, 741].map((x) => {
    const e = eyes.find((l) => Math.abs((l.b![0] + l.b![2]) / 2 - x) < 46);
    return e ? [(e.b![0] + e.b![2]) / 2, (e.b![1] + e.b![3]) / 2] : [x, 482];
  });
  return (
    <>
      <g>
        {all
          .filter((l) => !isEye(l))
          .map((l, i) => (
            <Path key={i} l={l} />
          ))}
      </g>
      <g className="ptr-pk-eyes">
        {eyes.map((l, i) => (
          <Path key={i} l={l} />
        ))}
      </g>
      <path
        className="ptr-pk-lids"
        d={at.map(([x, y]) => `M${x! - 21} ${y! - 3}q21 17 42 0`).join('')}
      />
    </>
  );
});

const Art = memo(function Art({
  f,
  tone,
  blank,
  level,
}: {
  f: Figure;
  tone: Tone;
  blank?: boolean;
  level?: 'up' | 'down';
}) {
  const id = `pk${useId().replace(/[^\w]/g, '')}`;
  return (
    <svg
      className="ptr-pk-art"
      data-tone={tone}
      data-level={level}
      viewBox="263 135 757 932"
      aria-hidden
      focusable="false"
    >
      {tone === 'full' ? (
        <g className="ptr-pk-top ptr-pk-halo">
          <use href={`#${id}`} />
        </g>
      ) : null}
      <g className="ptr-pk-body" data-part="body">
        <g key={f.body} className="ptr-pk-in-body">
          <Shapes cat="body" name={f.body} />
        </g>
      </g>
      <g className="ptr-pk-top">
        <g data-part="head" id={id}>
          <g key={f.head} className="ptr-pk-in-head">
            <Shapes cat="head" name={f.head} />
          </g>
        </g>
        {blank ? (
          <path className="ptr-pk-plus" d="M690 445v120M630 505h120" />
        ) : tone === 'flat' ? null : (
          <>
            <g className="ptr-pk-face" data-part="face">
              <g key={f.face} className="ptr-pk-in-face">
                <Face name={f.face} />
              </g>
            </g>
            <g className="ptr-pk-near">
              <g data-part="beard">
                <g key={f.beard} className="ptr-pk-in-beard">
                  <Shapes cat="facial-hair" name={f.beard} />
                </g>
              </g>
              <g data-part="glasses">
                <g key={f.glasses} className="ptr-pk-in-glasses">
                  <Shapes cat="accessories" name={f.glasses} />
                </g>
              </g>
            </g>
          </>
        )}
      </g>
    </svg>
  );
});

/** full: here. line: invited, only an outline until they come. flat: gone, a shape without a face. */
export type Tone = 'full' | 'line' | 'flat';
export const hueOf = (f: Figure, g: Grounds) =>
  (g === 'blues' ? BLUES : HUES)[f.ground % HUES.length]!;
export const Peep = memo(function Peep({
  f,
  tone = 'full',
  grounds = 'hues',
  asleep,
  blank,
  live,
  left,
  born,
  children,
  className = '',
}: {
  f: Figure;
  tone?: Tone;
  grounds?: Grounds;
  asleep?: boolean;
  blank?: boolean;
  /** Parts arrive one by one when they are changed. */ live?: boolean;
  /** What is left of their link, 0 to 1. */ left?: number;
  /** Their account was made a moment ago: the drawing runs out into an outline. */ born?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const ready = useParts();
  /* Between outline and drawing the ink rises or falls like a level, over whichever comes first. */
  const [was, setWas] = useState(tone);
  const [turn, setTurn] = useState<'up' | 'down' | null>(born ? 'down' : null);
  if (was !== tone) {
    setWas(tone);
    setTurn(
      tone === 'full'
        ? 'up'
        : was === 'full' && tone === 'line'
          ? 'down'
          : null,
    );
  }
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!turn) return;
    const x = setTimeout(() => setTurn(null), 1150);
    return () => clearTimeout(x);
  }, [turn]);
  const head = useRef(f.head);
  useLayoutEffect(() => {
    if (head.current === f.head) return;
    head.current = f.head;
    if (!live || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const x of box.current?.querySelectorAll('.ptr-pk-top') ?? [])
      x.animate([{ translate: '0 -20px' }, { translate: '0 0' }], {
        duration: 300,
        easing: 'cubic-bezier(0.23,1,0.32,1)',
      });
  }, [f.head, live]);
  return (
    <span
      ref={box}
      className={`ptr-pk ${className}`}
      data-tone={tone}
      data-asleep={asleep || undefined}
      data-live={live || undefined}
      data-turn={turn ?? undefined}
      style={
        {
          '--h': hueOf(f, grounds),
          '--c-skin': SKINS[f.skin % SKINS.length],
          '--c-hair': HAIRS[f.hair % HAIRS.length],
          '--c-wear': WEARS[f.wear % WEARS.length],
        } as CSSProperties
      }
    >
      <span className="ptr-pk-ground" />
      {left === undefined ? null : <Ring left={left} />}
      <span className="ptr-pk-cut">
        <span className="ptr-pk-duck">
          {/* Each drawing keeps its own element, so when the ink has settled nothing is repainted. */}
          {ready && (turn || tone !== 'full') ? (
            <Art key="under" f={f} tone={turn ? 'line' : tone} blank={blank} />
          ) : null}
          {ready && (turn || tone === 'full') ? (
            <Art key="over" f={f} tone="full" level={turn ?? undefined} />
          ) : null}
        </span>
      </span>
      {children}
    </span>
  );
});

/** The hour of their link, around the frame and behind the head. */
function Ring({ left }: { left: number }) {
  const d =
    'M50 1.4H78.4A20.2 20.2 0 0 1 98.6 21.600V78.4A20.2 20.2 0 0 1 78.4 98.6H21.600A20.2 20.2 0 0 1 1.4 78.4V21.600A20.2 20.2 0 0 1 21.600 1.4H50';
  return (
    <svg
      className="ptr-pk-ring"
      viewBox="0 0 100 100"
      aria-hidden
      data-out={left <= 0 || undefined}
      data-wait={(left > 0 && left < 0.001) || undefined}
    >
      <path d={d} />
      <path d={d} pathLength={1} style={{ '--p': left } as CSSProperties} />
    </svg>
  );
}
