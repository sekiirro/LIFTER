'use client';

/**
 * What hasn't come in. It stands on the bare page, beside the month and never inside it: people first, then the three kinds on
 * the month's own scale. Nothing here is filled, because nothing here is money yet.
 */
import { CircleAlert, Clock3 } from 'lucide-react';
import Link from 'next/link';
import { openTotal, type Money } from '../model';
import { whole, type Words } from '../words';

export type Part = {
  key: string;
  label: string;
  minor: number;
  count: number;
  start: number;
  wide: number;
};
export function Outside({
  w,
  money,
  parts,
  strip,
  foot,
  size,
}: {
  w: Words;
  money: Money;
  parts: Part[];
  strip: number;
  foot: number;
  size: 'small' | 'mid' | 'wide';
}) {
  const wide = size === 'wide';
  const { t, to } = w;
  const { open } = money;
  const { late } = open;
  const shown = late.list.slice(0, size === 'small' ? 2 : 4);
  return (
    <section
      className="mn-out"
      style={wide ? { paddingBlockStart: 14 } : undefined}
    >
      <header>
        <h2>{t.out}</h2>
        <b dir="ltr">
          {whole(openTotal(open))}
          <small> EGP</small>
        </b>
      </header>
      {late.count ? (
        <>
          <p className="mn-late-h">
            <CircleAlert size={17} strokeWidth={2.3} aria-hidden />
            <span>
              {[
                late.count > late.today
                  ? t.lateN(late.count - late.today)
                  : null,
                late.today ? t.dueToday(late.today) : null,
              ]
                .filter(Boolean)
                .join(w.rtl ? '، ' : ', ')}
            </span>
            <b dir="ltr">{whole(late.minor)}</b>
          </p>
          <ul className="mn-owed">
            {shown.map((o) => (
              <li key={o.id}>
                <Link href={to(`/payments?open=${o.id}`)} prefetch={false}>
                  <b>
                    <bdi>{o.client}</bdi>
                  </b>
                  <small data-today={o.late === 0 || undefined}>
                    <Clock3 size={13} strokeWidth={2.4} aria-hidden />
                    <span aria-hidden>{t.daysLate(o.late)}</span>
                    <span className="mn-sr">{t.lateBy(o.late)}</span>
                  </small>
                  <span dir="ltr">{whole(o.minor)}</span>
                  <em>{t.record}</em>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mn-late-h" data-none>
          {t.nobody}
        </p>
      )}
      <div
        className="mn-strip"
        style={
          wide
            ? {
                position: 'absolute',
                insetBlockStart: foot - strip,
                blockSize: strip,
              }
            : { blockSize: strip }
        }
        aria-hidden
      >
        {parts.map((x) => (
          <i
            key={x.key}
            data-k={x.key}
            style={{ insetInlineStart: x.start, inlineSize: x.wide }}
          />
        ))}
      </div>
      <dl
        className="mn-pots"
        style={
          wide ? { position: 'absolute', insetBlockStart: foot + 8 } : undefined
        }
      >
        {parts
          .filter((x) => x.key !== 'late')
          .map((x) => (
            <div key={x.key} style={{ insetInlineStart: x.start }}>
              <dt>{x.label}</dt>
              <dd dir="ltr">{whole(x.minor)}</dd>
            </div>
          ))}
      </dl>
      <Link className="mn-link" href={to('/payments')} prefetch={false}>
        {t.openAll}
      </Link>
    </section>
  );
}
