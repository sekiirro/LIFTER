'use client';

import { useEffect, useRef, useState } from 'react';
import { amountText } from '../inbox/format';
import { hue, initials, reducedMotion } from './model';
import { SPRITE } from './sprite';

export function Sprite() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute' }}
      aria-hidden="true"
    >
      <defs dangerouslySetInnerHTML={{ __html: SPRITE }} />
    </svg>
  );
}
export function Icon({ n, c = '' }: { n: string; c?: string }) {
  return (
    <svg className={`i ${c}`} aria-hidden="true">
      <use href={`#ra-i-${n}`} />
    </svg>
  );
}
export function Avatar({ name, lg }: { name: string; lg?: boolean }) {
  return (
    <span
      className={`av${lg ? ' lg' : ''}`}
      style={{ '--h': hue(name) } as React.CSSProperties}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
export function Money({
  minor,
  currency,
}: {
  minor: string;
  currency: string;
}) {
  return (
    <bdi className="money" dir="ltr">
      <span className="mv tnum">{amountText(minor)}</span>{' '}
      <span className="mc">{currency}</span>
    </bdi>
  );
}
/** Number tween for counts and totals (values are server-confirmed). */
export function Tween({
  value,
  fmt,
  ms = 420,
}: {
  value: number;
  fmt: (n: number) => string;
  ms?: number;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value) return;
    const instant = reducedMotion();
    const t0 = performance.now();
    let id = 0;
    const step = (now: number) => {
      const p = instant ? 1 : Math.min(1, Math.max(0, (now - t0) / ms));
      setShown(p === 1 ? value : start + (value - start) * (1 - (1 - p) ** 3));
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value, ms]);
  return <>{fmt(Math.round(shown))}</>;
}
export function Art({ kind }: { kind: 'done' | 'err' | 'find' | 'empty' }) {
  return (
    <svg className="art" viewBox="0 0 120 84" aria-hidden="true">
      {kind === 'done' && (
        <>
          <rect x="22" y="16" width="76" height="52" rx="12" className="a1" />
          <path d="M45 43l10 9 20-21" className="a2" />
        </>
      )}
      {kind === 'err' && (
        <>
          <rect x="22" y="16" width="76" height="52" rx="12" className="a1" />
          <path d="M60 31v15M60 54v.5" className="a3" />
        </>
      )}
      {kind === 'find' && (
        <>
          <circle cx="54" cy="40" r="19" className="a1" />
          <path d="M68 54l14 14" className="a2" />
        </>
      )}
      {kind === 'empty' && (
        <>
          <rect x="18" y="22" width="84" height="16" rx="8" className="a1" />
          <rect x="18" y="46" width="62" height="16" rx="8" className="a1 o" />
          <circle cx="30" cy="30" r="4" className="a4" />
        </>
      )}
    </svg>
  );
}
