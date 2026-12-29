'use client';

/** The whole page, when there is nothing to show yet or it could not be read. It keeps the shape of the month. */
import { RotateCw } from 'lucide-react';
import Link from 'next/link';
import { useWords, type Words } from '../words';
import { Mark } from './bits';

export function Blank({
  w,
  kind,
  again,
}: {
  w: Words;
  kind: 'empty' | 'failed' | 'wait';
  again?: () => void;
}) {
  const { t, to } = w;
  return (
    <main className="mn" aria-busy={kind === 'wait' || undefined}>
      <header className="mn-head">
        <Mark />
        <div className="mn-name">
          <h1 tabIndex={-1}>{t.money}</h1>
        </div>
      </header>
      <section
        className="mn-blank"
        data-k={kind}
        role={kind === 'failed' ? 'alert' : undefined}
      >
        <div className="mn-ghost" aria-hidden>
          <i />
          <i />
          <i />
        </div>
        {kind === 'wait' ? null : (
          <div>
            <h2>{kind === 'empty' ? t.emptyTitle : t.failTitle}</h2>
            <p>{kind === 'empty' ? t.emptySay : t.failSay}</p>
            {kind === 'empty' ? (
              <Link
                className="mn-do"
                href={to('/registration-approvals')}
                prefetch={false}
              >
                {t.emptyGo}
              </Link>
            ) : (
              <button type="button" className="mn-do" onClick={again}>
                <RotateCw size={17} aria-hidden />
                {t.retry}
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

/** Before the first answer: the places the figures will stand in, and nothing that looks like one. */
export function MoneyWaiting({ page }: { page: 'money' | 'payments' }) {
  const w = useWords();
  return (
    <main className="mn" aria-busy>
      <header className="mn-head">
        <Mark />
        <div className="mn-name">
          <h1 tabIndex={-1}>{page === 'money' ? w.t.money : w.t.pays3}</h1>
        </div>
      </header>
      <div className="mn-first" aria-hidden>
        <div className="mn-first-in" data-page={page}>
          <div className="mn-first-card" />
          <div className="mn-out">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="mn-wait" />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
