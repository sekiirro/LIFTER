'use client';

import { useShellCopy } from '../../shell/wo/hooks';
import './finance/fin.css';

const Bar = ({ w, h }: { w: number | string; h: number }) => (
  <span
    className="fin-wait"
    style={{ display: 'block', inlineSize: w, blockSize: h }}
  />
);
/** The four cards of My work in their places, before their first numbers. */
export function MeSkeleton() {
  const ar = useShellCopy().locale === 'ar';
  return (
    <main
      className="fin"
      aria-busy="true"
      aria-label={ar ? 'بنجيب شغلك' : 'Loading your work'}
    >
      <h1>{ar ? 'شغلي' : 'My work'}</h1>
      <section className="fin-card fin-points">
        <Bar w={170} h={18} />
        <div style={{ marginBlockStart: 26 }}>
          <Bar w={150} h={52} />
        </div>
      </section>
      <section className="fin-card fin-pay">
        <Bar w={130} h={18} />
        <div style={{ marginBlockStart: 72 }}>
          <Bar w={220} h={46} />
        </div>
      </section>
      <section className="fin-card fin-hist">
        <Bar w={110} h={18} />
        <div style={{ display: 'grid', gap: 25, marginBlockStart: 44 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <Bar key={i} w="100%" h={14} />
          ))}
        </div>
      </section>
      <section className="fin-card fin-work">
        <Bar w={190} h={18} />
        <div style={{ marginBlockStart: 56 }}>
          <Bar w={140} h={40} />
        </div>
      </section>
    </main>
  );
}
