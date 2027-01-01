'use client';

/**
 * The stage before anybody stands on it. Three blocks and three empty rings, the same as a place without a name: nobody is
 * invented. Where the gym has no leaderboard the light is off as well.
 */
import type { CSSProperties } from 'react';
import { useWords } from '../kit';

export function Vacant({
  off,
  title,
  why,
}: {
  off?: boolean;
  /** What a page says here in its own words. */
  title?: string;
  why?: string;
}) {
  const { t } = useWords();
  return (
    <section className="gar-stage gva" data-off={off || undefined}>
      {off ? null : <i className="gar-light" aria-hidden />}
      <div className="gva-say">
        <h2>{off ? t.off : (title ?? t.noMonth)}</h2>
        {title ? null : <p>{off ? t.offWhy : (why ?? t.noMonthWhy)}</p>}
      </div>
      <div className="gva-blocks" aria-hidden>
        {[2, 1, 3].map((n, i) => (
          <div key={n} data-n={n} style={{ '--i': i } as CSSProperties}>
            <span className="gbn" />
            <span className="gar-block">
              <strong className="gec-num">{n}</strong>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
