'use client';

/*
 * A sentence being written, with a marker going over it: one stroke from its first letter to its last. The writing leads;
 * the marker follows the same words a moment later, at the speed they are written, and comes to rest where they end.
 * It moves the way the sentence is read, so from the right in Arabic and from the left in English.
 * After 21st.dev's Text Highlighter (@danielpetho) and Marker Text (@kokonutd): a sweep behind the words, with a chisel's slanted ends.
 */
import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from './bits';

/** How closely the marker follows. At this pace it stays about three letters behind the writing. */
const PULL = 14;
/** How far the ink reaches past the letters, in pixels. */
const OVER = 7;

/** `text` is what has been written so far, `whole` the sentence it will be. A sentence that is done fades with its ink while the next one begins. */
export function Marker({ text, whole }: { text: string; whole: string }) {
  const [seen, setSeen] = useState({ whole, gone: '' });
  if (seen.whole !== whole) setSeen({ whole, gone: seen.whole });
  return (
    <span className="pd-marker-line">
      {seen.gone && (
        <span
          key={`gone ${seen.gone}`}
          className="pd-marker"
          data-inked=""
          data-gone=""
          data-text={seen.gone}
        >
          <i />
          <span>{seen.gone}</span>
        </span>
      )}
      <Stroke key={whole} text={text} />
    </span>
  );
}

function Stroke({ text }: { text: string }) {
  const calm = usePrefersReducedMotion();
  const line = useRef<HTMLSpanElement>(null);
  const pen = useRef({ at: 0, speed: 0, end: 0, clock: 0, frame: 0 });
  useEffect(() => {
    const node = line.current;
    const p = pen.current;
    if (!node) return;
    // Letters join as they are written, so a word can get shorter for a moment. The marker never goes back.
    p.end = text.trim() ? Math.max(p.end, node.offsetWidth + OVER) : 0;
    const put = () => {
      node.style.setProperty('--ink', `${p.at.toFixed(2)}px`);
      node.toggleAttribute('data-inked', p.at > 0);
    };
    if (calm) {
      p.at = p.end;
      put();
      return;
    }
    if (p.frame || p.end <= p.at) return;
    const step = (now: number) => {
      // One spring without bounce that is always pulled to the end of what is written: no steps, however unevenly the letters come.
      const dt = p.clock ? Math.min(0.034, (now - p.clock) / 1000) : 0;
      p.clock = now;
      p.speed += (PULL * PULL * (p.end - p.at) - 2 * PULL * p.speed) * dt;
      p.at += p.speed * dt;
      const rests =
        dt > 0 && Math.abs(p.end - p.at) < 0.15 && Math.abs(p.speed) < 2;
      if (rests) p.at = p.end;
      put();
      node.toggleAttribute('data-wet', !rests);
      if (rests) {
        p.frame = 0;
        p.clock = 0;
        p.speed = 0;
      } else p.frame = requestAnimationFrame(step);
    };
    p.frame = requestAnimationFrame(step);
  }, [text, calm]);
  useEffect(() => {
    const p = pen.current;
    return () => {
      cancelAnimationFrame(p.frame);
      p.frame = 0;
    };
  }, []);
  return (
    <span ref={line} className="pd-marker" data-text={text}>
      <i />
      <span>{text}</span>
    </span>
  );
}
