/**
 * Home before its answer. The name and the mark are already true, and every surface stands where it will stand, so nothing
 * moves when the numbers come. Nothing here pretends to be one. It needs no script, so it is there with the first paint.
 */
import type { Locale } from '../../../lib/design/preferences';
import { Mark } from './Mark';
import { lightWords } from './words';
import './home.css';

const Bar = ({ w, h = 14 }: { w: number | string; h?: number }) => (
  <i style={{ inlineSize: w, blockSize: h }} />
);
export function Waiting({ locale }: { locale: Locale }) {
  const t = lightWords(locale);
  return (
    <main className="hm" data-home-dashboard lang={locale} aria-busy="true">
      <header className="hm-head">
        <Mark />
        <div className="hm-name">
          <h1>{t.home}</h1>
          <p className="hm-wait-p" role="status">
            <span className="hm-sr">{t.loading}</span>
            <Bar w={150} />
          </p>
        </div>
        <div className="hm-figs" aria-hidden>
          {[t.yours, t.team].map((x) => (
            <div key={x} className="hm-fig hm-wait-p">
              <strong>
                <Bar w={34} h={34} />
              </strong>
              <span>
                <b>{x}</b>
                <small>
                  <Bar w={120} h={12} />
                </small>
              </span>
            </div>
          ))}
        </div>
      </header>
      <div className="hm-grid" aria-hidden>
        <div className="hm-queue hm-wait-p">
          {[4, 2].map((n) => (
            <div key={n} className="hm-wait-list">
              {Array.from({ length: n }, (_, k) => (
                <div key={k}>
                  <Bar w={40} h={40} />
                  <span>
                    <Bar w={`${68 - k * 9}%`} />
                    <Bar w={`${44 - k * 5}%`} h={11} />
                  </span>
                  <Bar w={64} h={16} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <section className="hm-mo">
          <div className="hm-mo-in hm-wait-p">
            <h2>{t.keeps}</h2>
            <Bar w={300} h={50} />
            <Bar w={210} />
          </div>
        </section>
      </div>
    </main>
  );
}
