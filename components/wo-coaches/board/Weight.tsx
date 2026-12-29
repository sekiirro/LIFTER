'use client';

/** TRIAL ONLY. A month of invented measurements: one dot per real weigh-in, a line only between neighbours that are close. */
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { WEIGHTS } from '../data';
import { useDesk } from '../kit';
import { monthName } from '../words';

const PAD = 26;
const END = 54;
/** More days than this between two weigh-ins is a hole, and a hole is not a line. */
const HOLE = 7;
export function Weight({ name, month }: { name: string; month: string }) {
  const { t, l, ar } = useDesk();
  /* Drawn for the room it has, so its letters keep their size. */
  const phone = matchMedia('(max-width: 767px)').matches;
  const [W, H] = phone ? [350, 250] : [640, 300];
  const all = WEIGHTS[name] ?? [];
  const [at, setAt] = useState(all.length - 1);
  if (!all.length) return <p className="wt-none">{t.noWeight}</p>;
  const kg = all.map((p) => p[1]);
  const lo = Math.floor(Math.min(...kg) - 0.5);
  const hi = Math.ceil(Math.max(...kg) + 0.5);
  /* Time runs left to right in both languages, as in every chart of the house. */
  const x = (day: number) => PAD + ((day - 1) / 29) * (W - PAD - END);
  const y = (v: number) => H - 40 - ((v - lo) / (hi - lo)) * (H - 80);
  const one = all[Math.max(0, at)]!;
  const near = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setAt(
      all.reduce(
        (best, p, i) =>
          Math.abs(x(p[0]) - px) < Math.abs(x(all[best]![0]) - px) ? i : best,
        0,
      ),
    );
  };
  const keys = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(all.length - 1, i + by)));
  };
  const parts = all
    .slice(1)
    .map((p, i) => ({ a: all[i]!, b: p, hole: p[0] - all[i]![0] > HOLE }));
  const say = (p: [number, number]) => `${p[0]} ${monthName(month, l)}`;
  return (
    <div className="wt">
      <p className="wt-now">
        <strong className="ec-num">
          <bdi dir="ltr">{one[1].toFixed(1)}</bdi>{' '}
          <small>{ar ? 'كجم' : 'kg'}</small>
        </strong>
        <span className="ec-num">{say(one)}</span>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        direction="ltr"
        role="slider"
        tabIndex={0}
        aria-label={t.weight}
        aria-valuemin={0}
        aria-valuemax={all.length - 1}
        aria-valuenow={at}
        aria-valuetext={`${one[1].toFixed(1)}، ${say(one)}`}
        onPointerMove={near}
        onPointerDown={near}
        onKeyDown={keys}
      >
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <path d={`M${PAD} ${y(v)}H${W - END}`} className="wt-line" />
            <text x={W - END + 14} y={y(v) + 5}>
              {Number.isInteger(v) ? v : v.toFixed(1)}
            </text>
          </g>
        ))}
        {parts.map((p) =>
          p.hole ? (
            <g key={p.b[0]}>
              <rect
                x={x(p.a[0]) + 10}
                y={34}
                width={x(p.b[0]) - x(p.a[0]) - 20}
                height={H - 74}
                rx={10}
                className="wt-hole"
              />
              <text
                x={(x(p.a[0]) + x(p.b[0])) / 2}
                y={H / 2}
                textAnchor="middle"
                direction={ar ? 'rtl' : 'ltr'}
              >
                {t.gap}
              </text>
            </g>
          ) : (
            <path
              key={p.b[0]}
              d={`M${x(p.a[0])} ${y(p.a[1])}L${x(p.b[0])} ${y(p.b[1])}`}
              className="wt-path"
              pathLength={1}
            />
          ),
        )}
        <path d={`M${x(one[0])} 20V${H - 36}`} className="wt-cut" />
        {all.map((p, i) => (
          <circle
            key={p[0]}
            cx={x(p[0])}
            cy={y(p[1])}
            r={i === at ? 9 : 5.5}
            data-on={i === at || undefined}
          />
        ))}
        {[1, 10, 20, 30].map((day) => (
          <text key={day} x={x(day)} y={H - 8} textAnchor="middle">
            {day}
          </text>
        ))}
      </svg>
      {all.length === 1 ? <p>{t.oneWeight}</p> : null}
    </div>
  );
}
