/** The drawings of a link's life. One hand drew them and Approvals' journey: thin ink over quiet fills, dots for
    shade, everything leaning the same way, one colour. */
import { useId, type CSSProperties } from 'react';

export type Scene =
  | 'created'
  | 'opened'
  | 'registered'
  | 'waiting'
  | 'approved'
  | 'rejected'
  | 'expired';
type Mark = {
  d: string;
  /** Its turn while the drawing is made. */
  g: number;
  /** `w` hides what is behind, `t` is the colour, `f` a finer line, `dots` a shade. */
  k?: 'w' | 't' | 'f' | 'dots';
};
const LEAN = 'skewY(-7)';
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
const ring = (x: number, y: number, r: number) =>
  `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;
const g = (n: number) => ({ '--g': n }) as CSSProperties;
const SEAL = (() => {
  const n = 14;
  const at = (r: number, i: number) => {
    const a = (i / (n * 2)) * Math.PI * 2;
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  let d = `M${at(13.6, 0)}`;
  for (let i = 0; i < n; i++)
    d += `Q${at(17.4, i * 2 + 1)} ${at(13.6, i * 2 + 2)}`;
  return `${d}Z`;
})();
const PAGE =
  'M7 0h32l11 11v43a7 7 0 0 1-7 7h-36a7 7 0 0 1-7-7v-47a7 7 0 0 1 7-7z';

export function Art({
  scene,
  ghost,
  letter = '',
}: {
  scene: Scene;
  /** Not yet: the same drawing in one quiet tone. */
  ghost?: boolean;
  letter?: string;
}) {
  const dots = `${useId()}d`;
  const lines = (list: Mark[]) =>
    list.map((m, i) =>
      m.k === 'dots' ? (
        ghost ? null : (
          <path
            key={i}
            className="rs-dots"
            d={m.d}
            fill={`url(#${dots})`}
            style={g(m.g)}
          />
        )
      ) : m.k === 'w' || m.k === 't' ? (
        <path key={i} className={`rs-${m.k}`} d={m.d} style={g(m.g)} />
      ) : (
        <path
          key={i}
          className={m.k === 'f' ? 'rs-l rs-f' : 'rs-l'}
          d={m.d}
          pathLength={1}
          style={g(m.g)}
        />
      ),
    );
  const solid = (d: string, at: number, k: 'w' | 't' = 'w'): Mark[] => [
    { d, g: at, k: 'w' },
    ...(k === 't' ? [{ d, g: at, k } as Mark] : []),
    { d, g: at },
  ];
  const seal = (kind: 'yes' | 'no' | 'empty') => (
    <g transform="translate(76 54)">
      <g className="rs-seal" data-kind={kind}>
        <path className="rs-w" d={SEAL} style={g(5)} />
        <path className="rs-t" d={SEAL} style={g(5)} />
        <path className="rs-l" d={SEAL} pathLength={1} style={g(5)} />
        {kind === 'empty' ? (
          /* A clock face where the check will go. */
          <path
            className="rs-l rs-hand"
            d="M0 -6V0L4.2 2.8"
            pathLength={1}
            style={g(8)}
          />
        ) : (
          <path
            className="rs-l rs-sign"
            d={
              kind === 'yes'
                ? 'M-5.8 .6l3.9 3.9 7.6-8.6'
                : 'M-4.4 -4.4l8.8 8.8M4.4 -4.4l-8.8 8.8'
            }
            pathLength={1}
            style={g(8)}
          />
        )}
      </g>
    </g>
  );
  const page = (
    <g transform={`translate(16 13) ${LEAN}`}>
      {lines([
        ...solid(PAGE, 0),
        { d: 'M39 0v6a5 5 0 0 0 5 5h6', g: 1, k: 'f' },
        { d: 'M9 15h22M9 23h32M9 31h27', g: 2, k: 'f' },
        { d: 'M9 48c4-9 7-9 7-3s4 4 7 0 4 2 8 1', g: 4 },
      ])}
    </g>
  );
  return (
    <svg
      viewBox="0 0 96 84"
      width="96"
      height="84"
      data-scene={scene}
      data-ghost={ghost || undefined}
      aria-hidden
    >
      <defs>
        <pattern
          id={dots}
          width="3.6"
          height="3.6"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1.8" cy="1.8" r="0.65" fill="currentColor" />
        </pattern>
      </defs>
      {scene === 'created' ? (
        <>
          {/* The offer, and in front of it the address that carries it. */}
          <g transform={`translate(30 12) ${LEAN}`}>
            {lines([
              { d: box(0, 0, 50, 56, 7), g: 0, k: 'w' },
              { d: box(0, 0, 50, 14, 6), g: 0, k: 'dots' },
              { d: box(0, 0, 50, 56, 7), g: 0 },
              { d: 'M0 14h50', g: 1, k: 'f' },
              { d: 'M9 23h24M9 31h31', g: 2, k: 'f' },
            ])}
          </g>
          <g transform={`translate(5 51) ${LEAN}`}>
            <g className="rs-land">
              {lines([
                ...solid(box(0, 0, 76, 22, 11), 3, 't'),
                /* Two links of a chain. */
                {
                  d: 'M16.4 8.2h-2.2a3.3 3.3 0 0 0 0 6.6h2.2M19.4 8.2h2.2a3.3 3.3 0 0 1 0 6.6h-2.2M15.6 11.5h4.6',
                  g: 5,
                },
              ])}
              {[34, 42, 50, 58].map((x, i) => (
                <circle
                  key={x}
                  className="rs-dot"
                  cx={x}
                  cy="11"
                  r="1.9"
                  style={g(7 + i * 1.6)}
                />
              ))}
            </g>
          </g>
        </>
      ) : scene === 'opened' ? (
        <>
          {/* The registration page on the client's phone, and the first touch. */}
          <g transform={`translate(27 11) ${LEAN}`}>
            {lines([
              ...solid(box(0, 0, 42, 68, 9), 0),
              { d: 'M16 5.5h10', g: 1, k: 'f' },
              { d: box(6, 11, 30, 17, 4), g: 1, k: 'dots' },
              { d: box(6, 11, 30, 17, 4), g: 1, k: 'f' },
              { d: 'M7 35h22M7 42h28', g: 2, k: 'f' },
              ...solid(box(6, 50, 30, 10, 5), 3, 't'),
            ])}
          </g>
          <g transform="translate(56 60)">
            {[7, 12].map((r, i) => (
              <circle key={r} className="rs-tap" r={r} style={g(6 + i * 2)} />
            ))}
            <g className="rs-land">
              {lines([...solid('M0 0l5.2 15.4 3.5-6.3 6.7-2.7z', 5)])}
            </g>
          </g>
        </>
      ) : scene === 'registered' ? (
        <>
          {/* The form, filled in and signed by a person. */}
          <g transform={`translate(8 20) ${LEAN}`}>
            {lines([
              { d: box(6, -7, 66, 46, 7), g: 0, k: 'w' },
              { d: box(6, -7, 66, 46, 7), g: 0, k: 'dots' },
              { d: box(6, -7, 66, 46, 7), g: 0, k: 'f' },
              ...solid(box(0, 0, 68, 48, 7), 1),
              ...solid(ring(17, 18, 9.5), 3, 't'),
              { d: 'M34 13h24M34 21h17', g: 4, k: 'f' },
              { d: 'M9 39c4-7 6-6 6-2s4 3 6 0 4 1 7 1 6-3 9-1', g: 6 },
            ])}
            {ghost ? null : (
              <text x="17" y="22.4" textAnchor="middle" style={g(5)}>
                {letter}
              </text>
            )}
          </g>
          <g transform="translate(58 60) rotate(-52)">
            <g className="rs-land">
              {lines([
                ...solid('M0 0l8-4h25a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-25z', 5),
                { d: 'M8-4v8M29-4v8', g: 6, k: 'f' },
              ])}
            </g>
          </g>
        </>
      ) : scene === 'expired' ? (
        <>
          {/* The day has run through. */}
          <g transform={`translate(30 8) ${LEAN}`}>
            {lines([
              {
                d: 'M5 6c0 15 13 18 13 27s-13 12-13 27h30c0-15-13-18-13-27s13-12 13-27z',
                g: 0,
                k: 'w',
              },
              { d: 'M8 60c0-9 6-12 12-12s12 3 12 12z', g: 5, k: 't' },
              { d: 'M8 60c0-9 6-12 12-12s12 3 12 12', g: 5, k: 'dots' },
              {
                d: 'M8.6 58c1-7 6-10 11.4-10s10.400 3 11.400 10',
                g: 5,
                k: 'f',
              },
              { d: 'M5 6c0 15 13 18 13 27s-13 12-13 27', g: 1 },
              { d: 'M35 6c0 15-13 18-13 27s13 12 13 27', g: 1 },
              ...solid(box(0, 0, 40, 7, 3), 2),
              ...solid(box(0, 59, 40, 7, 3), 3),
            ])}
          </g>
        </>
      ) : (
        <>
          {page}
          {seal(
            scene === 'approved'
              ? 'yes'
              : scene === 'rejected'
                ? 'no'
                : 'empty',
          )}
        </>
      )}
    </svg>
  );
}
