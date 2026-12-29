'use client';

/** Two lengths begin on one line. What the longer one adds is the piece the extra money buys. */
import { useRef, type CSSProperties, type PointerEvent } from 'react';
import { Gets, Head, LinkButton, Share } from './parts';
import { monthly, steps, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, num, spoken, wordsFor } from './words';

export function Runs({
  desk,
  l,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const { a, b, diff, offers, levels, lengths, take, hold } = desk;
  const rail = useRef<HTMLDivElement>(null);
  const on = useRef(false);
  if (!a) return null;
  const wide = Math.max(...lengths);
  const w = (n: number): CSSProperties => ({ ['--w' as string]: n / wide });
  const pull = (o: Offer, go: (x: Offer) => void, e: PointerEvent) => {
    const r = rail.current!.getBoundingClientRect();
    const x =
      ((l === 'ar' ? r.right - e.clientX : e.clientX - r.left) / r.width) *
      wide;
    const near = offers
      .filter((y) => y.level === o.level && !!y.season === !!o.season)
      .sort((p, q) => Math.abs(p.days - x) - Math.abs(q.days - x))[0];
    if (near && near.id !== o.id) go(near);
  };
  const run = (o: Offer, go: (x: Offer) => void, hand: boolean) => (
    <div className="of-run" data-hand={hand || undefined}>
      <div className="of-run-says">
        <span>
          <bdi>{o.name}</bdi> {t.length(o.days)}
        </span>
        <Money minor={o.minor} currency={o.currency} />
        <small>
          <span dir="ltr">{num(monthly(o))}</span> {t.aMonth}
        </small>
      </div>
      <div className="of-bar" style={w(o.days)}>
        <i
          onPointerDown={(e) => {
            on.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => on.current && pull(o, go, e)}
          onPointerUp={() => (on.current = false)}
        />
      </div>
    </div>
  );
  const [long, short] =
    diff && diff.of.days !== diff.than.days ? [diff.of, diff.than] : [];
  return (
    <main className="of of-runs">
      <Head desk={desk} t={t} />
      <section className="of-stage">
        <div className="of-say">
          {diff ? <p aria-live="polite">{spoken(diff, l)}</p> : null}
          <div className="of-acts">
            <LinkButton o={a} t={t} onLink={onLink} />
            <Share o={a} b={b} t={t} />
          </div>
        </div>
        <div className="of-rail" ref={rail}>
          {b ? run(b, hold, false) : null}
          {run(a, take, true)}
          {long && short ? (
            <div
              className="of-extra"
              style={{
                ['--from' as string]: short.days / wide,
                ['--w' as string]: long.days / wide,
              }}
            >
              <span>{t.extra(t.length(long.days - short.days))}</span>
            </div>
          ) : null}
          <div className="of-ticks">
            {lengths.map((d) => (
              <span key={d} style={w(d)}>
                {t.length(d)}
              </span>
            ))}
          </div>
        </div>
        <div className="of-range">
          {levels.map((x) => (
            <div key={x}>
              <h2>{desk.shelf.levels[x]}</h2>
              {[
                ...steps(offers, x),
                ...offers.filter((o) => o.level === x && o.season),
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={o.id === a.id}
                  data-other={o.id === b?.id || undefined}
                  onClick={() => take(o)}
                >
                  <span>{t.length(o.days)}</span>
                  <b dir="ltr">{num(o.minor)}</b>
                  {o.season ? (
                    <small>{t.season(o.season.last, desk.shelf.today)}</small>
                  ) : null}
                </button>
              ))}
            </div>
          ))}
        </div>
      </section>
      <Gets desk={desk} l={l} t={t} />
    </main>
  );
}
