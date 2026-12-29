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
}: {
  who: Newcomer;
  l: Locale;
  solid?: boolean;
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

  /** One price is the same thing before and after. Its cell grows into the agreement over the list it was in, and shrinks
      back into it: nothing is blank in between, and the amount never leaves the eye. */
  const turn = (change: () => void, id: string) => {
    const el = box.current!;
    const seen = () => el.querySelector<HTMLElement>(`[data-price="${id}"]`);
    const frame = (x: HTMLElement) =>
      (
        x.closest<HTMLElement>('td button, .pi-lit') ?? x
      ).getBoundingClientRect();
    const was = seen();
    const a = was?.getBoundingClientRect();
    const from = was ? frame(was) : null;
    const old = el.cloneNode(true) as HTMLElement;
    const act = el.nextElementSibling;
    const below = act?.getBoundingClientRect().top ?? 0;
    flushSync(change);
    const to = seen();
    if (!a || !from || !to) return;
    /* On a phone the page moves instead, so the price keeps its height on the screen. */
    const page = el.closest<HTMLElement>('.pi')!;
    const scrolls = page.scrollHeight > page.clientHeight + 40;
    if (scrolls) {
      const b = to.getBoundingClientRect();
      page.scrollTop += b.top + b.height / 2 - (a.top + a.height / 2);
    }
    if (still()) return;
    const b = to.getBoundingClientRect();
    const rtl = getComputedStyle(el).direction === 'rtl';
    const x = rtl ? a.right - b.right : a.left - b.left;
    const y = a.top + a.height / 2 - (b.top + b.height / 2);
    const timing = { duration: 440, easing: EASE } as const;
    const edge = rtl ? '100% 50%' : '0 50%';
    const lit = el.querySelector<HTMLElement>(':scope > .pi-lit');
    /* What stands below makes room, it doesn't jump through what is leaving. */
    const sank = below - (act?.getBoundingClientRect().top ?? 0);
    if (act && Math.abs(sank) > 1)
      play(
        act,
        [{ transform: `translateY(${sank}px)` }, { transform: 'none' }],
        timing,
      );
    if (lit) {
      to.style.transformOrigin = edge;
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
    } else
      play(to, [{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], {
        duration: 440,
      });
    const home = el.getBoundingClientRect();
    old.inert = true;
    old.ariaHidden = 'true';
    old.classList.add('pi-old');
    for (const n of old.querySelectorAll('[id]')) n.removeAttribute('id');
    const mine = old.querySelector<HTMLElement>(`[data-price="${id}"]`)!;
    if (lit) mine.setAttribute('data-gone', '');
    /* What is leaving may not make the page longer: the page would jump when it is gone. */
    if (scrolls && lit) {
      old.style.blockSize = `${home.height}px`;
      old.style.overflow = 'clip';
    }
    el.append(old);
    if (!lit) {
      /* On the way back the light shrinks into its tile with nothing but the amount in it. Digits land on digits: the list
         has no currency beside them. */
      const light = old.querySelector<HTMLElement>(':scope > .pi-lit')!;
      light.style.blockSize = `${home.height}px`;
      light.style.alignContent = 'start';
      for (const n of old.querySelectorAll<HTMLElement>('header, .pi-pay'))
        n.style.visibility = 'hidden';
      mine.querySelector('small')!.style.visibility = 'hidden';
      const digits = document.createRange();
      digits.selectNodeContents(mine.querySelector('bdi')!.firstChild!);
      const size = b.width / digits.getBoundingClientRect().width;
      mine.style.transformOrigin = '0 50%';
      mine.animate(
        [
          { transform: 'none' },
          {
            transform: `translate(${b.left - a.left}px, ${-y}px) scale(${size})`,
          },
        ],
        { ...timing, fill: 'forwards' },
      );
      /* The last of the light goes out over the same amount in the list. */
      old.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }],
        { duration: 440, fill: 'forwards' },
      );
    }
    /* A cut is measured in the box it is made in: the leaving one, which is shorter than the list. */
    const own = old.getBoundingClientRect();
    const cut = (r: DOMRect, c: DOMRect) =>
      `inset(${r.top - c.top}px ${c.right - r.right}px ${c.bottom - r.bottom}px ${r.left - c.left}px round 14px)`;
    const run = lit
      ? /* The list stays readable until the light has reached it. */
        old.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 220,
          easing: 'ease-out',
          fill: 'forwards',
        })
      : old.animate(
          [{ clipPath: cut(from, own) }, { clipPath: cut(frame(to), own) }],
          { ...timing, fill: 'forwards' },
        );
    run.onfinish = run.oncancel = () => old.remove();
    if (lit)
      play(
        lit,
        [
          { clipPath: cut(from, lit.getBoundingClientRect()) },
          { clipPath: 'inset(0px 0px 0px 0px round 28px)' },
        ],
        timing,
      );
    for (const n of el.querySelectorAll('[data-forms]'))
      if (!old.contains(n))
        play(
          n,
          [
            {
              opacity: 0,
              transform: `translateY(${n.matches('[data-forms="up"]') ? 12 : -12}px)`,
            },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: 280,
            delay: 90,
            easing: 'cubic-bezier(0.23,1,0.32,1)',
            fill: 'backwards',
          },
        );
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
          {/* While it can still be changed, the payments below say when; afterwards the agreement does. */}
          {solid ? (
            <dl data-split={left > 0n || undefined}>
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
          ) : null}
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
      {offers.length ? null : (
        <div className="pi-none">
          <p>{t.noOffers}</p>
          <button type="button" className="pi-copy" onClick={who.port.packages}>
            {t.openPackages}
          </button>
        </div>
      )}
      <table className="pi-prices" hidden={!offers.length}>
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
      <p className="pi-unit" hidden={!offers.length}>
        {t.whatHint} <bdi>{rows[0]?.cells.values().next().value?.currency}</bdi>
      </p>
    </section>
  );
}
