'use client';

/** The month on one sheet of paper, for somebody who wasn't there: no client's name, and what is missing is said. */
import { Check, Copy, Printer } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { byDay, byPack, sumsOf, type Money } from '../model';
import { amount, whole, type Words } from '../words';
import { Close } from './Client';

export function Report({ w, money }: { w: Words; money: Money }) {
  const { t, monthName, date, shell } = w;
  const { month } = money;
  const s = sumsOf(month);
  const name = monthName(month.month);
  const packs = byPack(month);
  const days = byDay(month);
  const top = Math.max(1, ...days.map((d) => d.sums.net));
  const upTo =
    month.upTo < month.length
      ? t.asOf(date(`${month.month}-${month.upTo}`))
      : t.whole30(name);
  const [copied, setCopied] = useState(false);
  const lines = [
    [t.paid, whole(s.paid)],
    ...(s.back ? [[t.back, `−${whole(s.back)}`]] : []),
    [t.netShort, whole(s.net)],
    [t.fee, `${s.fee ? '−' : ''}${whole(s.fee)}`],
    [t.gym, amount(s.gym)],
  ] as const;
  const copy = async () => {
    const text = [
      `${shell.ws?.label ?? ''}, ${name} ${month.month.slice(0, 4)} ${w.rtl ? '،' : ','} ${upTo}`,
      ...lines.map(([a, b]) => `${a}: ${b}`),
      `${t.notIn}: ${t.notInSay}`,
      ...month.unrated.map(
        (x) => `${amount(x.minor, x.currency)} ${t.unrated}`,
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="re">
      <header className="cl-head">
        <div>
          <h2 tabIndex={-1}>{t.reportOf(name)}</h2>
          <p>{t.reportSay}</p>
        </div>
        <Close w={w} />
      </header>
      <article className="re-paper" data-print>
        <header>
          <div>
            <h3>
              <bdi>{shell.ws?.label}</bdi>
            </h3>
            <p>
              {name} {month.month.slice(0, 4)}
              {w.rtl ? '، ' : ', '}
              {upTo}
            </p>
          </div>
        </header>
        <p className="re-lead">
          <span>{t.gym}</span>
          <b dir="ltr">
            {whole(s.gym)}
            <small> EGP</small>
          </b>
        </p>
        <div className="re-bar" aria-hidden>
          <i data-k="gym" style={{ flexGrow: s.gym }} />
          <i data-k="fee" style={{ flexGrow: s.fee }} />
          {s.back ? <i data-k="back" style={{ flexGrow: s.back }} /> : null}
        </div>
        <dl className="re-sums">
          {lines.map(([a, b], i) => (
            <div key={a} data-last={i === lines.length - 1 || undefined}>
              <dt>{a}</dt>
              <dd dir="ltr">{b}</dd>
            </div>
          ))}
        </dl>
        <table role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t.packCol}
              </th>
              <th scope="col" role="columnheader">
                {t.collected}
              </th>
              <th scope="col" role="columnheader">
                {t.fee}
              </th>
              <th scope="col" role="columnheader">
                {t.gymHead}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {packs.map((p) => (
              <tr key={p.id} role="row">
                <th scope="row" role="rowheader">
                  <bdi dir="ltr">{p.name}</bdi>
                </th>
                <td dir="ltr" role="cell">
                  {whole(p.sums.net)}
                </td>
                <td dir="ltr" role="cell">
                  {whole(p.sums.fee)}
                </td>
                <td dir="ltr" role="cell">
                  {whole(p.sums.gym)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <figure>
          <figcaption>{t.bestDays}</figcaption>
          <div className="re-days" dir="ltr" aria-hidden>
            {days.map((d) => (
              <i
                key={d.day}
                style={
                  { '--v': Math.max(0, d.sums.net) / top } as CSSProperties
                }
                data-n={d.day === 1 || d.day % 5 === 0 ? d.day : undefined}
              />
            ))}
          </div>
        </figure>
        <footer>
          <p>
            <b>{t.notIn}:</b> {t.notInSay}
          </p>
          {month.unrated.map((x) => (
            <p key={x.currency}>
              <b dir="ltr">{amount(x.minor, x.currency)}</b> {t.unrated}
            </p>
          ))}
        </footer>
      </article>
      <div className="re-do">
        <button type="button" className="mn-do" onClick={() => window.print()}>
          <Printer size={18} aria-hidden />
          {t.print}
        </button>
        <button type="button" className="mn-chip" onClick={() => void copy()}>
          {copied ? (
            <Check size={17} strokeWidth={2.6} aria-hidden />
          ) : (
            <Copy size={17} aria-hidden />
          )}
          <span aria-live="polite">{copied ? t.copied : t.copy}</span>
        </button>
      </div>
    </div>
  );
}
