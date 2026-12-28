'use client';
/** One week as a disc in two halves. The client sends the top, the coach closes it with the bottom. */
import { memo } from 'react';
import type { Cell } from './model';

export type DiscState =
  | 'answered'
  | 'waiting'
  | 'late'
  | 'missed'
  | 'now'
  | 'ahead'
  | 'unasked'
  | 'ice';
export const Disc = memo(function Disc({
  s,
  size = 14,
  part = 1,
  x,
  y,
}: {
  s: DiscState;
  size?: number;
  part?: number;
  x?: number;
  y?: number;
}) {
  const r = size / 2,
    g = Math.max(0.8, size * 0.045),
    top = `M${-r} ${-g}A${r} ${r} 0 0 1 ${r} ${-g}Z`,
    low = `M${-r} ${g}A${r} ${r} 0 0 0 ${r} ${g}Z`,
    w = Math.max(1.25, size * 0.045);
  /* An outline sits inside its shape, so an open half is as wide as a full one. */
  const q = r - w / 2,
    otop = `M${-q} ${-g - w / 2}A${q} ${q} 0 0 1 ${q} ${-g - w / 2}Z`,
    olow = `M${-q} ${g + w / 2}A${q} ${q} 0 0 0 ${q} ${g + w / 2}Z`;
  const body = (
    <g
      className="disc"
      data-s={s}
      style={{ '--r': `${r}px` } as React.CSSProperties}
    >
      {s === 'ice' ? (
        <>
          <circle r={r * 0.62} className="disc-ice" />
          {size > 11 && (
            <path
              d={`M0 ${-r * 0.36}V${r * 0.36}M${-r * 0.31} ${-r * 0.18}L${r * 0.31} ${r * 0.18}M${-r * 0.31} ${r * 0.18}L${r * 0.31} ${-r * 0.18}`}
              className="disc-flake"
              strokeWidth={Math.max(1, size * 0.05)}
            />
          )}
        </>
      ) : s === 'ahead' || s === 'unasked' ? (
        <circle
          r={Math.max(1.5, r * 0.26)}
          className="disc-dot"
          data-past={s === 'unasked' || undefined}
        />
      ) : s === 'missed' ? (
        <>
          <path
            d={otop}
            className="disc-open"
            strokeWidth={w}
            strokeDasharray={size > 24 ? '5 4' : '2.2 2'}
          />
          <path
            d={olow}
            className="disc-open"
            strokeWidth={w}
            strokeDasharray={size > 24 ? '5 4' : '2.2 2'}
          />
        </>
      ) : s === 'now' ? (
        <>
          <path d={otop} className="disc-open" strokeWidth={w} data-now />
          <clipPath id={`dn${size}${Math.round(part * 100)}`}>
            <rect x={-r} y={-r} width={size * part} height={size} />
          </clipPath>
          <path
            d={top}
            className="disc-top"
            data-now
            clipPath={`url(#dn${size}${Math.round(part * 100)})`}
          />
          <path d={olow} className="disc-open" strokeWidth={w} data-now />
        </>
      ) : (
        <>
          <path d={top} className="disc-top" />
          {s === 'answered' ? (
            <path d={low} className="disc-low" />
          ) : (
            <path d={olow} className="disc-wait" strokeWidth={w * 1.25} />
          )}
        </>
      )}
    </g>
  );
  return x === undefined ? (
    <svg
      width={size}
      height={size}
      viewBox={`${-r} ${-r} ${size} ${size}`}
      aria-hidden
      style={{ overflow: 'visible', flex: 'none' }}
    >
      {body}
    </svg>
  ) : (
    <g transform={`translate(${x} ${y})`}>{body}</g>
  );
});
export const stateOf = (c: Cell): DiscState =>
  c.type === 'ice' ? 'ice' : c.state;
