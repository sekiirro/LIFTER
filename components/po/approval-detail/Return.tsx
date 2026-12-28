'use client';

/** The way back to the list: the same place in it, and what became of an answer nobody heard. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Detail } from '../../../lib/platform-owner/registration-approvals';
import { fullDay, Say, useWords } from '../approvals/parts';
import { useApprovals } from '../approvals/store';
import { reviewCopy } from './copy';
import { reviewHref, trail } from './place';
import './detail.css';

/** The scroll position it was left in, and focus on the person you were with. */
export function Returning() {
  const [was] = useState(() => trail.left);
  useEffect(() => {
    trail.left = null;
    if (!was) return;
    const from = performance.now();
    let until = 0;
    let frame = 0;
    const put = () => {
      const now = performance.now();
      const row = document.querySelector<HTMLElement>(
        `[data-flow="${was.id}"] .ar-row`,
      );
      if (row) {
        window.scrollTo({ top: was.scroll, behavior: 'instant' });
        const b = row.getBoundingClientRect();
        if (b.top < 70 || b.bottom > innerHeight - 140)
          row.scrollIntoView({ block: 'center', behavior: 'instant' });
        row.focus({ preventScroll: true });
        /* Opening a card may still bring itself into view. The place it was left in wins. */
        until ||= now + 700;
      }
      /* Whoever was decided may not be in this list any more. */
      if (now > (until || from + 6000)) return;
      frame = requestAnimationFrame(put);
    };
    put();
    const stop = () => cancelAnimationFrame(frame);
    const signs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    for (const s of signs) window.addEventListener(s, stop, { once: true });
    return () => {
      stop();
      for (const s of signs) window.removeEventListener(s, stop);
    };
  }, [was]);
  return null;
}

/**
 * You left before an answer came. Now it can be read how that person stands, and only that is said: someone else may have
 * decided the same thing, and a request may still be on its way.
 */
export function Sure({ here }: { here?: string }) {
  const { stories, ws } = useApprovals();
  const { locale } = useWords();
  const c = reviewCopy(locale);
  /* Their own page says it itself. */
  const [who] = useState(
    () => [...stories.flights].find(([id]) => id !== here) ?? null,
  );
  const [now, setNow] = useState<Detail | null>(null);
  useEffect(() => {
    if (!who) return;
    const [id, flight] = who;
    let on = true;
    void flight.answer.then(async () => {
      stories.forget(id);
      const d = await stories.read(id);
      if (!d) return;
      /* Decided: there is nothing left to send again. Still as it was: the same request stays the only one. */
      if (d.tab !== flight.from && stories.flights.get(id) === flight)
        stories.flights.delete(id);
      if (on) setNow(d);
    });
    return () => {
      on = false;
    };
  }, [who, stories]);
  if (!who || !now) return null;
  const [id, flight] = who;
  const text =
    now.tab === 'approved'
      ? now.receipt
        ? c.sureYes
        : c.sureYesOnly
      : now.tab === 'pending'
        ? c.sureNo
        : flight.from === 'rejected'
          ? c.sureStill
          : c.sureRejected;
  return (
    <div className="ap rv rv-sure">
      <div className="rv-notice" role="status">
        <p>
          <b>
            <Say
              text={text}
              with={{
                name: flight.name,
                day: now.receipt ? fullDay(now.receipt, locale) : '',
              }}
            />
          </b>
        </p>
        <Link className="ap-quiet" href={reviewHref(ws, id, null)}>
          {c.sureLook}
        </Link>
        <button type="button" className="ap-quiet" onClick={() => setNow(null)}>
          {c.dismiss}
        </button>
      </div>
    </div>
  );
}
