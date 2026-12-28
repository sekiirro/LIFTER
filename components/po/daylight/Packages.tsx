'use client';

/** What it sells. Every package is a small sheet of the same light: as wide as it is long, standing on LIFTER's part of its price. */
import { Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  copies,
  MONEY,
  MONTHS,
  priced,
  type Price,
  type Sketch,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import type { Set } from './edit';
import { Fold } from './Fold';
import { Num } from './Num';
import { hemOf } from './Stage';
import { useDay } from './store';
import { css, newId, Seg } from './ui';
import { cash } from './words';

const LENGTHS: readonly number[] = MONTHS.map((m) => m * 30);
const wide = (days: number) =>
  Math.sqrt(Math.min(12, Math.max(0.6, days / 30)));
export function Packages({
  s,
  set,
  w,
  adding,
}: {
  s: Sketch;
  set: Set;
  w?: Workspace;
  adding?: number;
}) {
  const { locale, n, listing, port } = useDay();
  const [open, setOpen] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const [taking, setTaking] = useState<string | null>(null);
  /* The one that was open stays readable while its place closes. */
  const [last, setLast] = useState<string | null>(null);
  if (open && open !== last) setLast(open);
  const at = s.prices.find((p) => p.id === (open ?? last)) ?? null;
  const share = s.share ?? w?.high ?? 5;
  const put = (now: Partial<Price>) =>
    set({
      prices: s.prices.map((p) => (p.id === open ? { ...p, ...now } : p)),
    });
  const said = (days: number) =>
    LENGTHS.includes(days) ? n.month(days / 30) : n.day(days);
  const add = () => {
    const prev = s.prices.at(-1);
    const id = newId();
    const i = prev ? LENGTHS.indexOf(prev.days) : -1;
    set({
      prices: [
        ...s.prices,
        {
          id,
          en: prev?.en ?? '',
          ar: prev?.ar ?? '',
          days: LENGTHS[Math.min(LENGTHS.length - 1, i + 1)]!,
          amount: 0,
          money: prev?.money ?? 'EGP',
          fresh: true,
        },
      ],
    });
    setOpen(id);
  };
  /** Done with it. One nothing was said about is not kept, and what is missing from the others is now said. */
  const shut = () => {
    const p = s.prices.find((x) => x.id === open);
    if (p?.fresh) {
      const empty =
        !p.amount &&
        (!(p.en.trim() || p.ar.trim()) || s.prices.some((x) => x.id !== p.id));
      set({
        prices: empty
          ? s.prices.filter((x) => x.id !== p.id)
          : s.prices.map((x) =>
              x.id === p.id ? { ...x, fresh: undefined } : x,
            ),
      });
    }
    setOpen(null);
  };
  if ((adding ?? 0) !== asked) {
    setAsked(adding ?? 0);
    if (!s.prices.length) queueMicrotask(add);
  }
  const others = (listing?.likes ?? [])
    .filter((x) => x.id !== w?.id)
    .slice(0, 5);
  const take = async (id: string) => {
    setTaking(id);
    const d = await port.deal(id).catch(() => null);
    setTaking(null);
    if (d && d !== 'missing') set({ prices: copies(d.prices, newId) });
  };
  const cut = (p: Price) =>
    cash(
      +((p.amount * share) / 100).toFixed(p.amount * share < 1000 ? 1 : 0),
      p.money,
    );
  return (
    <>
      <div className="dl-packs" role="list">
        {s.prices.map((p) => {
          const bad = !p.fresh && !priced(p);
          return (
            <div
              key={p.id}
              role="listitem"
              style={css({
                '--m': wide(p.days),
                '--cut': `${Math.max(share ? 2 : 0, hemOf(share) * 0.5)}px`,
              })}
            >
              <button
                type="button"
                aria-expanded={open === p.id}
                data-bad={bad || undefined}
                data-fresh={p.fresh || undefined}
                onClick={() => (open === p.id ? shut() : setOpen(p.id))}
              >
                <span className="dl-pack-name">
                  <bdi>
                    {(locale === 'ar' ? p.ar || p.en : p.en || p.ar).trim() ||
                      n.unnamed}
                  </bdi>
                  <small>
                    {said(p.days)}
                    {p.promo ? <em>{n.promo}</em> : null}
                  </small>
                </span>
                <span className="dl-pack-sum" dir="ltr">
                  <b>
                    {p.amount
                      ? p.amount.toLocaleString('en-US', {
                          maximumFractionDigits: 2,
                        })
                      : p.fresh
                        ? '–'
                        : '0'}
                  </b>{' '}
                  <small>{p.money}</small>
                </span>
                <span className="dl-pack-cut">
                  {p.amount || !p.fresh
                    ? n.lifterGets(p.amount ? cut(p) : '0')
                    : '\u00a0'}
                </span>
              </button>
            </div>
          );
        })}
        <div
          role="listitem"
          data-add
          data-first={!s.prices.length || undefined}
        >
          <button type="button" onClick={add}>
            <Plus size={22} strokeWidth={2.1} aria-hidden />
            <span>
              <b>{s.prices.length ? n.addPackage : n.nobody}</b>
              {s.prices.length ? null : <small>{n.nobodyWhy}</small>}
            </span>
          </button>
        </div>
      </div>
      {!s.prices.length && others.length ? (
        <p className="dl-take">
          <span>{n.takeFrom}</span>
          {others.map((x) => (
            <button
              key={x.id}
              type="button"
              disabled={taking !== null}
              aria-busy={taking === x.id || undefined}
              onClick={() => void take(x.id)}
            >
              <bdi>{x.name}</bdi>
            </button>
          ))}
        </p>
      ) : null}
      <Fold on={!!open && !!at} onClose={shut}>
        {at ? (
          <div className="dl-pack-edit" key={at.id}>
            <div className="dl-pack-names">
              {(locale === 'ar'
                ? (['ar', 'en'] as const)
                : (['en', 'ar'] as const)
              ).map((k) => (
                <label key={k}>
                  <span>{k === 'ar' ? n.nameAr : n.name}</span>
                  <input
                    dir={k === 'ar' ? 'rtl' : 'ltr'}
                    lang={k}
                    value={at[k]}
                    maxLength={120}
                    autoFocus={!at[k] && locale === k}
                    onChange={(e) => put({ [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <div className="dl-pack-row">
              <span className="dl-pack-price">
                <span className="dl-label">{n.price}</span>
                <span className="dl-well">
                  <Num
                    value={at.amount || null}
                    none="0"
                    label={n.price}
                    max={9_999_999}
                    step={50}
                    decimals={2}
                    per={4}
                    bad={!at.amount && !at.fresh}
                    auto={Boolean(at.fresh && (at.en || at.ar))}
                    onChange={(amount) => put({ amount })}
                  />
                </span>
                <Seg
                  label={n.currency}
                  calm
                  value={at.money}
                  onChange={(money) => put({ money })}
                  options={MONEY.map((key) => ({ key, text: key }))}
                />
              </span>
              <span className="dl-pack-long">
                <span className="dl-label">{n.length}</span>
                <span role="radiogroup" aria-label={n.length}>
                  {LENGTHS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      role="radio"
                      aria-checked={days === at.days}
                      aria-label={n.month(days / 30)}
                      onClick={() => put({ days })}
                      style={css({ '--m': wide(days) })}
                    >
                      <i />
                      {days / 30}
                    </button>
                  ))}
                  <small>
                    {LENGTHS.includes(at.days)
                      ? n.month(at.days / 30).replace(/^[\d,]+\s/, '')
                      : said(at.days)}
                  </small>
                </span>
              </span>
              <span className="dl-pack-end">
                <button
                  type="button"
                  className="dl-quiet"
                  onClick={() => {
                    setOpen(null);
                    set({ prices: s.prices.filter((x) => x.id !== at.id) });
                  }}
                >
                  <Trash2 size={16} strokeWidth={2} aria-hidden />
                  {n.remove}
                </button>
                <button
                  type="button"
                  className="wx-btn"
                  data-small
                  onClick={shut}
                >
                  {n.done}
                </button>
              </span>
            </div>
            {at.money !== 'EGP' || (w && at.offer) ? (
              <p className="dl-hint">
                {at.money !== 'EGP' ? n.rate : null}
                {w && at.offer ? (
                  <Link href={port.to(w.id, 'packages')}>{n.more_}</Link>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}
      </Fold>
    </>
  );
}
