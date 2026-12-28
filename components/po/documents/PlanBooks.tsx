'use client';

/** Plan books: what a workspace's clients download. The sixth section of the workspace. */
import { RotateCw } from 'lucide-react';
import { useCompactViewport } from '../../shell/wo/hooks';
import { useStudio } from '../studio/store';
import { Desk } from './Desk';
import { Hand } from './Hand';
import { Room } from './room';
import { useBooks } from './store';
import { booksCopy } from './words';
import './documents.css';

export function PlanBooks() {
  const { model, locale } = useStudio();
  const { phase, reload } = useBooks();
  const compact = useCompactViewport();
  const c = booksCopy(locale);
  if (phase === 'failed')
    return (
      <div className="dc-none" role="alert">
        <p>{c.loadFailed}</p>
        <button type="button" className="st-btn" onClick={reload}>
          <RotateCw size={16} aria-hidden />
          {c.again}
        </button>
      </div>
    );
  if (phase === 'loading')
    return (
      <div className="dc-wait" role="status" aria-label={c.loading}>
        {[0, 1, 2].map((i) => (
          <i key={i} />
        ))}
      </div>
    );
  return (
    <Room key={`${model.id}${compact}`} top={compact}>
      <h2 className="sr-only">{c.title}</h2>
      {compact ? <Hand /> : <Desk />}
    </Room>
  );
}
