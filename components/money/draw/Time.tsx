'use client';

/**
 * B: in, and still out. Time is the ground. Up to today money stands on it; after today it is only drawn, and whoever is late
 * hangs under the day they should have paid. It starts from people, not from totals.
 */
import { Clock3 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { byDay, openTotal, sumsOf, type Money } from '../model';
import { amount, useWords, whole } from '../words';
import { Head, useSeen, useWidth } from './bits';

const AHEAD = 30;
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export function Time({ money }: { money: Money; read?: unknown }) {
  const w = useWords();
  const { t, rtl, date, weekday, monthName, to } = w;
  const { month, open } = money;
  const [host, W] = useWidth<HTMLElement>();
  const [ref, seen] = useSeen<HTMLElement>();
  const [at, setAt] = useState<number | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const phone = W > 0 && W < 760;
  const all = useMemo(() => sumsOf(month), [month]);
  const days = useMemo(() => byDay(month).slice(0, month.upTo), [month]);
  const ahead = open.coming.days.slice(0, phone ? 14 : AHEAD);
  const first = `${month.month}-01`;
  const past = phone ? days.slice(-14) : days;
  const n = past.length + ahead.length;
  const step = W / n;
  const H = phone ? 380 : 470;
  const ground = phone ? 236 : 300;
  const top = Math.max(
    ...days.map((d) => d.sums.net),
    ...ahead.map((d) => d[1]),
  );
  const room = ground - (phone ? 150 : 128);
  const high = (minor: number) => (minor / top) * room;
  const xOf = (i: number) => i * step + step / 2;
  const nowX = past.length * step;
  const skipped = days.length - past.length;
  /* What would have come in by the day somebody points at. */
  const until = useCallback(
    (i: number) =>
      i < past.length
        ? days.slice(0, skipped + i + 1).reduce((a, d) => a + d.sums.net, 0)
        : ahead.slice(0, i - past.length + 1).reduce((a, d) => a + d[1], 0),
    [past.length, days, ahead, skipped],
  );
  const iso =
    at === null
      ? null
      : at < past.length
        ? addDays(first, skipped + at)
        : ahead[at - past.length]![0];
  const late = open.late.list;
  return (
    <main className="mn" data-look="b">
      <Head w={w} money={money} />
      <section className="mb-stage" ref={host}>
        <i ref={ref} className="mb-watch" aria-hidden />
        <div className="mb-said">
          <p>
            <span>{t.gym}</span>
            <b dir="ltr">
              {whole(all.gym)}
              <small> EGP</small>
            </b>
            <em>
              {t.net(monthName(month.month))} <bdi>{whole(all.net)}</bdi>،{' '}
              {t.fee} <bdi>{whole(all.fee)}</bdi>
            </em>
          </p>
          <p data-out>
            <span>{t.out}</span>
            <b dir="ltr">
              {whole(openTotal(open))}
              <small> EGP</small>
            </b>
            <em>
              {t.coming} <bdi>{whole(open.coming.minor)}</bdi>، {t.undated}{' '}
              <bdi>{whole(open.undated.minor)}</bdi>
            </em>
          </p>
        </div>
        {W ? (
          <div
            className="mb-field"
            data-seen={seen || undefined}
            style={{ blockSize: H }}
            dir="ltr"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const i = Math.floor((e.clientX - box.left) / step);
              if (e.clientY - box.top < ground + 34)
                setAt(Math.max(0, Math.min(n - 1, i)));
              else setAt(null);
            }}
            onPointerLeave={() => setAt(null)}
          >
            <svg width={W} height={H} aria-hidden>
              <defs>
                <linearGradient
                  id="mb-l"
                  x1="0"
                  x2="0"
                  y1={ground - room}
                  y2={ground}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0" className="mn-s1" />
                  <stop offset="0.4" className="mn-s2" />
                  <stop offset="1" className="mn-s3" />
                </linearGradient>
              </defs>
              {past.map((d, i) => {
                const h = high(d.sums.net);
                return (
                  <g
                    key={d.day}
                    className="mb-col"
                    opacity={
                      at !== null && i > at && at < past.length ? 0.3 : 1
                    }
                    style={{ transitionDelay: `${i * 9}ms` }}
                  >
                    <rect
                      x={xOf(i) - step * 0.36}
                      width={step * 0.72}
                      y={ground - h}
                      height={h}
                      rx={3}
                      fill="url(#mb-l)"
                    />
                  </g>
                );
              })}
              {ahead.map(([day, m], k) => {
                const i = past.length + k;
                const h = high(m);
                return m ? (
                  <rect
                    key={day}
                    className="mn-hollow"
                    data-on={
                      (at !== null && at >= past.length && i <= at) || undefined
                    }
                    x={xOf(i) - step * 0.36}
                    width={step * 0.72}
                    y={ground - h}
                    height={h}
                    rx={3}
                  />
                ) : null;
              })}
              <line
                className="mn-ground"
                x1={0}
                x2={W}
                y1={ground + 0.5}
                y2={ground + 0.5}
              />
              <line
                className="mb-now"
                x1={nowX}
                x2={nowX}
                y1={ground - room - 34}
                y2={ground + 26}
              />
              {late.map((o, k) => {
                const x = xOf(past.length - 1 - o.late);
                return x > 0 ? (
                  <path
                    key={o.id}
                    className="mb-hang"
                    d={`M${x} ${ground + 30}C${x} ${ground + 46} ${nowX - (late.length - k) * 188 + 90} ${ground + 44} ${nowX - (late.length - k) * 188 + 90} ${ground + 62}M${x - step * 0.36} ${ground + 2}h${step * 0.72}`}
                  />
                ) : null;
              })}
            </svg>
            <span
              className="mb-today"
              style={{ left: nowX, top: ground - room - 62 }}
            >
              {t.today}
            </span>
            {past.map((d, i) =>
              d.day === 1 || d.day % 5 === 0 ? (
                <span
                  key={d.day}
                  className="mb-tick"
                  style={{ left: xOf(i), top: ground + 8 }}
                >
                  {d.day}
                </span>
              ) : null,
            )}
            {ahead.map(([day], k) => {
              const dd = Number(day.slice(8));
              return dd === 1 || dd % 5 === 0 ? (
                <span
                  key={day}
                  className="mb-tick"
                  style={{ left: xOf(past.length + k), top: ground + 8 }}
                >
                  {dd === 1 ? date(day) : dd}
                </span>
              ) : null;
            })}
            {iso && at !== null ? (
              <p
                className="mb-read"
                dir={rtl ? 'rtl' : 'ltr'}
                style={{
                  left: Math.max(110, Math.min(W - 110, xOf(at))),
                  top: ground - room - 34,
                }}
              >
                <span>{weekday(iso)}</span>
                <b>
                  {amount(
                    at < past.length
                      ? past[at]!.sums.net
                      : ahead[at - past.length]![1],
                  )}
                </b>
                <small>
                  {at < past.length ? t.net(monthName(month.month)) : t.coming}:{' '}
                  {amount(until(at))}
                </small>
              </p>
            ) : null}
            <ol className="mb-late" dir={rtl ? 'rtl' : 'ltr'}>
              {late.map((o, k) => {
                const x = phone ? 0 : xOf(past.length - 1 - o.late);
                const wide = 180;
                const left = nowX - (late.length - k) * (wide + 8);
                return (
                  <li
                    key={o.id}
                    data-open={who === o.id || undefined}
                    style={
                      phone
                        ? { position: 'static' }
                        : { left, top: ground + 62, inlineSize: wide }
                    }
                  >
                    <button
                      type="button"
                      aria-expanded={who === o.id}
                      onClick={() => setWho(who === o.id ? null : o.id)}
                    >
                      <b>
                        <bdi>{o.client}</bdi>
                      </b>
                      <span dir="ltr">{whole(o.minor)}</span>
                      <em>
                        <Clock3 size={13} strokeWidth={2.4} aria-hidden />
                        {t.lateBy(o.late)}
                      </em>
                    </button>
                    {who === o.id ? (
                      <Link
                        href={to(`/payments?open=${o.id}`)}
                        prefetch={false}
                      >
                        {t.record}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </section>
    </main>
  );
}
