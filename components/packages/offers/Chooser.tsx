'use client';

/** Every package on sale: a level reads along its lengths. Two marks travel here, one for each place above. */
import type { CSSProperties } from 'react';
import { twinOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { num, wordsFor } from './words';

/** [from, how many] for every stretch without a gap. */
function runsOf(sold: boolean[]) {
  const out: [number, number][] = [];
  sold.forEach((yes, i) => {
    if (!yes) return;
    if (sold[i - 1]) out.at(-1)![1] += 1;
    else out.push([i, 1]);
  });
  return out;
}
export function Chooser({ desk, l }: { desk: Desk; l: Locale }) {
  const t = wordsFor(l);
  const { offers, levels, lengths, pair, hand, take } = desk;
  if (offers.length < 2) return null;
  const at = (level: number, days: number): Offer | null => {
    const here = offers.filter((o) => o.level === level && o.days === days);
    return here.find((o) => !o.season) ?? here[0] ?? null;
  };
  return (
    <section className="of-all">
      <h2>{t.choose}</h2>
      <div
        className="of-grid"
        style={
          {
            '--cols': lengths.length,
            '--rows': levels.length,
          } as CSSProperties
        }
      >
        <div className="of-lens" aria-hidden>
          {lengths.map((d) => (
            <span
              key={d}
              data-on={pair.some((o) => o?.days === d) || undefined}
            >
              {t.length(d)}
            </span>
          ))}
        </div>
        <div className="of-names">
          {levels.map((x) => (
            <span
              key={x}
              data-on={pair.some((o) => o?.level === x) || undefined}
            >
              <bdi>{desk.shelf.levels[x]}</bdi>
            </span>
          ))}
        </div>
        <div className="of-cells">
          {levels.flatMap((x, y) =>
            runsOf(lengths.map((d) => !!at(x, d))).map(([from, n]) => (
              <i
                key={`${x}-${from}`}
                className="of-run"
                style={{ '--x': from, '--y': y, '--n': n } as CSSProperties}
                aria-hidden
              />
            )),
          )}
          {pair.map((o, i) =>
            o ? (
              <i
                key={i}
                className="of-spot"
                data-hand={i === hand || undefined}
                style={
                  {
                    '--x': lengths.indexOf(o.days),
                    '--y': levels.indexOf(o.level),
                  } as CSSProperties
                }
                aria-hidden
              />
            ) : null,
          )}
          {levels.flatMap((x) =>
            lengths.map((d) => {
              const o = at(x, d);
              if (!o)
                return (
                  <span
                    key={`${x}${d}`}
                    role="img"
                    aria-label={`${desk.shelf.levels[x]} ${t.length(d)}: ${t.notSold}`}
                  />
                );
              const twin = o.season ? null : twinOf(o, offers);
              const held = pair.findIndex(
                (y) => y?.level === x && y.days === d,
              );
              return (
                <button
                  key={`${x}${d}`}
                  type="button"
                  className="of-cell"
                  aria-pressed={held === hand}
                  data-held={held < 0 ? undefined : held === hand ? 'link' : ''}
                  aria-label={`${t.pick(o)}${twin ? `، ${t.offerPrice} ${num(twin.minor)}` : ''}`}
                  onClick={() => take(held < 0 ? o : pair[held]!)}
                >
                  <b dir="ltr">{num(o.minor)}</b>
                  {twin || o.season ? (
                    <small>
                      {t.hasOffer}{' '}
                      {twin ? <span dir="ltr">{num(twin.minor)}</span> : null}
                    </small>
                  ) : null}
                </button>
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}
