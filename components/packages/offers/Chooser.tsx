'use client';

/** Every package on sale: a level reads along its lengths. Two marks travel here, one for each place above. */
import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Tag } from 'lucide-react';
import {
  calledAt,
  differ,
  lengthOf,
  twinOf,
  type Locale,
  type Offer,
} from './model';
import type { Desk } from './shelf';
import { num, spoken, wordsFor } from './words';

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
  const { offers, levels, lengths, pair, hand, take, a } = desk;
  /* What the pointer or the keyboard stands on. It is only told here; the link stays where it is. */
  const [near, setNear] = useState<Offer | null>(null);
  if (offers.length < 2) return null;
  const at = (level: number, d: Offer): Offer | null => {
    const here = offers.filter(
      (o) => o.level === level && lengthOf(o) === lengthOf(d),
    );
    return here.find((o) => !o.season) ?? here[0] ?? null;
  };
  /* One stop for Tab; the arrows walk the lengths and the levels, over what isn't sold. */
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>('.of-cell');
    const side = l === 'ar' ? -1 : 1;
    const by = {
      ArrowRight: [side, 0],
      ArrowLeft: [-side, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
    }[e.key];
    if (!from || !by) return;
    e.preventDefault();
    let [x, y] = [Number(from.dataset.x), Number(from.dataset.y)];
    for (;;) {
      x += by[0]!;
      y += by[1]!;
      if (x < 0 || y < 0 || x >= lengths.length || y >= levels.length) return;
      const to = e.currentTarget.querySelector<HTMLElement>(
        `[data-x="${x}"][data-y="${y}"]`,
      );
      if (to) return to.focus();
    }
  };
  const peek = near && a && near.id !== a.id && offers.includes(near);
  return (
    <section className="of-all">
      <div className="of-all-head">
        <h2>{t.choose}</h2>
        <p data-on={peek || undefined} aria-hidden>
          {peek ? spoken(differ(near, a), l, desk.shelf.levels) : null}
        </p>
      </div>
      <div
        className="of-grid"
        data-wide={offers.some((o) => num(o.minor).length > 7) || undefined}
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
              key={lengthOf(d)}
              data-on={
                pair.some((o) => o && lengthOf(o) === lengthOf(d)) || undefined
              }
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
        <div className="of-cells" onKeyDown={walk}>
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
                key={`${i}${o.level}${lengthOf(o)}`}
                className="of-spot"
                data-hand={i === hand || undefined}
                style={
                  {
                    '--x': lengths.findIndex(
                      (d) => lengthOf(d) === lengthOf(o),
                    ),
                    '--y': levels.indexOf(o.level),
                  } as CSSProperties
                }
                aria-hidden
              />
            ) : null,
          )}
          {levels.flatMap((x, y) =>
            lengths.map((d, i) => {
              const o = at(x, d);
              if (!o)
                return (
                  <span key={`${x}${lengthOf(d)}`} className="of-none">
                    {t.notSold}
                  </span>
                );
              const twin = o.season ? null : twinOf(o, offers);
              const held = pair.findIndex(
                (z) => z?.level === x && lengthOf(z) === lengthOf(d),
              );
              /* The price that is applied above is the one that stands here. */
              const told = held < 0 ? o : pair[held]!;
              const other =
                twin && !told.season
                  ? [
                      t.offerPrice,
                      num(twin.minor),
                      calledAt(twin, o, desk.shelf.levels[x]),
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : null;
              return (
                <button
                  key={`${x}${lengthOf(d)}`}
                  type="button"
                  className="of-cell"
                  aria-pressed={held === hand}
                  data-held={held < 0 ? undefined : held === hand ? 'link' : ''}
                  aria-label={`${t.pick(told)}${other ? `${t.comma} ${other}` : ''}`}
                  data-x={i}
                  data-y={y}
                  tabIndex={held === hand ? 0 : -1}
                  onPointerEnter={(e) =>
                    e.pointerType === 'mouse' && setNear(o)
                  }
                  onPointerLeave={() => setNear(null)}
                  onFocus={() => setNear(o)}
                  onBlur={() => setNear(null)}
                  onClick={() => {
                    setNear(null);
                    take(told);
                  }}
                >
                  <span className="of-label">
                    <bdi>{desk.shelf.levels[told.level]}</bdi> {t.length(told)}
                  </span>
                  <b dir="ltr">{num(told.minor)}</b>
                  {told.season ? (
                    <small>
                      <Tag size={12} aria-hidden />
                      {t.offer}
                    </small>
                  ) : twin ? (
                    <small>
                      <Tag size={12} aria-hidden />
                      <span dir="ltr">{num(twin.minor)}</span>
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
