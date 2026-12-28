import type { Locale } from '../../../lib/exercise-catalog/types';
import { Mark } from './Torso';
import { words } from './words';

/** The page before its records are there: its own head and a few quiet lines. */
export function OpeningLines({ locale }: { locale: Locale }) {
  const t = words(locale);
  return (
    <div className="xlb-page" data-state="loading">
      <header className="xlb-head">
        <Mark lit={{ main: [], help: [] }} />
        <div>
          <h1 className="xlb-title">{t.title}</h1>
          <p className="xlb-soft">{t.loading}</p>
        </div>
      </header>
      <div className="xlb-bones" aria-hidden="true">
        {[58, 44, 66, 38, 52].map((w, i) => (
          <span key={i} style={{ inlineSize: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}
