'use client';

/** The page before its people are here: the same head in the same place, so nothing moves when they arrive. */
import './core.css';
import { useShellCopy } from '../../shell/wo/hooks';
import { wordsFor } from './copy';
import { Sign } from './Sign';
import './people.css';

export function Waiting() {
  const { locale } = useShellCopy();
  const l = locale === 'ar' ? 'ar' : 'en';
  return (
    <main className="ptr-tm ptr-pp" data-paint="mono" lang={l} aria-busy>
      <header className="ptr-tm-top">
        <Sign />
        <div className="ptr-tm-top-says">
          <h1>{wordsFor(l).people}</h1>
          <div className="ptr-tm-facts">
            <span
              className="ptr-tm-bone"
              style={{ inlineSize: 190, blockSize: 16 }}
            />
          </div>
        </div>
      </header>
    </main>
  );
}
