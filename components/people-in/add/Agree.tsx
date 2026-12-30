'use client';

/** What was agreed: a package, one of its lengths, and how it is paid. The same part for a person and for a link. */
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import type { LinkOffer } from '../../../lib/registration-links/list-model';
import { amountText, calm, type Draft } from '../../po/links/logic';
import { morph } from '../../po/links/move';
import { Payment } from '../../po/links/Payment';
import { wordsFor } from '../words';
import { carry, spotOf } from './motion';
import { Choose } from './Pop';

/** Up to this many packages all stand there; more of them open from one field. */
const FEW = 4;
export const lengthOf = (o: LinkOffer, l: Locale) => {
  const t = wordsFor(l);
  return o.durationMonths ? t.months(o.durationMonths) : t.days(o.durationDays);
};
/** Where in the shop somebody is standing: kept beside the draft, so leaving a step or a tab loses nothing. */
export function useShelf(offers: readonly LinkOffer[], draft: Draft) {
  const markets = useMemo(
    /* The gym's own country first, whatever the packages are called. */
    () =>
      [...new Set(offers.map((o) => o.market ?? ''))].sort(
        (a, b) => +(b === 'Egypt') - +(a === 'Egypt'),
      ),
    [offers],
  );
  const [wanted, setMarket] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const market = draft.offer
    ? (draft.offer.market ?? '')
    : wanted !== null && markets.includes(wanted)
      ? wanted
      : (markets[0] ?? '');
  const here = offers.filter((o) => (o.market ?? '') === market);
  const names = [...new Set(here.map((o) => o.nameEn))];
  const on =
    draft.offer?.nameEn ?? (name && names.includes(name) ? name : null);
  return {
    markets,
    market,
    names,
    name: on,
    of: (n: string) =>
      here
        .filter((o) => o.nameEn === n)
        .sort((a, b) => a.durationDays - b.durationDays),
    setMarket: (m: string) => {
      const was = draft.offer;
      setMarket(m);
      setName(on);
      /* The same package in the other price list, when it is there; never another one. */
      const same =
        was &&
        offers.find(
          (o) =>
            (o.market ?? '') === m &&
            o.nameEn === was.nameEn &&
            o.durationDays === was.durationDays,
        );
      if (same) draft.pick(same.versionId);
      else draft.fresh();
    },
    setName: (n: string) => {
      setName(n);
      const all = here.filter((o) => o.nameEn === n);
      const was = draft.offer;
      const same =
        all.length === 1
          ? all[0]
          : was
            ? all.find((o) => o.durationDays === was.durationDays)
            : undefined;
      if (same) draft.pick(same.versionId);
      else {
        setMarket(market);
        draft.pick('');
      }
    },
    clear: () => {
      setName(null);
      setMarket(null);
    },
  };
}
export type Shelf = ReturnType<typeof useShelf>;

/** The outline goes to what was chosen. */
export function Ring({ on }: { on: string | null }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current!,
      box = el.parentElement!;
    const place = (still: boolean) => {
      const to = box.querySelector<HTMLElement>('label:has(input:checked)');
      if (!to) return void (el.hidden = true);
      if (still || el.hidden) el.dataset.still = '';
      el.hidden = false;
      Object.assign(el.style, {
        width: `${to.offsetWidth}px`,
        height: `${to.offsetHeight}px`,
        transform: `translate(${to.offsetLeft}px, ${to.offsetTop}px)`,
      });
      void el.offsetWidth;
      delete el.dataset.still;
    };
    place(!seen.current);
    seen.current = true;
    const watch = new ResizeObserver(() => place(true));
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  return <i ref={ref} className="ad-ring" hidden aria-hidden />;
}

export function Agree({
  draft,
  shelf,
  l,
  home,
  loading,
  bad,
}: {
  draft: Draft;
  shelf: Shelf;
  l: Locale;
  home: RefObject<HTMLElement | null>;
  /** What is on sale is still on its way. */
  loading?: boolean;
  /** What is missing, once somebody has asked to go on. */
  bad: 'package' | 'length' | null;
}) {
  const t = wordsFor(l);
  const { offer } = draft;
  const list = shelf.name ? shelf.of(shelf.name) : [];
  const price = (o: LinkOffer) => amountText(o.priceMinor, o.currency);
  const cur = (list[0] ?? shelf.of(shelf.names[0] ?? '')[0])?.currency ?? '';
  /** The least one pays for it, said before anything is chosen. */
  const least = (n: string) => {
    const own = shelf.of(n);
    const low = own.reduce((x, y) =>
      BigInt(y.priceMinor) < BigInt(x.priceMinor) ? y : x,
    );
    return (
      <>
        {own.length > 1 ? `${t.from} ` : ''}
        <bdi dir="ltr">{price(low)}</bdi>
      </>
    );
  };
  const change = (fn: () => void) => morph(home.current, fn);
  /* More payments than there is room for: the page goes along to them. */
  const paying = (fn: () => void) => {
    const pay = home.current?.querySelector('.ad-method:not([hidden]) .ad-pay');
    const count = () => pay?.querySelectorAll('.rx-parts > li').length ?? 0;
    const was = count();
    change(fn);
    const box = pay?.closest('.ad-scroll');
    if (!pay || !box || count() <= was) return;
    const a = pay.getBoundingClientRect(),
      b = box.getBoundingClientRect();
    const under = a.bottom + 30 - b.bottom;
    if (under > 0)
      box.scrollBy({
        top: Math.min(under, a.top - b.top - 10),
        behavior: calm() ? 'auto' : 'smooth',
      });
  };
  return (
    <div className="ad-agree">
      <div className="ad-field" data-bad={bad === 'package' || undefined}>
        <div className="ad-label">
          <span>{t.col.package}</span>
          {shelf.markets.length > 1 ? (
            <span
              className="ad-market"
              role="radiogroup"
              aria-label={t.m.prices}
            >
              {shelf.markets.map((m) => (
                <label key={m}>
                  <input
                    type="radio"
                    name="ad-market"
                    checked={m === shelf.market}
                    onChange={() => change(() => shelf.setMarket(m))}
                  />
                  <span>{t.market[m] ?? m}</span>
                </label>
              ))}
            </span>
          ) : null}
        </div>
        {loading ? (
          <span
            className="ad-in ad-bone"
            role="status"
            aria-label={t.checking}
          />
        ) : (
          <>
            {shelf.names.length <= FEW ? (
              <div
                className="ad-packs"
                role="radiogroup"
                aria-label={t.col.package}
                aria-describedby="ad-pack-say"
              >
                {shelf.names.map((n, i) => (
                  <label key={n}>
                    <input
                      id={i ? undefined : 'ad-pack'}
                      data-start={
                        (shelf.name ? shelf.name === n : !i) || undefined
                      }
                      type="radio"
                      name="ad-name"
                      checked={shelf.name === n}
                      onChange={() => change(() => shelf.setName(n))}
                    />
                    <bdi>{n}</bdi>
                    <small>{least(n)}</small>
                  </label>
                ))}
                <Ring on={shelf.name} />
              </div>
            ) : (
              <Choose
                id="ad-pack"
                label={t.col.package}
                value={shelf.name}
                empty={!shelf.name}
                invalid={bad === 'package'}
                describedBy="ad-pack-say"
                shown={shelf.name ? <bdi>{shelf.name}</bdi> : t.choosePack}
                options={shelf.names.map((n) => {
                  const own = shelf.of(n);
                  const a = own[0]!,
                    z = own[own.length - 1]!;
                  return {
                    id: n,
                    find: n,
                    text: <bdi>{n}</bdi>,
                    sub:
                      own.length > 1
                        ? t.m.span(lengthOf(a, l), lengthOf(z, l))
                        : lengthOf(a, l),
                    end: <em>{least(n)}</em>,
                  };
                })}
                onPick={(n) => change(() => shelf.setName(n))}
              />
            )}
          </>
        )}
        <p id="ad-pack-say" className="ad-say" aria-live="polite">
          {bad === 'package' ? t.choosePack : ''}
        </p>
      </div>
      {list.length ? (
        <div
          className="ad-field"
          data-flip="lengths"
          data-bad={bad === 'length' || undefined}
        >
          <div className="ad-label">
            <span id="ad-len">{t.m.length}</span>
            <small dir="ltr">{cur}</small>
          </div>
          <div
            className="ad-lengths"
            role="radiogroup"
            aria-labelledby="ad-len"
            aria-describedby="ad-len-say"
          >
            {list.map((o) => (
              <label key={o.versionId}>
                <input
                  type="radio"
                  name="ad-length"
                  checked={offer?.versionId === o.versionId}
                  onChange={(e) => {
                    const at = spotOf(
                      e.currentTarget.parentElement!.querySelector('strong')!,
                    );
                    change(() => draft.pick(o.versionId));
                    carry(
                      at,
                      home.current?.querySelector<HTMLElement>(
                        '.ad-method:not([hidden]) .ad-foot [data-carry="price"]',
                      ) ?? null,
                      420,
                    );
                  }}
                />
                <span>{lengthOf(o, l)}</span>
                <strong dir="ltr">{price(o)}</strong>
              </label>
            ))}
            <Ring on={offer?.versionId ?? null} />
          </div>
          <p id="ad-len-say" className="ad-say" aria-live="polite">
            {bad === 'length' ? t.m.pickLength : ''}
          </p>
        </div>
      ) : (
        <div className="ad-field" data-flip="lengths">
          <div className="ad-label">
            <span>{t.m.length}</span>
          </div>
          <p className="ad-later">{t.m.lengthLater}</p>
        </div>
      )}
      {offer ? (
        <div className="ad-pay lrs" data-flip="pay">
          <Payment draft={draft} change={paying} />
        </div>
      ) : null}
    </div>
  );
}

/** The amount and what it is for, in the last line of the modal. */
export function Sum({ draft, l }: { draft: Draft; l: Locale }) {
  const t = wordsFor(l);
  const o = draft.offer;
  if (!o) return null;
  return (
    <p className="ad-sum">
      <strong dir="ltr" data-carry="price">
        {amountText(o.priceMinor, o.currency)} <small>{o.currency}</small>
      </strong>
      <span>
        <bdi>{o.nameEn}</bdi>
        {t.comma}
        {lengthOf(o, l)}
      </span>
    </p>
  );
}
