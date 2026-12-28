'use client';

/** Sales: from a link that was sent to a first payment, one person per line, all on the same scale. Then the points it made. */
import { Fragment, type CSSProperties } from 'react';
import { put } from '../copy';
import { Peep } from '../Peep';
import { useTeam } from '../store';
import { bare, monthName } from '../words';
import { useFigure } from './Performance';
import { useBook, useWork } from './store';
import { pointsOf } from '../../../../lib/platform-owner/performance';
import { firsts, links, own, say } from './words';

export function Sales() {
  const { locale, people, wsOf } = useTeam(),
    { leave } = useWork(),
    b = useBook(),
    w = say(locale),
    figure = useFigure(),
    M = monthName(b.month, locale),
    rows = b.funnel,
    team = people
      .filter(
        (p) =>
          p.role === 'sales' &&
          (p.places.some((x) => x.ws === b.ws) ||
            rows.some((r) => r.id === p.id)),
      )
      .sort((x, y) => new Intl.Collator(['ar', 'en']).compare(x.name, y.name)),
    max = Math.max(1, ...rows.map((r) => r.links));
  if (!team.length)
    return (
      <div className="ptr-tm-state">
        <h2>{put(w.emptySales, { ws: own(wsOf(b.ws).name) })}</h2>
      </div>
    );
  const sent = rows.reduce((n, r) => n + r.links, 0),
    paid = rows.reduce((n, r) => n + r.paid, 0);
  return (
    <>
      <p className="wk-say">
        {sent
          ? put(w.saySales, {
              p: firsts(paid, locale),
              l: links(sent, locale),
              m: M,
            })
          : put(w.saySalesNone, { m: M })}
      </p>
      <section className="wk-sheet wk-sales" aria-label={`${w.sales}, ${M}`}>
        <div className="wk-sales-head" aria-hidden>
          <span />
          <div>
            {[w.sLinks, w.sReg, w.sOk, w.sPaid].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          <div>
            {[w.sEarned, w.sRefund, w.sTaken, w.sGiven, w.sNet].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </div>
        <ul className="wk-lanes">
          {team.map((p) => {
            const r = rows.find((x) => x.id === p.id),
              any = r && (r.links || r.registered || r.paid),
              steps = r
                ? ([
                    [w.sLinks, r.links],
                    [w.sReg, r.registered],
                    [w.sOk, r.approved],
                    [w.sPaid, r.paid],
                  ] as const)
                : [];
            return (
              <li key={p.id} className="wk-seller">
                <button
                  type="button"
                  className="wk-who"
                  onClick={() => leave(p.id)}
                  aria-label={`${w.profile}: ${p.name}`}
                >
                  <span className="wk-face">
                    <Peep f={figure(p.id)} />
                  </span>
                  <span className="wk-name">
                    <b>
                      <bdi>{p.name}</bdi>
                    </b>
                    <small>{w.profile}</small>
                  </span>
                </button>
                {any ? (
                  <dl className="wk-steps4">
                    {steps.map(([x, n], i) => (
                      <div
                        key={x}
                        style={{ '--w': n / max, '--i': i } as CSSProperties}
                      >
                        <dt>{x}</dt>
                        <dd>
                          <b>{n}</b>
                          <i aria-hidden />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="wk-idle">{put(w.sNothing, { m: M })}</p>
                )}
                <dl className="wk-made">
                  {(
                    [
                      [w.sEarned, r?.earned ?? 0],
                      [w.sRefund, r?.refunds ?? 0],
                      [w.sTaken, r?.taken ?? 0],
                      [w.sGiven, r?.given ?? 0],
                    ] as const
                  ).map(([x, n]) => (
                    <Fragment key={x}>
                      <div data-zero={!n || undefined}>
                        <dt>{x}</dt>
                        <dd dir="ltr">{bare(n, !!n)}</dd>
                      </div>
                    </Fragment>
                  ))}
                  <div data-sum>
                    <dt>{w.sNet}</dt>
                    <dd dir="ltr">{bare(pointsOf(b, p.id))}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
        <footer className="wk-foot">
          <p className="ptr-tm-help">{w.sPrivate}</p>
        </footer>
      </section>
    </>
  );
}
