'use client';

/** The ribbons and threads between two orders. React says what is there; `paint` moves it without rendering again. */
import { memo } from 'react';
import { curve, n, ribbon, side, type Shape } from './shape';

export type Kind = 'full' | 'in' | 'off';
export type Ribbon = {
  id: string;
  kind: Kind;
  /** 0 to 4: its shade, by the place it arrives at. */
  tone: number;
  shape: Shape;
};
export type Thread = { id: string; y0: number | null; y1: number | null };

const PARTS = ['case', 'body', 'core', 'rim'] as const;
type Part = (typeof PARTS)[number] | 'glow' | 'light';
const drawn = (part: Part, s: Shape) => {
  const near = { ...s, to: Math.min(s.to, 100) };
  return part === 'body' || part === 'glow'
    ? ribbon(s)
    : part === 'core'
      ? ribbon(near, 0.36, -0.12)
      : part === 'light'
        ? ribbon(near, 0.62, 0)
        : part === 'rim'
          ? side(near, 1)
          : ribbon(s);
};
export function paint(box: Element, id: string, s: Shape) {
  for (const p of box.querySelectorAll<SVGPathElement>(
    `[data-of="${CSS.escape(id)}"]`,
  ))
    p.setAttribute('d', drawn(p.dataset.part as Part, s));
}

/** Where each shade changes on the way, and how much of it there is. The last one stands where the ribbon ends. */
const STOPS: Record<Kind, readonly (readonly [number, string])[]> = {
  full: [
    [0, '0'],
    [9, 'a'],
    [44, 'b'],
    [82, 'c'],
    [100, 'd'],
    [-1, '0'],
  ],
  in: [
    [48, '0'],
    [66, 'a'],
    [82, 'c'],
    [100, 'd'],
    [-1, '0'],
  ],
  off: [
    [0, '0'],
    [9, 'a'],
    [-1, '0'],
  ],
};
const start = (k: Kind) => (k === 'in' ? 48 : 0),
  end = (k: Kind, to: number) => (k === 'off' ? 46 : to),
  part = (k: Kind, at: number, to: number) =>
    n(((at < 0 ? end(k, to) : at) - start(k)) / (end(k, to) - start(k)));
/** The light under the names reaches further or less far. */
export function reach(box: Element, to: number) {
  for (const g of box.querySelectorAll<SVGLinearGradientElement>(
    '[data-kind="full"], [data-kind="in"]',
  )) {
    const k = g.dataset.kind as Kind;
    g.setAttribute('x2', String(n(to)));
    STOPS[k].forEach(([at], i) =>
      g.children[i]!.setAttribute('offset', String(part(k, at, to))),
    );
  }
}

const Shades = ({ to }: { to: number }) => (
  <defs>
    {(['full', 'in', 'off'] as const).map((k) =>
      [0, 1, 2, 3, 4, 5].map((tone) => (
        <linearGradient
          key={k + tone}
          id={`lb-${k}-${tone}`}
          data-kind={k}
          data-tone={tone}
          gradientUnits="userSpaceOnUse"
          x1={start(k)}
          x2={n(end(k, to))}
          y1="0"
          y2="0"
        >
          {STOPS[k].map(([at, p], i) => (
            <stop key={i} offset={part(k, at, to)} data-p={p} />
          ))}
        </linearGradient>
      )),
    )}
    {(['full', 'in', 'off'] as const).map((k) => (
      <linearGradient
        key={k}
        id={`lb-lit-${k}`}
        gradientUnits="userSpaceOnUse"
        x1={start(k)}
        x2={k === 'off' ? 46 : 100}
        y1="0"
        y2="0"
      >
        <stop offset="0" data-p="lo" />
        <stop offset=".34" data-p="hi" />
        <stop offset=".7" data-p="hi" />
        <stop offset="1" data-p="lo" />
      </linearGradient>
    ))}
  </defs>
);

const Ribbons = ({ list, only }: { list: Ribbon[]; only?: boolean }) =>
  /* Whoever stands higher now passes over the others. */
  [...list]
    .sort((p, q) => q.tone - p.tone)
    .map((r) => (
      <g key={r.id} data-ribbon={r.id} data-only={only || undefined}>
        {PARTS.map((p) => (
          <path
            key={p}
            data-of={r.id}
            data-part={p}
            d={drawn(p, r.shape)}
            vectorEffect="non-scaling-stroke"
            fill={
              p === 'body'
                ? `url(#lb-${r.kind}-${r.tone})`
                : p === 'core'
                  ? `url(#lb-lit-${r.kind})`
                  : 'none'
            }
            stroke={p === 'rim' ? `url(#lb-lit-${r.kind})` : undefined}
          />
        ))}
      </g>
    ));

export const Flow = memo(function Flow({
  height,
  ribbons,
  threads,
  one,
  to,
  lit,
}: {
  height: number;
  ribbons: Ribbon[];
  threads: Thread[];
  /** A client outside the ribbons who is being pointed at or read. */
  one: Ribbon[];
  to: number;
  lit: boolean;
}) {
  const box = {
    viewBox: `0 0 100 ${Math.max(1, height)}`,
    preserveAspectRatio: 'none',
    style: { blockSize: height },
    'aria-hidden': true,
  } as const;
  return (
    <div className="lb-lines" data-lit={lit || undefined}>
      <div className="lb-veil">
        <svg {...box} className="lb-quiet">
          {threads.map((t) => (
            <path
              key={t.id}
              vectorEffect="non-scaling-stroke"
              d={
                t.y0 === null
                  ? curve(t.y1!, t.y1!, 88, 100)
                  : t.y1 === null
                    ? curve(t.y0, t.y0, 0, 12)
                    : curve(t.y0, t.y1)
              }
            />
          ))}
        </svg>
        <svg {...box} className="lb-glow">
          {ribbons.map((r) => (
            <path
              key={r.id}
              data-of={r.id}
              data-part="glow"
              d={drawn('glow', r.shape)}
              fill={`url(#lb-${r.kind}-${r.tone})`}
            />
          ))}
        </svg>
        <svg {...box} className="lb-bands">
          <Shades to={to} />
          <Ribbons list={ribbons} />
        </svg>
        {one.length ? (
          <svg {...box} className="lb-one">
            <Ribbons list={one} only />
          </svg>
        ) : null}
        <svg {...box} className="lb-light">
          {[...ribbons, ...one].map((r) => (
            <path
              key={r.id}
              data-of={r.id}
              data-part="light"
              d={drawn('light', r.shape)}
              fill={`url(#lb-lit-${r.kind})`}
            />
          ))}
        </svg>
      </div>
    </div>
  );
});
