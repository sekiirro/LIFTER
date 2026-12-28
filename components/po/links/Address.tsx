'use client';

/** The address on screen. Its letters scramble and settle, then close to dots. All of it is only a picture: what is
    copied never comes from here, and letters that are hidden are not in the page. */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { calm } from './logic';
import { css } from './parts';

const LENGTH = 43;
const TAIL = 4;
/** Drawn, not typed: a printed dot sits wherever its font puts it. */
const DOT = '';
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const any = () => CHARS[Math.floor(Math.random() * CHARS.length)]!;
const CELLS = Array.from({ length: LENGTH }, (_, i) => i);

export function Address({
  address,
  shown,
  onRead,
  label,
}: {
  address: string;
  shown: boolean;
  /** It has been on screen long enough to be seen. */
  onRead: () => void;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const token = address.slice(address.lastIndexOf('/') + 1);
  const frame = useRef(0);
  const first = useRef(true);
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  });
  useLayoutEffect(() => {
    const cells = [...box.current!.children] as HTMLElement[];
    const end = (i: number) => (shown || i >= LENGTH - TAIL ? token[i]! : DOT);
    const settle = (c: HTMLElement, i: number) => {
      c.textContent = end(i);
      c.dataset.is = end(i) === DOT ? 'dot' : 'set';
    };
    const opening = first.current;
    first.current = false;
    if (calm()) {
      cells.forEach(settle);
      return;
    }
    /* Opening takes 600 ms from the first letter to the last; closing is quicker. */
    const each = shown ? 9 : 5;
    const span = shown ? 210 : 70;
    if (opening) cells.forEach((c) => (c.dataset.is = 'wait'));
    const t0 = performance.now();
    let last = 0;
    const tick = (now: number) => {
      const paint = now - last > 32;
      if (paint) last = now;
      let busy = false;
      cells.forEach((c, i) => {
        const at = now - t0 - i * each;
        if (at < 0) {
          busy = true;
          return;
        }
        if (at >= span) {
          if (c.textContent !== end(i) || c.dataset.is === 'mix') settle(c, i);
          return;
        }
        busy = true;
        if (!paint || (!shown && i >= LENGTH - TAIL)) return;
        c.textContent = any();
        c.dataset.is = 'mix';
      });
      frame.current = busy ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [token, shown]);
  useEffect(() => {
    const t = setTimeout(() => read.current(), 2100);
    return () => clearTimeout(t);
  }, [token]);
  return (
    <div
      ref={box}
      className="rx-token"
      dir="ltr"
      role="img"
      aria-label={`${label}: ${shown ? address : `…${token.slice(-TAIL)}`}`}
    >
      {CELLS.map((i) => (
        <i key={i} style={css({ '--i': i })} />
      ))}
    </div>
  );
}
