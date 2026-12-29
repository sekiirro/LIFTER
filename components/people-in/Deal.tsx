'use client';

/** The agreement. Prices to press; the pressed one stays under the eye while everything it means forms around it. */
import { flushSync } from 'react-dom';
import { useRef, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { LinkOffer } from '../../lib/registration-links/list-model';
import { amountText, Money } from '../po/links/logic';
import { play } from '../po/links/motion';
import { Payment } from '../po/links/Payment';
import type { Newcomer } from './store';
import { wordsFor } from './words';

type Row = { key: string; name: string; cells: Map<string, LinkOffer> };
const span = (o: LinkOffer) =>
  o.durationMonths ? `m${o.durationMonths}` : `d${o.durationDays}`;
/** Names down, lengths across: the way a price list is read. */
function listOf(offers: readonly LinkOffer[]) {
  const cols = new Map<string, LinkOffer>();
  const rows = new Map<string, Row>();
  for (const o of [...offers].sort((a, b) => a.durationDays - b.durationDays))
    if (!cols.has(span(o))) cols.set(span(o), o);
  for (const o of offers) {
    const row = rows.get(o.nameEn) ?? {
      key: o.nameEn,
      name: o.nameEn,
      cells: new Map(),
    };
    row.cells.set(span(o), o);
    rows.set(o.nameEn, row);
  }
  return { cols: [...cols], rows: [...rows.values()] };
}
export const lengthOf = (o: LinkOffer, l: Locale) => {
  const t = wordsFor(l);
  return o.durationMonths ? t.months(o.durationMonths) : t.days(o.durationDays);
};
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(0.32,0.72,0,1)';

export function Deal({
  who,
  l,
  solid,
  wide,
}: {
  who: Newcomer;
  l: Locale;
  solid?: boolean;
  /** The price list is the page itself. */
  wide?: boolean;
}) {
  const t = wordsFor(l);
  const { draft, offers } = who;
  const box = useRef<HTMLElement>(null);
  const markets = [...new Set(offers.map((o) => o.market ?? ''))];
  const [market, setMarket] = useState(markets[0]);
  const { cols, rows } = listOf(
    offers.filter((o) => (o.market ?? '') === market),
  );
  const { offer } = draft;

  /** One price is the same thing before and after: it is measured, the page changes, and it goes from where it was. */
  const turn = (change: () => void, id: string) => {
    const el = box.current!;
    const seen = () => el.querySelector<HTMLElement>(`[data-price="${id}"]`);
    const a = seen()?.getBoundingClientRect();
    const h = el.getBoundingClientRect().height;
    flushSync(change);
    const to = seen();
    if (!a || !to) return;
    /* On a phone the page moves instead, so the price keeps its height on the screen. */
    const page = el.closest<HTMLElement>('.pi') ?? document.documentElement;
    const roll = page.scrollHeight > page.clientHeight + 40;
    let b = to.getBoundingClientRect();
    if (roll) {
      page.scrollTop += b.top + b.height / 2 - (a.top + a.height / 2);
      b = to.getBoundingClientRect();
    }
    if (still()) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const x = rtl ? a.right - b.right : a.left - b.left;
    const y = a.top + a.height / 2 - (b.top + b.height / 2);
    const timing = { duration: 460, easing: EASE } as const;
    to.style.transformOrigin = rtl ? '100% 50%' : '0 50%';
    play(
      to,
      [
        {
          transform: `translate(${x}px, ${y}px) scale(${a.height / b.height})`,
        },
        { transform: 'none' },
      ],
      timing,
    );
    const lit = el.querySelector<HTMLElement>('.pi-lit');
    if (lit) {
      const r = lit.getBoundingClientRect();
      const at = `${a.left + a.width / 2 - r.left}px ${a.top + a.height / 2 - r.top}px`;
      play(
        lit,
        [
          { clipPath: `circle(${a.height * 0.7}px at ${at})` },
          { clipPath: `circle(${Math.hypot(r.width, r.height)}px at ${at})` },
        ],
        { ...timing, duration: 560 },
      );
    }
    for (const x of el.querySelectorAll('[data-forms]'))
      play(
        x,
        [
          {
            opacity: 0,
            transform: `translateY(${x.matches('[data-forms="up"]') ? 14 : -14}px)`,
          },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 300,
          delay: 130,
          easing: 'cubic-bezier(0.23,1,0.32,1)',
          fill: 'backwards',
        },
      );
    void h;
  };

  if (offer) {
    const parts = draft.plan.parts;
    const left = parts.slice(1).reduce((s, p) => s + p.amount, 0n);
    return (
      <section
        ref={box}
        className="pi-deal"
        data-fact="package"
        data-on
        aria-label={t.thePackage}
      >
        <div className="pi-lit">
          <header data-forms="up">
            <h3 dir="ltr">{offer.nameEn}</h3>
            <span>
              {lengthOf(offer, l)}
              {offer.market
                ? `${t.comma}${t.market[offer.market] ?? offer.market}`
                : ''}
            </span>
            {solid ? null : (
              <button
                type="button"
                onClick={() => turn(() => draft.fresh(), offer.versionId)}
              >
                {t.change}
              </button>
            )}
          </header>
          <p className="pi-price">
            <span data-price={offer.versionId}>
              <Money minor={offer.priceMinor} currency={offer.currency} />
            </span>
          </p>
          <dl data-forms="down" data-split={left > 0n || undefined}>
            {left > 0n ? (
              <div>
                <dt>{t.dueNow}</dt>
                <dd>
                  <Money minor={parts[0]!.amount} currency={offer.currency} />
                </dd>
              </div>
            ) : (
              /* The amount already stands above, large: it isn't said twice. */
              <dt>{t.allNow}</dt>
            )}
            {left > 0n ? (
              <div>
                <dt>
                  {t.left} {t.leftIn(parts.length - 1)}
                </dt>
                <dd>
                  <Money minor={left} currency={offer.currency} />
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
        {solid ? null : (
          <div className="pi-pay lrs" data-forms="down">
            <Payment draft={draft} change={(fn) => fn()} />
          </div>
        )}
      </section>
    );
  }
  return (
    <section
      ref={box}
      className="pi-deal"
      data-fact="package"
      data-wide={wide || undefined}
      aria-label={t.thePackage}
    >
      <header className="pi-ask-deal">
        <h3>{t.what}</h3>
        {markets.length > 1 ? (
          <div className="pi-seg" role="group">
            {markets.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === market}
                onClick={() => setMarket(m)}
              >
                {t.market[m] ?? m}
              </button>
            ))}
          </div>
        ) : null}
      </header>
      <table className="pi-prices">
        <thead>
          <tr>
            <td />
            {cols.map(([k, o]) => (
              <th key={k} scope="col">
                {lengthOf(o, l)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" dir="ltr">
                {r.name}
              </th>
              {cols.map(([k]) => {
                const o = r.cells.get(k);
                return (
                  <td key={k}>
                    {o ? (
                      <button
                        type="button"
                        aria-label={`${r.name}, ${lengthOf(o, l)}, ${amountText(o.priceMinor, o.currency)} ${o.currency}`}
                        onClick={() =>
                          turn(() => draft.pick(o.versionId), o.versionId)
                        }
                      >
                        <small aria-hidden>{lengthOf(o, l)}</small>
                        <span data-price={o.versionId} dir="ltr">
                          {amountText(o.priceMinor, o.currency)}
                        </span>
                      </button>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pi-unit">
        {t.whatHint} <bdi>{rows[0]?.cells.values().next().value?.currency}</bdi>
      </p>
    </section>
  );
}
