/** Small drawings that carry a real value: how much LIFTER keeps, how far each sheet reaches. */
import { css } from './ui';

/** Three sheets on their hems. They take the shape of whatever the light shows now. */
export function Sign({ v }: { v: readonly number[] }) {
  return (
    <span className="wx-sign dl-sign" aria-hidden>
      <svg viewBox="0 0 56 56">
        <defs>
          <linearGradient id="dl-sign-a" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity=".95" />
            <stop offset=".22" stopColor="#fff" stopOpacity=".62" />
            <stop offset="1" stopColor="#fff" stopOpacity=".06" />
          </linearGradient>
        </defs>
        {[0, 1, 2].map((i) => (
          <g key={i} style={css({ '--v': 0.42 + 0.58 * (v[i] ?? 0) })}>
            <path
              d={`M12 ${21.5 + i * 10}h27c-1.600-5.400-5.600-8.600-11.500-9.400H12z`}
              fill="url(#dl-sign-a)"
            />
          </g>
        ))}
      </svg>
    </span>
  );
}
export function Pie({ v, size = 18 }: { v: number; size?: number }) {
  const r = 4;
  const c = 2 * Math.PI * r;
  return (
    <svg
      className="dl-pie"
      width={size}
      height={size}
      viewBox="0 0 18 18"
      aria-hidden
    >
      <circle cx="9" cy="9" r="8" />
      <circle
        cx="9"
        cy="9"
        r={r}
        strokeWidth={r * 2}
        strokeDasharray={`${Math.max(v ? 0.035 : 0, Math.min(1, v)) * c} ${c}`}
        transform="rotate(-90 9 9)"
      />
    </svg>
  );
}
