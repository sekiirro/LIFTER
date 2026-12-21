'use client';

/**
 * Genuine odometer counter extracted from 21st.dev Approval Card by @shehryarali8709
 * https://21st.dev/@shehryarali8709/components/approval-card (id 50086)
 * Adapted from Beautiful UI (https://beautifului.dev) — MIT License, Copyright (c) 2026 Shane Levine. See THIRD_PARTY_NOTICES.md.
 *
 * Preserves the exact rolling-digit vertical reel animation with direction
 * detection (up/down) and prefers-reduced-motion instant swap.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';

const ROLL_MS = 400;

export function RollingCounter({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const prevRef = useRef(value);
  const [oldVal, setOldVal] = useState(value);
  const [newVal, setNewVal] = useState(value);
  const [rolling, setRolling] = useState(false);
  const [shifted, setShifted] = useState(false);
  const [dir, setDir] = useState<'up' | 'down'>('up');

  useEffect(() => {
    if (prevRef.current === value) return;
    const from = prevRef.current;
    prevRef.current = value;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf2 = 0;
    let done = 0;
    const raf1 = requestAnimationFrame(() => {
      if (reduce) {
        setOldVal(value);
        setNewVal(value);
        setRolling(false);
        return;
      }
      const a = parseInt(from, 10);
      const b = parseInt(value, 10);
      setDir(Number.isFinite(a) && Number.isFinite(b) && b < a ? 'down' : 'up');
      setOldVal(from);
      setNewVal(value);
      setRolling(true);
      setShifted(false);
      raf2 = requestAnimationFrame(() => setShifted(true));
      done = window.setTimeout(() => {
        setRolling(false);
        setOldVal(value);
        setShifted(false);
      }, ROLL_MS);
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (done) window.clearTimeout(done);
    };
  }, [value]);

  const chars = rolling ? newVal : oldVal;
  const maxLen = Math.max(oldVal.length, chars.length);
  const paddedOld = oldVal.padStart(maxLen, ' ');
  const paddedNew = chars.padStart(maxLen, ' ');
  const cell: CSSProperties = { height: '1em', lineHeight: '1em' };

  return (
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {Array.from({ length: maxLen }, (_, i) => {
        const o = paddedOld[i] ?? '';
        const n = paddedNew[i] ?? '';
        if (!rolling || o === n) {
          return <span key={`${i}-${n}`}>{n.trim() === '' ? '' : n}</span>;
        }
        const top = dir === 'down' ? n : o;
        const bottom = dir === 'down' ? o : n;
        const rest = dir === 'down' ? '0' : '-1em';
        const start = dir === 'down' ? '-1em' : '0';
        return (
          <span
            key={`${i}-${o}-${n}-${dir}`}
            style={{
              ...cell,
              position: 'relative',
              display: 'inline-block',
              overflow: 'hidden',
              verticalAlign: '-0.06em',
            }}
          >
            <span
              style={{
                display: 'flex',
                flexDirection: 'column',
                transition: 'transform 350ms cubic-bezier(0.4, 0, 0.2, 1)',
                transform: `translateY(${shifted ? rest : start})`,
              }}
            >
              <span style={cell}>{top.trim() === '' ? '\u00A0' : top}</span>
              <span style={cell}>
                {bottom.trim() === '' ? '\u00A0' : bottom}
              </span>
            </span>
          </span>
        );
      })}
    </span>
  );
}
