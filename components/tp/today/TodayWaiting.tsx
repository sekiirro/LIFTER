'use client';
import { useShellCopy } from '../../shell/wo/hooks';
import { W } from './words';
import './tdy.css';

/** The page's own shape while the first answer is on its way. */
export function TodayWaiting() {
  const { locale } = useShellCopy();
  return (
    <main
      className="tdy tdy-waiting"
      aria-busy
      aria-label={W.title[locale === 'ar' ? 'ar' : 'en']}
    >
      <div className="tdy-waiting-head">
        <i />
        <i />
      </div>
      <div className="tdy-waiting-stage">
        <i />
        <span>
          {Array.from({ length: 6 }, (_, k) => (
            <i key={k} />
          ))}
        </span>
      </div>
      <div className="tdy-below">
        <i />
        <i />
        <i />
      </div>
    </main>
  );
}
