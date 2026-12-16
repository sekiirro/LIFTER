import { cookies } from 'next/headers';
import '../../../../components/revenue/revenue-overview.css';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';

const sk = (w: string | number, h: number, mt = 0) => (
  <span className="sk" style={{ width: w, height: h, marginTop: mt }} />
);

/** Revenue loading: the real header, then skeletons with the final dimensions (accounts, chart, packages, rail rows). */
export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  return (
    <div
      className="rvx"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      role="status"
      aria-busy="true"
    >
      <div className="main">
        <header className="head">
          <div className="title-wrap">
            <div className="crumb">{m['s100.rv.crumb']}</div>
            <h1
              style={{
                fontSize: 26,
                lineHeight: 1.15,
                fontWeight: 700,
                letterSpacing: locale === 'ar' ? 0 : '-.022em',
              }}
            >
              {m['s100.rv.rv_sum']}
            </h1>
          </div>
        </header>
        <div className="subh">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected="true">
              {m['s100.rv.tab_ov']}
            </button>
            <button type="button" role="tab" aria-selected="false">
              {m['s100.rv.tab_cm']}
            </button>
          </div>
        </div>
        <div className="canvas">
          <section className="panel accounts" style={{ ['--n' as string]: 2 }}>
            {[0, 1].map((k) => (
              <div className="acct" key={k}>
                <div className="top">{sk(90, 14)}</div>
                <div>
                  {sk('70%', 30, 6)}
                  <br />
                  {sk('50%', 12, 10)}
                  <br />
                  {sk('100%', 26, 10)}
                </div>
                <div className="open">
                  {sk('60%', 20, 6)}
                  {sk('100%', 6, 14)}
                </div>
              </div>
            ))}
          </section>
          <section className="panel chartc">
            {sk(180, 16)}
            <div className="ch-sum">
              {sk(90, 30)}
              {sk(90, 30)}
              {sk(90, 30)}
            </div>
            <div className="chart-wrap">{sk('100%', 300)}</div>
          </section>
          <section className="panel pkgs">
            {sk(160, 16)}
            {sk('100%', 12, 16)}
            {sk('100%', 32, 12)}
            {sk('100%', 32, 12)}
          </section>
        </div>
        <aside className="rail panel">
          <div className="r-head">
            {sk(140, 16)}
            {sk(200, 12, 8)}
          </div>
          <div className="r-ctl">{sk('100%', 32)}</div>
          <div className="r-list">
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <span
                key={k}
                className="sk"
                style={{ height: 44, margin: '8px 10px' }}
              />
            ))}
          </div>
        </aside>
      </div>
      <span className="sr">{m['wo.ops.pending']}</span>
    </div>
  );
}
