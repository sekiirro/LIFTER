'use client';

/**
 * One drawing per way of answering. Each is a small picture of the control the client will touch, so a form can be
 * read without reading it. `value` lets the same drawing hold a real answer; without one it shows a typical one.
 */
import { memo, type CSSProperties } from 'react';
import type { KindId } from '../../lib/forms/engine/kinds';

export type Family = 'feel' | 'amount' | 'time' | 'choice' | 'body' | 'words';
export const FAMILY: Readonly<Record<KindId, Family>> = {
  scale: 'feel',
  weight: 'amount',
  measure: 'amount',
  number: 'amount',
  days: 'amount',
  height: 'amount',
  meals: 'amount',
  age: 'amount',
  duration: 'time',
  date: 'time',
  yesNo: 'choice',
  one: 'choice',
  many: 'choice',
  body: 'body',
  photos: 'body',
  short: 'words',
  long: 'words',
  tags: 'words',
  note: 'words',
  profile: 'words',
};
export type GlyphValue = {
  part?: number;
  yes?: boolean;
  count?: number;
  none?: boolean;
};

const arc = (v: number) => {
  const a = Math.PI * (1 - Math.max(0.02, Math.min(0.98, v)));
  return [18 + 12 * Math.cos(a), 24.5 - 12 * Math.sin(a)] as const;
};
const wedge = (v: number) => {
  const t = Math.max(0.03, Math.min(0.97, v)) * 2 * Math.PI;
  return `M18 18V5A13 13 0 ${t > Math.PI ? 1 : 0} 1 ${(18 + 13 * Math.sin(t)).toFixed(2)} ${(18 - 13 * Math.cos(t)).toFixed(2)}z`;
};
const round = {
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  fill: 'none',
} as const;

function Drawing({ kind, v }: { kind: KindId; v: GlyphValue }) {
  switch (kind) {
    case 'yesNo': {
      const yes = v.yes ?? true;
      return (
        <>
          <g className="fr-g-no">
            <circle
              cx="23.5"
              cy="18"
              r="9.5"
              className={yes ? 'fr-w' : 'fr-s'}
            />
            <path
              d="M20.6 15.1l5.8 5.8M26.4 15.1l-5.800 5.800"
              {...round}
              className={yes ? 'fr-sl' : 'fr-kl'}
              strokeWidth={yes ? 2 : 2.4}
              opacity={yes ? 0.55 : 1}
            />
          </g>
          <g className="fr-g-yes">
            <circle
              cx="12.500"
              cy="18"
              r="9.500"
              className={yes ? 'fr-s' : 'fr-w'}
            />
            <path
              d="M8.400 18.200l2.900 2.900 5.300-5.800"
              {...round}
              className={yes ? 'fr-kl' : 'fr-sl'}
              strokeWidth={yes ? 2.4 : 2}
              opacity={yes ? 1 : 0.55}
            />
          </g>
        </>
      );
    }
    case 'scale': {
      const p = v.part ?? 0.68;
      const [x, y] = arc(p);
      return (
        <>
          <path
            d="M6 24.500a12 12 0 0 1 24 0"
            {...round}
            className="fr-wl"
            strokeWidth="5.600"
          />
          <path
            d="M6 24.500a12 12 0 0 1 24 0"
            {...round}
            className="fr-sl fr-g-arc"
            strokeWidth="5.600"
            pathLength={100}
            strokeDasharray={`${p * 100} 200`}
          />
          <g className="fr-g-knob">
            <circle
              cx={x}
              cy={y}
              r="4.600"
              className="fr-kf fr-sl"
              strokeWidth="2.600"
            />
          </g>
        </>
      );
    }
    case 'one':
      return (
        <>
          {[6.5, 14.8, 23.1].map((y, i) => (
            <rect
              key={y}
              x="5"
              y={y}
              width="26"
              height="6.400"
              rx="3.200"
              className="fr-w"
              style={{ '--i': i } as CSSProperties}
            />
          ))}
          <g className="fr-g-bar">
            <rect
              x="5"
              y="14.800"
              width="26"
              height="6.400"
              rx="3.200"
              className="fr-s"
            />
            <circle cx="27.600" cy="18" r="1.700" className="fr-k" />
          </g>
        </>
      );
    case 'many':
      return (
        <>
          {[
            [5, 5.5, 1],
            [19.4, 5.5, 0],
            [5, 19.9, 0],
            [19.4, 19.9, 1],
          ].map(([x, y, on], i) => (
            <g
              key={i}
              className={on ? 'fr-g-tick' : undefined}
              style={{ '--i': i } as CSSProperties}
            >
              <rect
                x={x}
                y={y}
                width="11.600"
                height="11.600"
                rx="4"
                className={on ? 'fr-s' : 'fr-w'}
              />
              {on ? (
                <path
                  d={`M${x! + 3} ${y! + 5.9}l2.100 2.100 3.600-4`}
                  {...round}
                  className="fr-kl"
                  strokeWidth="2"
                />
              ) : null}
            </g>
          ))}
        </>
      );
    case 'short':
      return (
        <>
          <rect x="4" y="11" width="28" height="14" rx="7" className="fr-w" />
          <path
            d="M19 18h7.500"
            {...round}
            className="fr-sl fr-g-word"
            strokeWidth="3"
          />
          <path
            d="M14.200 8.400v19.200"
            {...round}
            className="fr-sl fr-g-caret"
            strokeWidth="2.600"
          />
        </>
      );
    case 'long':
      return (
        <>
          <path
            d="M6 13a7 7 0 0 1 7-7h10a7 7 0 0 1 7 7v6a7 7 0 0 1-7 7h-1.200l.6 4.600-6.100-4.600H13a7 7 0 0 1-7-7z"
            className="fr-w"
          />
          <path
            d="M12.200 12.700h12.200"
            {...round}
            className="fr-sl fr-g-word"
            strokeWidth="3"
          />
          <path
            d="M12.200 18.900h7.600"
            {...round}
            className="fr-sl fr-g-word fr-g-word-2"
            strokeWidth="3"
          />
        </>
      );
    case 'weight': {
      const turn = ((v.part ?? 0.62) - 0.5) * 90;
      return (
        <>
          <rect
            x="5"
            y="5.500"
            width="26"
            height="25.500"
            rx="8"
            className="fr-w"
          />
          <path
            d="M9.700 15.700a8.900 8.900 0 0 1 16.600 0l-3 1.900a1.500 1.500 0 0 1-1.700-.1 7 7 0 0 0-7.200 0 1.500 1.500 0 0 1-1.700.1z"
            className="fr-s"
          />
          <g
            className="fr-g-needle"
            style={{ '--turn': `${turn}deg` } as CSSProperties}
          >
            <path
              d="M18 15.600v-3.700"
              {...round}
              className="fr-kl"
              strokeWidth="1.900"
            />
          </g>
        </>
      );
    }
    case 'measure':
      return (
        <>
          <g className="fr-g-tape">
            <path
              d="M14.800 19.200H31a1.200 1.200 0 0 1 1.200 1.200v5a1.200 1.200 0 0 1-1.200 1.200H14.800z"
              className="fr-w"
            />
            <path
              d="M22 26.200v-2.600M26 26.200v-3.800M30 26.200v-2.600"
              {...round}
              className="fr-sl"
              strokeWidth="1.600"
            />
          </g>
          <circle cx="14.300" cy="16" r="10.600" className="fr-s" />
          <circle cx="14.300" cy="16" r="4" className="fr-k" />
        </>
      );
    case 'number':
    case 'age':
      return (
        <>
          <rect
            x="4.500"
            y="7"
            width="12.500"
            height="22"
            rx="4.500"
            className="fr-w"
          />
          <rect
            x="19"
            y="7"
            width="12.500"
            height="22"
            rx="4.500"
            className="fr-s"
          />
          <path
            d="M9.300 14.600l2.200-1.600v10"
            {...round}
            className="fr-sl"
            strokeWidth="2.300"
          />
          <g className="fr-g-digit">
            <path
              d="M22.900 14.700a2.500 2.500 0 1 1 4.500 1.700L22.900 23h5"
              {...round}
              className="fr-kl"
              strokeWidth="2.300"
            />
          </g>
        </>
      );
    case 'days':
    case 'meals': {
      const n = Math.min(9, v.count ?? 4);
      return (
        <>
          {Array.from({ length: 9 }, (_, i) => (
            <circle
              key={i}
              cx={9 + (i % 3) * 9}
              cy={9 + Math.floor(i / 3) * 9}
              r="3.400"
              className={i < n ? 'fr-s fr-g-dot' : 'fr-w'}
              style={{ '--i': i } as CSSProperties}
            />
          ))}
        </>
      );
    }
    case 'duration':
      return (
        <>
          <circle cx="18" cy="18" r="13" className="fr-w" />
          <path d={wedge(v.part ?? 0.33)} className="fr-s fr-g-wedge" />
          <circle cx="18" cy="18" r="2.200" className="fr-k" />
        </>
      );
    case 'height': {
      const y = 27 - (v.part ?? 0.72) * 20;
      return (
        <>
          <rect
            x="19.500"
            y="4.500"
            width="11.500"
            height="27"
            rx="4"
            className="fr-w"
          />
          <path
            d="M31 10.500h-4M31 15.500h-2.600M31 20.500h-4M31 25.500h-2.600"
            {...round}
            className="fr-sl"
            strokeWidth="1.700"
            opacity=".55"
          />
          <g className="fr-g-mark">
            <path
              d={`M5 ${y}h15.500`}
              {...round}
              className="fr-sl"
              strokeWidth="3"
            />
            <circle
              cx="21.500"
              cy={y}
              r="3.200"
              className="fr-kf fr-sl"
              strokeWidth="2.200"
            />
          </g>
        </>
      );
    }
    case 'date':
      return (
        <>
          <rect
            x="5.500"
            y="6"
            width="25"
            height="25"
            rx="7"
            className="fr-w"
          />
          <path
            d="M5.500 13a7 7 0 0 1 7-7h11a7 7 0 0 1 7 7v1.200h-25z"
            className="fr-s"
          />
          <rect
            x="18.700"
            y="18.700"
            width="7.300"
            height="7.300"
            rx="2.500"
            className="fr-s fr-g-day"
          />
        </>
      );
    case 'body':
      return (
        <>
          <circle cx="18" cy="7.400" r="3.900" className="fr-w" />
          <path
            d="M12.300 12.700h11.400a4 4 0 0 1 4 4v5.500a1.700 1.700 0 0 1-3.400 0v-4h-.6v11.700a2.100 2.100 0 0 1-4.200 0V24h-3v5.900a2.100 2.100 0 0 1-4.200 0V18.200h-.6v4a1.700 1.700 0 0 1-3.400 0v-5.500a4 4 0 0 1 4-4z"
            className="fr-w"
          />
          <circle
            cx="22"
            cy="17.200"
            r="6.200"
            className="fr-s fr-g-halo"
            opacity=".28"
          />
          <circle cx="22" cy="17.200" r="3.300" className="fr-s" />
        </>
      );
    case 'photos':
      return (
        <>
          <rect
            x="11.500"
            y="4.500"
            width="19"
            height="19"
            rx="5.500"
            className="fr-w fr-g-back"
            transform="rotate(9 21 14)"
          />
          <rect
            x="5"
            y="10.500"
            width="21"
            height="20"
            rx="5.500"
            className="fr-s"
          />
          <circle cx="11.300" cy="16.600" r="2.100" className="fr-k" />
          <path
            d="M7.800 27.300l5-5.100 3 2.800 3.700-4.300 4 6"
            {...round}
            className="fr-kl"
            strokeWidth="2.100"
          />
        </>
      );
    case 'tags':
      return (
        <>
          <g className="fr-g-chip">
            <rect
              x="4.500"
              y="7"
              width="17"
              height="9.600"
              rx="4.800"
              className="fr-s"
            />
            <path
              d="M8.700 11.800h8.600"
              {...round}
              className="fr-kl"
              strokeWidth="2"
            />
          </g>
          <rect
            x="23"
            y="7"
            width="8.500"
            height="9.600"
            rx="4.250"
            className="fr-w"
          />
          <rect
            x="4.500"
            y="19.400"
            width="9.500"
            height="9.600"
            rx="4.750"
            className="fr-w"
          />
          <g className="fr-g-chip fr-g-chip-2">
            <rect
              x="15.500"
              y="19.400"
              width="16"
              height="9.600"
              rx="4.800"
              className="fr-s"
            />
            <path
              d="M19.700 24.200h7.600"
              {...round}
              className="fr-kl"
              strokeWidth="2"
            />
          </g>
        </>
      );
    case 'note':
      return (
        <>
          <rect
            x="5"
            y="5"
            width="26"
            height="26"
            rx="8.500"
            className="fr-w"
          />
          <path
            d="M11.500 13h13M11.500 18.300h13M11.500 23.600h7"
            {...round}
            className="fr-sl"
            strokeWidth="2.600"
          />
        </>
      );
    case 'profile':
      return (
        <>
          <circle cx="18" cy="18" r="13" className="fr-w" />
          <circle cx="18" cy="14.600" r="4.200" className="fr-s" />
          <path
            d="M10.600 25.400a7.500 7.500 0 0 1 14.800 0A13 13 0 0 1 18 28a13 13 0 0 1-7.400-2.600z"
            className="fr-s"
          />
        </>
      );
  }
}
const EMPTY: GlyphValue = {};
export const Glyph = memo(function Glyph({
  kind,
  size = 32,
  value = EMPTY,
  className = '',
  style,
}: {
  kind: KindId;
  size?: number;
  value?: GlyphValue;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`fr-gl ${className}`}
      data-k={kind}
      data-f={FAMILY[kind]}
      data-none={value.none || undefined}
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden
      style={style}
    >
      <Drawing kind={kind} v={value} />
    </svg>
  );
});

/** Gradients the drawings share. Mounted once; the colours follow the theme. */
export function GlyphPaint() {
  return (
    <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
      <defs>
        {(['feel', 'amount', 'time', 'choice', 'body', 'words'] as const).map(
          (f) => (
            <linearGradient
              key={f}
              id={`fg-${f}`}
              gradientUnits="userSpaceOnUse"
              x1="8"
              y1="4"
              x2="24"
              y2="33"
            >
              <stop offset="0" style={{ stopColor: `var(--${f}-2)` }} />
              <stop offset="1" style={{ stopColor: `var(--${f})` }} />
            </linearGradient>
          ),
        )}
      </defs>
    </svg>
  );
}

/** The page's own icon: a form being written, one word already lit. */
export function StudioTile() {
  return (
    <span className="fr-tile" aria-hidden>
      <svg width="34" height="34" viewBox="0 0 36 36">
        <path
          d="M7 9.500A5.500 5.500 0 0 1 12.500 4h11A5.500 5.500 0 0 1 29 9.500v17a5.500 5.500 0 0 1-5.500 5.500h-11A5.500 5.500 0 0 1 7 26.500z"
          fill="currentColor"
          opacity=".26"
        />
        <path
          d="M12 11.300h5.500M12 24.700h7.500"
          stroke="currentColor"
          strokeWidth="2.700"
          strokeLinecap="round"
          opacity=".75"
        />
        <rect
          x="10"
          y="14.300"
          width="21"
          height="7.400"
          rx="3.700"
          fill="currentColor"
        />
        <circle
          className="fr-tile-knob"
          cx="26.600"
          cy="18"
          r="2.100"
          fill="var(--deep)"
        />
      </svg>
    </span>
  );
}
