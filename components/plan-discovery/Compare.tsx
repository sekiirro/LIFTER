'use client';

/*
 * Two plans on one table. The first leaves its place in the list and sits here, so there is one obvious thing left to do:
 * choose the second. Each keeps one letter, one colour and one side everywhere: on its card, its day, its foods and its button.
 * Behaviour after 21st.dev's Two-Plan Diff (@dhxwhy) and Spec Sheet (@isaiahbjork); the ribbon is the approved Dashboard's own figure.
 */
import { ArrowDown, ArrowLeft, Equal, X } from 'lucide-react';
import { animate } from 'motion/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Match } from '../../lib/plan-discovery/types';
import { discoveryCopy, num, type Locale } from './copy';
import { FoodGlyph } from './art';
import { cap, css, GoalWord, MACRO, wayOf } from './kit';
import { useOpenDocuments } from './use-document';
import { diffOf, spansOf, type Change, type PlanDiff } from './diff';
import { apart } from './figures';
import { lightOf } from './hours';
import { calm } from './move';
import type { RoomState } from './Room';
import { Plates } from './Row';
import { FaceOff, Keep, Mark } from './signs';
import { Turn } from './Turn';
import { say } from './say';

type Kind = 'changed' | 'a' | 'b' | 'same';
const kindOf = (c: Change): Kind =>
  c.kind === 'more' || c.kind === 'less' ? 'changed' : c.kind;

export function Compare({
  a,
  b,
  state,
  max,
  onClose,
}: {
  a: Match;
  b: Match | null;
  state: RoomState;
  max: number;
  onClose: () => void;
}) {
  const { d, held, mode, actions, onDetails } = state;
  const c = discoveryCopy(d.locale);
  const t = say(d.locale);
  const [hot, setHot] = useState<string | null>(null);
  const [only, setOnly] = useState<Kind | null>(null);
  const docs = useOpenDocuments(
    d.port,
    b
      ? [
          { entry: a.entry, version: a.version.version },
          { entry: b.entry, version: b.version.version },
        ]
      : [],
    d.locale,
  );
  const [docA, docB] = [docs[0] ?? null, docs[1] ?? null];
  const diff = useMemo(
    () => (b ? diffOf(a.version, b.version, docA, docB) : null),
    [a, b, docA, docB],
  );
  const swap = () => {
    if (b) {
      setHot(null);
      held.setPinned(b);
      held.setFacing({ other: a, from: null });
    }
  };
  const side = (m: Match, which: 'a' | 'b') => {
    const letter = which === 'a' ? t.A : t.B;
    const doc = which === 'a' ? docA : docB;
    const mine = m.entry.source === 'templates';
    const use = (from: DOMRect) =>
      mode === 'lab'
        ? doc && held.applyPlan(m.entry, m.version.version, doc)
        : mine
          ? actions?.assign(m.entry, from)
          : undefined;
    return (
      <article
        key={m.entry.id}
        className="d3-duelist"
        data-side={which}
        data-figure={m.entry.id}
        data-host={`side-${which}${b ? 2 : 1}`}
        aria-label={`${which === 'a' ? t.first : t.second}: ${m.entry.name}`}
      >
        <i className="d3-letter" aria-hidden>
          {letter}
        </i>
        <span data-part="mark">
          <Mark
            source={m.entry.source}
            name={m.entry.name}
            goal={m.entry.goal}
            size={44}
          />
        </span>
        <div>
          <h3 className="d3-own" data-part="name" dir={wayOf(m.entry.name)}>
            <bdi>{m.entry.name}</bdi>
          </h3>
          <small data-part="meta">
            {mine ? t.template : t.clientPlan}
            <GoalWord goal={m.entry.goal} locale={d.locale} size={14} />
          </small>
        </div>
        <p>
          <b data-part="kcal">
            <bdi>{num(m.version.days[0]!.all.kcal)}</bdi>
          </b>
          <small>{c.kcal}</small>
        </p>
        {b ? (
          mode === 'lab' || mine ? (
            <button
              type="button"
              className="d3-use"
              onClick={(e) => use(e.currentTarget.getBoundingClientRect())}
            >
              <i className="d3-letter" data-small>
                {letter}
              </i>{' '}
              {t.use}
              <span className="sr-only">: {m.entry.name}</span>
            </button>
          ) : (
            <button
              type="button"
              className="d3-use"
              onClick={(e) =>
                onDetails(m, e.currentTarget.getBoundingClientRect())
              }
            >
              <Keep size={18} />
              {c.saveTemplate}
            </button>
          )
        ) : (
          <Plates version={m.version} max={max} locale={d.locale} />
        )}
      </article>
    );
  };
  return (
    <section
      className="d3-compare"
      data-two={b ? '' : undefined}
      data-board="compare"
      aria-label={t.compare}
      onPointerLeave={() => setHot(null)}
    >
      <header>
        <h2>
          <FaceOff size={21} />
          {t.compare}
        </h2>
        {diff && diff.ready && (
          <div className="d3-legend" role="group" aria-label={t.minus}>
            {(
              [
                ['changed', t.changed],
                ['a', t.onlyIn(t.A)],
                ['b', t.onlyIn(t.B)],
                ['same', t.same],
              ] as const
            ).map(([kind, text]) => (
              <button
                key={kind}
                type="button"
                data-kind={kind}
                aria-pressed={only === kind}
                disabled={!diff.count[kind]}
                onClick={() => setOnly(only === kind ? null : kind)}
              >
                <KindMark kind={kind} locale={d.locale} />
                {text}
                <b>{num(diff.count[kind])}</b>
              </button>
            ))}
          </div>
        )}
        <button type="button" className="d3-end" onClick={onClose}>
          <span>{t.endCompare}</span>
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="d3-duel">
        {side(a, 'a')}
        {b && diff ? (
          <Spine a={a} b={b} locale={d.locale} onSwap={swap} />
        ) : (
          <div className="d3-slot" role="status">
            <i className="d3-letter" data-side="b" aria-hidden>
              {t.B}
            </i>
            <div>
              <b>{t.chooseSecond}</b>
              <small>{t.chooseHow}</small>
            </div>
            <ArrowDown size={20} aria-hidden />
          </div>
        )}
        {b && side(b, 'b')}
      </div>
      {b && diff && (
        <div className="d3-table">
          <Lane
            which="a"
            m={a}
            diff={diff}
            hot={hot}
            onHot={setHot}
            locale={d.locale}
          />
          <Ribbons diff={diff} hot={hot} locale={d.locale} />
          <Lane
            which="b"
            m={b}
            diff={diff}
            hot={hot}
            onHot={setHot}
            locale={d.locale}
          />
        </div>
      )}
      {b && diff && (
        <div className="d3-under">
          <Meals
            diff={diff}
            hot={hot}
            onHot={setHot}
            only={only}
            locale={d.locale}
          />
        </div>
      )}
    </section>
  );
}
/** 160 → 140 g: the measure is said once when it is the same. */
const once = (a: string, b: string) => {
  const [x, y] = [a.split(' '), b.split(' ')];
  return x.length === 2 && y.length === 2 && x[1] === y[1] ? x[0] : a;
};
function KindMark({ kind, locale }: { kind: Kind; locale: Locale }) {
  const t = say(locale);
  if (kind === 'a' || kind === 'b')
    return (
      <i className="d3-letter" data-side={kind} data-small aria-hidden>
        {kind === 'a' ? t.A : t.B}
      </i>
    );
  return (
    <i className="d3-kind" data-kind={kind} aria-hidden>
      {kind === 'same' ? (
        <Equal size={13} strokeWidth={2.6} />
      ) : (
        <FaceOff size={13} />
      )}
    </i>
  );
}

/** What separates them, between them. Each bar grows towards the plan it belongs to. */
function Spine({
  a,
  b,
  locale,
  onSwap,
}: {
  a: Match;
  b: Match;
  locale: Locale;
  onSwap: () => void;
}) {
  const c = discoveryCopy(locale);
  const t = say(locale);
  const [x, y] = [a.version.days[0]!.all, b.version.days[0]!.all];
  const kcal = apart(x.kcal, y.kcal);
  return (
    <div className="d3-spine">
      <p>
        <b>
          <Turn value={kcal} sign />
        </b>
        <small>
          {kcal
            ? `${c.kcal}، ${kcal > 0 ? t.moreIn : t.lessIn}`.replace(
                '،',
                locale === 'ar' ? '،' : ',',
              )
            : t.equal}
        </small>
      </p>
      <dl>
        {MACRO.map((k) => {
          const top = Math.max(x[k], y[k], 1);
          return (
            <div key={k}>
              <dd data-side="a">
                <i style={css({ '--v': x[k] / top })} />
                <Turn value={Math.round(x[k])} />
              </dd>
              <dt>
                {cap(c[k])}
                <b data-none={!apart(x[k], y[k]) || undefined}>
                  <Turn value={apart(x[k], y[k])} sign />
                </b>
              </dt>
              <dd data-side="b">
                <i style={css({ '--v': y[k] / top })} />
                <Turn value={Math.round(y[k])} />
              </dd>
            </div>
          );
        })}
      </dl>
      <button
        type="button"
        className="d3-swap"
        onClick={onSwap}
        title={t.swapSides}
        aria-label={t.swapSides}
      >
        <FaceOff size={18} />
      </button>
    </div>
  );
}

function Lane({
  which,
  m,
  diff,
  hot,
  onHot,
  locale,
}: {
  which: 'a' | 'b';
  m: Match;
  diff: PlanDiff;
  hot: string | null;
  onHot: (key: string | null) => void;
  locale: Locale;
}) {
  const t = say(locale);
  const max = Math.max(diff.totals.a, diff.totals.b, 1);
  const sides = diff[which];
  const keyOf = (at: number) =>
    diff.meals.find((x) => x[which]?.at === at)?.key ?? '';
  return (
    <div className="d3-lane" data-side={which} data-figure={m.entry.id}>
      <i className="d3-letter" data-small aria-hidden>
        {which === 'a' ? t.A : t.B}
      </i>
      <ol
        className="d3-plates"
        style={css({ '--len': diff.totals[which] / max })}
        data-hot={hot ? '' : undefined}
      >
        {sides.map((s) => (
          <li
            key={s.at}
            className="d3-plate"
            data-hour={s.hour}
            data-on={hot === keyOf(s.at) || undefined}
            style={{
              ...lightOf(
                sides.map((x) => x.plate),
                s.at,
              ).light,
              ...css({ '--w': s.plate.kcal }),
            }}
            onPointerMove={(e) =>
              (e.movementX || e.movementY) && onHot(keyOf(s.at))
            }
          >
            <i className="d3-skin" data-block="" />
            <span className="d3-lid">
              <span data-part={`g${s.at}`}>
                <FoodGlyph
                  food={
                    s.foods?.[0]?.name ??
                    m.version.foods.find((f) => f.id === s.plate.foods[0])
                  }
                  size={17}
                />
              </span>
              <bdi>{num(s.plate.kcal)}</bdi>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Every meal flows into its twin. A wider end is a bigger meal; one that is missing on a side closes to a point. */
function Ribbons({
  diff,
  hot,
  locale,
}: {
  diff: PlanDiff;
  hot: string | null;
  locale: Locale;
}) {
  const rtl = locale === 'ar';
  const spans = useMemo(() => spansOf(diff), [diff]);
  const shapes = useRef(new Map<string, SVGPathElement>());
  const signs = useRef(new Map<string, HTMLSpanElement>());
  const now = useRef(new Map<string, number[]>());
  const draw = (v: readonly number[]) => {
    const [a0, a1, b0, b1] = v.map((n) => (rtl ? 1000 - n * 1000 : n * 1000));
    return `M${a0} 0C${a0} 48 ${b0} 52 ${b0} 100L${b1} 100C${b1} 52 ${a1} 48 ${a1} 0Z`;
  };
  const middle = (v: readonly number[]) =>
    `${((v[0]! + v[1]! + v[2]! + v[3]!) / 4) * 100}%`;
  // Another second plan: the ribbons that are here bend to it instead of being drawn again.
  useLayoutEffect(() => {
    const from = new Map(now.current);
    const target = new Map(spans.map((s) => [s.key, [...s.a, ...s.b]]));
    const put = (k: number) =>
      target.forEach((to, key) => {
        const start = from.get(key) ?? to;
        const v = to.map((n, i) => start[i]! + (n - start[i]!) * k);
        now.current.set(key, v);
        shapes.current.get(key)?.setAttribute('d', draw(v));
        signs.current
          .get(key)
          ?.style.setProperty('inset-inline-start', middle(v));
      });
    for (const key of now.current.keys())
      if (!target.has(key)) now.current.delete(key);
    if (!from.size || calm()) return put(1);
    put(0);
    const run = animate(0, 1, {
      type: 'spring',
      duration: 0.42,
      bounce: 0,
      onUpdate: put,
    });
    return () => run.stop();
    // The drawing follows the spans; its helpers never change what it means.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spans]);
  return (
    <div className="d3-ribbons">
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
        {spans.map((s, i) => (
          <path
            key={s.key}
            ref={(n) => {
              if (n) shapes.current.set(s.key, n);
              else shapes.current.delete(s.key);
            }}
            data-hour={s.hour}
            data-on={hot === s.key || undefined}
            data-off={(hot && hot !== s.key) || undefined}
            style={css({ '--i': i })}
          />
        ))}
      </svg>
      {spans.map((s, i) => {
        const meal = diff.meals.find((m) => m.key === s.key)!;
        return (
          <span
            key={s.key}
            ref={(n) => {
              if (n) signs.current.set(s.key, n);
              else signs.current.delete(s.key);
            }}
            data-off={(hot && hot !== s.key) || undefined}
            data-none={!meal.delta || undefined}
            style={css({ '--i': i })}
          >
            {meal.delta ? (
              <Turn value={meal.delta} sign />
            ) : (
              <Equal size={14} aria-hidden />
            )}
          </span>
        );
      })}
    </div>
  );
}

function Meals({
  diff,
  hot,
  onHot,
  only,
  locale,
}: {
  diff: PlanDiff;
  hot: string | null;
  onHot: (key: string | null) => void;
  only: Kind | null;
  locale: Locale;
}) {
  const t = say(locale);
  const [spread, setSpread] = useState<ReadonlySet<string>>(new Set());
  const wide = (key: string) => only === 'same' || spread.has(key);
  return (
    <ol className="d3-meals" style={css({ '--n': diff.meals.length })}>
      {diff.meals.map((meal, i) => {
        const plate = (meal.a ?? meal.b)!.plate;
        const lone = !meal.a ? 'b' : !meal.b ? 'a' : null;
        const same = meal.changes.filter((x) => x.kind === 'same');
        const rest = meal.changes.filter((x) => x.kind !== 'same');
        return (
          <li
            key={meal.key}
            data-hour={meal.hour}
            data-on={hot === meal.key || undefined}
            style={css({ '--i': i })}
            onPointerMove={(e) =>
              (e.movementX || e.movementY) && onHot(meal.key)
            }
          >
            <h4>
              {plate.name[locale] || plate.name.ar}
              {lone && (
                <small>
                  <KindMark kind={lone} locale={locale} />
                  {t.onlyIn(lone === 'a' ? t.A : t.B)}
                </small>
              )}
            </h4>
            {(['changed', 'a', 'b'] as const).map((kind) => {
              const list = rest.filter((x) => kindOf(x) === kind);
              return (
                list.length > 0 && (
                  <div
                    key={kind}
                    className="d3-group"
                    data-kind={kind}
                    data-dim={(only && only !== kind) || undefined}
                  >
                    <KindMark kind={kind} locale={locale} />
                    <ul>
                      {list.map((x) => (
                        <li key={x.key}>
                          <span>{x.name}</span>
                          {kind === 'changed' ? (
                            <p>
                              <bdi data-side="a">{once(x.a!, x.b!)}</bdi>
                              <ArrowLeft size={13} aria-hidden />
                              <bdi data-side="b">{x.b}</bdi>
                            </p>
                          ) : (
                            <bdi>{x.a ?? x.b}</bdi>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              );
            })}
            {same.length > 0 && (
              <div
                className="d3-alike"
                data-open={wide(meal.key) || undefined}
                data-dim={(only && only !== 'same') || undefined}
              >
                <button
                  type="button"
                  aria-expanded={wide(meal.key)}
                  onClick={() =>
                    setSpread((old) => {
                      const next = new Set(old);
                      if (!next.delete(meal.key)) next.add(meal.key);
                      return next;
                    })
                  }
                >
                  <KindMark kind="same" locale={locale} />
                  <span aria-hidden>
                    {same.slice(0, 5).map((x) => (
                      <FoodGlyph key={x.key} food={x.name} size={15} />
                    ))}
                  </span>
                  {rest.length ? t.same : t.noChange}
                </button>
                <div inert={!wide(meal.key)}>
                  <ul>
                    {same.map((x) => (
                      <li key={x.key}>
                        <FoodGlyph food={x.name} size={15} />
                        <span>{x.name}</span>
                        <bdi>{x.a}</bdi>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
