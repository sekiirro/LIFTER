'use client';

/**
 * Where every workspace stands with this month, as one drawing. Each line is a workspace. It ends where the workspace
 * has got to: loose where nothing is prepared, held at a gate where an approval is owed, running on once approved.
 * Workspaces with the leaderboard off are not part of the movement.
 */
import { animate, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef } from 'react';
import type { Copy } from './copy';
import type { Kind } from './model';
import { Num } from './Num';

const H = 96,
  TOP = 12,
  MOST = 44;
type Line = { kind: Kind; ys: number; yl: number; e: number; w: number };
/** Leaves the bundle at `a`, has risen to its own height at `b`, ends at `e`. */
const d = (l: Line) => {
  const b = Math.max(9, l.e - 9),
    a = Math.max(0, b - 17),
    m = (a + b) / 2;
  return `M0,${l.ys}H${a}C${m},${l.ys} ${m},${l.yl} ${b},${l.yl}H${l.e}`;
};
const END: Record<Kind, number> = { open: 21, wait: 46, done: 74, off: 97 };

function linesOf(all: { id: string; kind: Kind }[]) {
  const ORDER = ['open', 'wait', 'done'] as const,
    of = (k: Kind) => all.filter((x) => x.kind === k),
    total = all.filter((x) => x.kind !== 'off').length,
    /* Very many workspaces share a line, in proportion, and nobody disappears. */
    share = Math.max(1, total / MOST),
    drawn = ORDER.map((k) => {
      const mine = of(k);
      return mine.length
        ? mine.slice(0, Math.max(1, Math.round(mine.length / share)))
        : [];
    });
  const count = drawn.flat().length || 1,
    /* The approved ones keep clear of the gate the others are held at. */
    clear = drawn[2]!.length && count > drawn[2]!.length ? 9 : 0,
    step = Math.min(14, (H - TOP - 6 - clear) / count),
    w = Math.max(1.4, step * 0.62),
    lines = new Map<string, Line>();
  let i = 0;
  drawn.forEach((mine, g) =>
    mine.forEach((x, j) => {
      lines.set(x.id, {
        kind: ORDER[g]!,
        ys: TOP + step / 2 + step * i++ + (g === 2 ? clear : 0),
        yl: TOP + step / 2 + step * j,
        e: END[ORDER[g]!],
        w,
      });
    }),
  );
  return { lines, gate: drawn[1]!.length * step };
}

export function Tide({
  all,
  before,
  onGo,
  c,
}: {
  all: { id: string; kind: Kind }[];
  /** How it stood when it was last looked at, so what changed meanwhile can be seen moving. */
  before?: ReadonlyMap<string, Kind>;
  onGo: (k: Kind) => void;
  c: Copy;
}) {
  const box = useRef<HTMLDivElement>(null),
    was = useRef<Map<string, Line> | null>(null),
    still = useReducedMotion();
  const { lines, gate } = linesOf(all);
  const n = (k: Kind) => all.filter((x) => x.kind === k).length,
    then = (k: Kind) =>
      before?.size
        ? all.filter((x) => (before.get(x.id) ?? x.kind) === k).length
        : undefined;
  const key = [...lines].map(([id, l]) => id + l.kind).join();
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const first = !was.current,
      moved =
        first && before?.size
          ? linesOf(
              all.map((x) => ({ id: x.id, kind: before.get(x.id) ?? x.kind })),
            ).lines
          : was.current;
    was.current = lines;
    if (still) return;
    const runs: { stop: () => void }[] = [];
    const pairs = [...lines].flatMap(([id, to]) => {
      const from = moved?.get(id);
      const path = el.querySelector<SVGPathElement>(
        `[data-ws="${CSS.escape(id)}"]`,
      );
      return path && from && d(from) + from.w !== d(to) + to.w
        ? [{ path, from, to }]
        : [];
    });
    if (pairs.length)
      runs.push(
        animate(0, 1, {
          type: 'spring',
          duration: 0.8,
          bounce: 0,
          onUpdate: (t) =>
            pairs.forEach(({ path, from, to }) => {
              const f = (k: 'ys' | 'yl' | 'e' | 'w') =>
                from[k] + (to[k] - from[k]) * t;
              path.setAttribute(
                'd',
                d({ kind: to.kind, ys: f('ys'), yl: f('yl'), e: f('e'), w: 0 }),
              );
              path.style.strokeWidth = String(f('w'));
            }),
        }),
      );
    return () => runs.forEach((r) => r.stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when a workspace moved
  }, [key, still]);
  return (
    <div className="lb-tide" ref={box}>
      <ul>
        {(['open', 'wait', 'done', 'off'] as const).map((k) => (
          <li key={k} data-kind={k} data-none={!n(k) || undefined}>
            <button type="button" disabled={!n(k)} onClick={() => onGo(k)}>
              <b>
                <Num n={n(k)} from={then(k)} />
              </b>
              <span>{c.group[k]}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="lb-tide-in" aria-hidden>
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none">
          <defs>
            {/* Faint until it reaches its own column, so each column shows its own number. */}
            {(
              [
                [
                  'open',
                  21,
                  '0:0 12:2 72:2 72.1:0 77:0 77.1:2 85:2 85.1:0 91:0 91.1:2 96:2 96.1:0 100:0',
                ],
                ['wait', 46, '0:0 8:1 50:1 72:2 100:3'],
                ['done', 74, '0:0 5:1 60:1 72:2 82:2 100:0'],
              ] as const
            ).map(([k, end, stops]) => (
              <linearGradient
                key={k}
                id={`lb-tide-${k}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                x2={end}
                y1="0"
                y2="0"
              >
                {stops.split(' ').map((s) => (
                  <stop
                    key={s}
                    offset={`${s.split(':')[0]}%`}
                    data-s={s.split(':')[1]}
                  />
                ))}
              </linearGradient>
            ))}
          </defs>
          {[...lines].map(([id, l]) => (
            <path
              key={id}
              data-ws={id}
              d={d(l)}
              stroke={`url(#lb-tide-${l.kind})`}
              style={{ strokeWidth: l.w }}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {gate ? (
          <i
            className="lb-gate"
            style={{
              insetBlockStart: `${((TOP - 5) / H) * 100}%`,
              blockSize: `${((gate + 10) / H) * 100}%`,
            }}
          />
        ) : null}
        {n('off') ? <i className="lb-dry" /> : null}
      </div>
    </div>
  );
}
