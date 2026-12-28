'use client';

/**
 * Light, dark, or whatever the device does: three small LIFTERs standing in one scene. The scene goes from day to night
 * along a diagonal, and "Same as device" stands exactly where one turns into the other. Riptide is only used here.
 */
import { Check } from 'lucide-react';
import { useId, useRef } from 'react';
import type { ThemePreference } from '../../../lib/design/preferences';
import type { SettingsWords } from './words';

export const ORDER = ['light', 'system', 'dark'] as const;

function Flow() {
  const id = useId();
  const soft = `${id}s`;
  const wide = `${id}w`;
  return (
    <svg
      className="ps-flow"
      viewBox="0 0 900 260"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0.22">
          <stop offset="0" stopColor="var(--rt-ice)" />
          <stop offset="0.24" stopColor="var(--rt-ice)" />
          <stop offset="0.43" stopColor="var(--rt-sky)" />
          <stop offset="0.56" stopColor="var(--rt-blue)" />
          <stop offset="0.69" stopColor="var(--rt-deep)" />
          <stop offset="0.88" stopColor="var(--rt-ink)" />
          <stop offset="1" stopColor="var(--rt-ink)" />
        </linearGradient>
        <filter id={soft} x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id={wide} x="-40%" y="-80%" width="180%" height="260%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
      </defs>
      <rect width="900" height="260" fill={`url(#${id}b)`} />
      <g filter={`url(#${wide})`}>
        <path
          d="M-40 250C130 210 210 70 420 -30L520 -40C330 90 250 250 60 320Z"
          fill="var(--rt-sky)"
          opacity="0.5"
        />
        <path
          d="M300 300C430 190 520 90 700 -20L760 -20C640 90 560 210 470 310Z"
          fill="var(--rt-sky)"
          opacity="0.75"
        />
        <path
          d="M560 300C680 210 780 110 960 40V120C830 170 740 240 680 320Z"
          fill="var(--rt-deep)"
          opacity="0.8"
        />
      </g>
      <g filter={`url(#${soft})`}>
        <path
          d="M250 290C360 200 450 90 600 -30H628C500 90 410 200 318 290Z"
          fill="var(--rt-ice)"
          opacity="0.85"
        />
        <path
          d="M-30 120C90 100 170 30 250 -30H300C210 50 110 140 -30 170Z"
          fill="white"
          opacity="0.6"
        />
        <path
          d="M640 280C740 190 830 130 930 100V116C840 150 760 210 690 290Z"
          fill="var(--rt-blue)"
          opacity="0.55"
        />
      </g>
    </svg>
  );
}

/** The shell as it is, too small to read and just large enough to recognise. */
function Tiny({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <span className="ps-tiny" data-scope-theme={theme}>
      <span className="ps-tiny-menu">
        <i />
        <b />
        <b data-on="" />
        <b />
        <b />
        <b />
      </span>
      <span className="ps-tiny-page">
        <span>
          <i />
          <b />
        </span>
        <span className="ps-tiny-card">
          <b />
          <b />
          <b />
        </span>
      </span>
    </span>
  );
}

export function Daylight({
  value,
  device,
  w,
  onPick,
}: {
  value: ThemePreference;
  /** What the device is asking for right now. */
  device: 'light' | 'dark';
  w: SettingsWords;
  onPick: (v: ThemePreference, from: HTMLElement | null) => void;
}) {
  const box = useRef<HTMLFieldSetElement>(null);
  return (
    <fieldset className="ps-day" ref={box}>
      <legend>{w.light}</legend>
      <div className="ps-scene">
        <Flow />
        {ORDER.map((id) => (
          <label key={id} data-id={id}>
            <input
              type="radio"
              name="ps-theme"
              value={id}
              checked={value === id}
              onChange={(e) =>
                onPick(id, e.currentTarget.closest('label') as HTMLElement)
              }
            />
            <span className="ps-window">
              {id === 'dark' ? null : <Tiny theme="light" />}
              {id === 'light' ? null : <Tiny theme="dark" />}
            </span>
            <span className="ps-day-name">
              <i aria-hidden>
                <Check size={12} strokeWidth={3.5} />
              </i>
              <span>
                <b>{w.modes[id]}</b>
                {id === 'system' ? <small>{w.now[device]}</small> : null}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
