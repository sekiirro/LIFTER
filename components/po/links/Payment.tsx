'use client';

/** How the price is paid: in full, in two, or any plan that adds up. */
import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Amount } from './fields';
import { amountText, moneyIn, useDays, useWords, type Draft } from './logic';
import { play } from './motion';
import { css } from './parts';
import { canAdd, maxAmount, stepOf, type Mode, type Part } from './plan';
import { copyFor } from './copy';
import { Seg } from './ui';

/** Where each payment starts and ends, in hundredths of the price. */
const spans = (parts: readonly Part[]) => {
  const all = parts.reduce((s, p) => s + p.amount, 0n) || 1n;
  let at = 0n;
  return parts.map((p) => {
    const from = Number((at * 100_000n) / all) / 1000;
    at += p.amount;
    return { from, size: Number((at * 100_000n) / all) / 1000 - from };
  });
};

/** The price as one bar, cut where the payments are. With `onMove`, the cuts can be dragged. */
export function Shares({
  parts,
  ids,
  step = 1n,
  currency,
  onMove,
}: {
  parts: readonly Part[];
  ids?: readonly number[];
  step?: bigint;
  currency: string;
  onMove?: (i: number, first: bigint) => void;
}) {
  const { t, locale } = useWords();
  const bar = useRef<HTMLDivElement>(null);
  const [held, hold] = useState<number | null>(null);
  const cuts = spans(parts);
  /* The first cut is made where it belongs; only a payment added later grows in from the end. */
  useEffect(() => {
    bar.current!.dataset.live = '';
  }, []);
  const all = parts.reduce((s, p) => s + p.amount, 0n);
  const move = (e: PointerEvent, i: number) => {
    const r = bar.current!.getBoundingClientRect();
    const x = locale === 'ar' ? r.right - e.clientX : e.clientX - r.left;
    const before = parts.slice(0, i).reduce((s, p) => s + p.amount, 0n);
    const at =
      (all *
        BigInt(Math.round(Math.min(1, Math.max(0, x / r.width)) * 10_000))) /
      10_000n;
    onMove!(i, ((at - before) / step) * step || step);
  };
  return (
    <div className="rx-shares" ref={bar} data-held={held !== null || undefined}>
      {cuts.map((s, i) => (
        <span
          key={ids?.[i] ?? i}
          className="rx-share"
          style={css({ '--from': s.from, '--size': s.size, '--n': i })}
          data-last={i === cuts.length - 1 || undefined}
        />
      ))}
      {onMove
        ? cuts.slice(0, -1).map((s, i) => {
            const both = parts[i]!.amount + parts[i + 1]!.amount;
            const now = parts[i]!.amount;
            const by = (n: bigint) => {
              const to = now + n;
              onMove(i, to < 1n ? 1n : to >= both ? both - 1n : to);
            };
            return (
              <span
                key={i}
                role="slider"
                tabIndex={0}
                className="rx-joint"
                aria-label={t.moveJoint(i + 1, i + 2)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round((Number(now) / Number(both)) * 100)}
                data-held={held === i || undefined}
                style={css({ '--from': s.from + s.size })}
                aria-valuetext={`${amountText(now, currency)}, ${amountText(parts[i + 1]!.amount, currency)}`}
                onPointerDown={(e) => {
                  if (e.button) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  hold(i);
                }}
                onPointerMove={(e) => held === i && move(e, i)}
                onPointerUp={() => hold(null)}
                onPointerCancel={() => hold(null)}
                onKeyDown={(e) => {
                  const rtl = locale === 'ar';
                  const n =
                    e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ||
                    e.key === 'ArrowUp'
                      ? step
                      : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ||
                          e.key === 'ArrowDown'
                        ? -step
                        : 0n;
                  if (!n) return;
                  e.preventDefault();
                  by(e.shiftKey ? n * 10n : n);
                }}
              >
                {/* Both sides of the cut, while it moves. */}
                <span aria-hidden dir={locale === 'ar' ? 'rtl' : 'ltr'}>
                  <bdi>{amountText(now, currency)}</bdi>
                  <bdi>{amountText(parts[i + 1]!.amount, currency)}</bdi>
                </span>
              </span>
            );
          })
        : null}
    </div>
  );
}

function Days({
  n,
  value,
  onChange,
}: {
  n: number;
  value: number;
  onChange: (to: number) => void;
}) {
  const { t } = useWords();
  const input = useRef<HTMLInputElement>(null);
  const props = useDays({ value, onChange });
  const step = (by: number) => {
    onChange(value + by);
    if (input.current)
      play(
        input.current,
        [
          { opacity: 0.2, transform: `translateY(${by > 0 ? 8 : -8}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 180, easing: 'cubic-bezier(0.23,1,0.32,1)' },
      );
  };
  return (
    <span className="rx-days">
      <button type="button" aria-label={t.fewerDays} onClick={() => step(-5)}>
        <Minus size={15} aria-hidden />
      </button>
      <input ref={input} {...props} aria-label={t.daysOf(n)} />
      <button type="button" aria-label={t.moreDays} onClick={() => step(5)}>
        <Plus size={15} aria-hidden />
      </button>
    </span>
  );
}

/** A price in one piece, in two, or cut as you like: the same bar as below, small. */
export function Cut({ at }: { at: number[] }) {
  const ends = [0, ...at, 100];
  return (
    <svg
      className="rx-cut"
      viewBox="0 0 24 8"
      width="24"
      height="8"
      aria-hidden
    >
      {ends.slice(1).map((to, i) => (
        <rect
          key={to}
          x={ends[i]! * 0.24 + (i ? 0.8 : 0)}
          width={(to - ends[i]!) * 0.24 - (i ? 0.8 : 0) - (to < 100 ? 0.8 : 0)}
          height="8"
          rx="2"
          opacity={1 - i * 0.28}
        />
      ))}
    </svg>
  );
}
/** The lid lifts when it is pointed at, so what it does is clear before it is pressed. */
const Bin = () => (
  <svg
    className="rx-bin"
    viewBox="0 0 20 20"
    width="20"
    height="20"
    aria-hidden
  >
    <path d="M4.900 7.200l.7 8.100a1.700 1.700 0 0 0 1.700 1.500h5.400a1.700 1.700 0 0 0 1.700-1.500l.7-8.100" />
    <path d="M8.300 9.900v4M11.700 9.900v4" />
    <path d="M3.600 5.200h12.800M7.700 5.200V4.400a1.200 1.200 0 0 1 1.200-1.200h2.200a1.200 1.200 0 0 1 1.200 1.200v.8" />
  </svg>
);

export function Payment({
  draft,
  change,
}: {
  draft: Draft;
  /** Runs a change and moves everything it displaces. */
  change: (fn: () => void) => void;
}) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const { plan, price, currency, unit, divisible } = draft;
  const { parts } = plan;
  /* A payment keeps its place on screen through every change, so removing the second one removes that row. */
  const [ids, setIds] = useState<{ list: number[]; next: number }>({
    list: [0],
    next: 1,
  });
  let list = ids.list;
  if (list.length !== parts.length) {
    let { next } = ids;
    list = list.slice(0, parts.length);
    while (list.length < parts.length) list.push(next++);
    setIds({ list, next });
  }
  const step = stepOf(price, unit);
  const many = parts.length > 1;
  const add = useRef<HTMLButtonElement>(null);
  return (
    <section className="rx-pay" aria-label={t.payment}>
      <div className="rx-pay-top">
        <h3>{t.payment}</h3>
        {divisible ? null : (
          <small>{price < 2n ? t.tooSmall : t.noSplit}</small>
        )}
      </div>
      {divisible ? (
        <Seg<Mode>
          calm
          fill
          className="rx-modes"
          label={t.payment}
          value={plan.mode}
          onChange={(m) => change(() => draft.mode(m))}
          options={[
            { key: 'full', text: t.plan.full, glyph: <Cut at={[]} /> },
            { key: 'split', text: t.plan.split, glyph: <Cut at={[50]} /> },
            {
              key: 'custom',
              text: t.plan.custom,
              glyph: <Cut at={[46, 72]} />,
            },
          ]}
        />
      ) : null}
      <div className="rx-plan">
        {many ? (
          <div data-flip="shares">
            <Shares
              parts={parts}
              ids={list}
              step={step}
              currency={currency}
              onMove={draft.joint}
            />
          </div>
        ) : null}
        <ol className="rx-parts" data-many={many || undefined}>
          {parts.map((p, i) => (
            <li key={list[i]} data-flip={`part-${list[i]}`}>
              <i style={css({ '--n': i })} aria-hidden />
              <Amount
                n={i + 1}
                value={p.amount}
                currency={currency}
                step={step}
                max={maxAmount(parts)}
                fixed={!many}
                draft={draft}
              />
              {i ? (
                <span className="rx-due">
                  <Days
                    n={i + 1}
                    value={p.days}
                    onChange={(d) => draft.days(i, d)}
                  />
                  <span>{t.afterUnit(p.days)}</span>
                  <span aria-hidden>{t.dayWord(p.days)}</span>
                </span>
              ) : (
                <span className="rx-due">
                  <span>{t.onApproval}</span>
                </span>
              )}
              {i && plan.mode === 'custom' ? (
                <button
                  type="button"
                  className="rx-icon"
                  data-bin
                  aria-label={t.removePart(i + 1)}
                  data-hint={c.removePayment}
                  onClick={() => {
                    change(() => {
                      setIds((old) => ({
                        ...old,
                        list: old.list.filter((_, k) => k !== i),
                      }));
                      draft.remove(i);
                    });
                    add.current?.focus({ preventScroll: true });
                  }}
                >
                  <Bin />
                </button>
              ) : null}
            </li>
          ))}
        </ol>
        {plan.mode === 'custom' ? (
          <div className="rx-plan-end" data-flip="plan-end">
            <button
              ref={add}
              type="button"
              className="rx-text-btn"
              aria-disabled={!canAdd(parts) || undefined}
              onClick={() => canAdd(parts) && change(draft.add)}
            >
              <Plus size={16} aria-hidden />
              {t.addPart}
            </button>
            <small aria-live="polite">
              <Check size={15} strokeWidth={2.6} aria-hidden />
              {t.addsUp(moneyIn(price, currency), parts.length)}
            </small>
          </div>
        ) : null}
      </div>
      {many ? <small className="rx-from">{c.fromActivation}</small> : null}
    </section>
  );
}
