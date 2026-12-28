import { cookies } from 'next/headers';
import { OpeningApprovals } from '../../../../components/po/approvals/Arrival';
import { getCachedActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { COPY } from '../../../../components/approvals/studio/copy';
import '../../../../components/approvals/studio/studio.css';
import buttonStyles from '../../../../components/ui/Button.module.css';

/* Each portal has its own page here, so each has its own skeleton. This one mirrors the settled studio (header, toolbar, list, inspector) so nothing shifts on arrival. */
export default async function Loading() {
  if ((await getCachedActor())?.role === 'platform_owner')
    return <OpeningApprovals />;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const t = COPY[locale];
  return (
    <main className="grid w-full min-w-0 content-start">
      <div className="ra ra-page" role="status" aria-busy="true">
        <header className="head">
          <div>
            <h1>{t.title}</h1>
            <p className="subtitle">{t.loading}</p>
            <span className={buttonStyles.srOnly}>{t.loading}</span>
          </div>
        </header>
        <div className="page" aria-hidden="true">
          <div className="bar">
            <div className="seg tabs">
              <button type="button" disabled>
                {t.tab_pending}
              </button>
              <button type="button" disabled>
                {t.tab_approved}
              </button>
              <button type="button" disabled>
                {t.tab_rejected}
              </button>
            </div>
          </div>
          <div className="sum" />
          <div className="work">
            <section className="listwrap">
              <div className="list">
                <div className="lh" />
                {Array.from({ length: 9 }, (_, i) => (
                  <div className="skrow" key={i}>
                    <span className="sk av0" />
                    <span className="sk" style={{ width: '42%', height: 13 }} />
                    <span className="sk" style={{ width: '70%', height: 13 }} />
                    <span className="sk" style={{ width: '60%', height: 11 }} />
                  </div>
                ))}
              </div>
            </section>
            <aside className="insp">
              <div className="ib-in">
                <span
                  className="sk"
                  style={{ height: 168, borderRadius: 18, marginTop: 72 }}
                />
              </div>
            </aside>
          </div>
        </div>
      </div>
    </main>
  );
}
