'use client';

/*
 * Choosing by picture. Every answer is drawn as the thing it is: calories are the shape of the library, a goal is a curve,
 * meals are a day cut into pieces, food is on plates. Nothing here is a second state: each press writes words in the field.
 * After the approved Registration Links filter: small, says what every choice leaves, and grows out of its own button.
 */
import { Check, ChevronDown, X } from 'lucide-react';
import { Popover } from 'radix-ui';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as Press,
} from 'react';
import { MEAL_CHOICES } from '../../lib/plan-discovery/answer';
import { key as wordKey } from '../../lib/plan-discovery/lexicon';
import { nearBand } from '../../lib/plan-discovery/match';
import type { Condition, Goal, Plate } from '../../lib/plan-discovery/types';
import { GOAL_WORD, write } from '../../lib/plan-discovery/write';
import { discoveryCopy, num } from './copy';
import { FoodGlyph, GoalGlyph } from './art';
import { foodState, turnFood, turnOne } from './held';
import { cap, css, layerNode } from './kit';
import { words } from './words';
import type { Unified } from './use-unified';
import { lightOf } from './hours';
import type { RoomState } from './Room';
import { Roll } from './Roll';
import { Knobs } from './signs';
import { say } from './say';

const GOALS: Goal[] = ['cut', 'bulk', 'maintain', 'recomp'];
const meals = (...slots: Plate['slot'][]) => slots.map((slot) => ({ slot }));
const DAYS = {
  3: meals('breakfast', 'lunch', 'dinner'),
  4: meals('breakfast', 'snack', 'lunch', 'dinner'),
  5: meals('breakfast', 'snack', 'lunch', 'snack', 'dinner'),
  6: meals('breakfast', 'snack', 'lunch', 'training', 'dinner', 'snack'),
};
const isKcal = (c: Condition) =>
  c.kind === 'target' || (c.kind === 'number' && c.field === 'kcal');

export function Filter({
  state,
  onDone,
}: {
  state: RoomState;
  onDone: () => void;
}) {
  const { d } = state;
  const t = say(d.locale);
  const [open, setOpen] = useState(false);
  const on = d.query.parts.filter((p) => p.condition.kind !== 'text').length;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="d3-tool" data-on={on > 0 || undefined}>
        <Knobs />
        <span>{t.filter}</span> {on > 0 && <b key={on}>{on}</b>}
      </Popover.Trigger>
      <Popover.Portal
        container={typeof document === 'undefined' ? undefined : layerNode()}
      >
        <Popover.Content
          className="d3-filter"
          align="start"
          sideOffset={12}
          collisionPadding={12}
          aria-label={t.filter}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onDone();
          }}
        >
          <Choices state={state} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Choices({ state, onDone }: { state: RoomState; onDone: () => void }) {
  const { d } = state;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const t = say(d.locale);
  const [more, setMore] = useState(false);
  const [peek, setPeek] = useState<{ food: string; n: number } | null>(null);
  /** How many plans each choice would leave, with everything else as it is. */
  const facets = d.answer?.facets;
  const goalNow = d.conditions.find((x) => x.kind === 'goal');
  const mealsNow = d.conditions.find(
    (x) => x.kind === 'number' && x.field === 'meals',
  );
  // The foods that split this library best. Taken from the library, not from the answer, so plates stay where they are.
  const foods = (facets?.foods ?? []).slice(0, 18);
  const chosen = d.conditions.flatMap((x) =>
    x.kind === 'food' && !foods.some((f) => wordKey(f.food) === wordKey(x.food))
      ? [{ food: x.food, n: 0 }]
      : [],
  );
  const kinds = (d.answer?.words ?? [])
    .filter((s) => s.kind === 'kind')
    .slice(0, 8);
  const kindsOn = d.query.parts.filter(
    (p) => p.condition.kind === 'trait' || p.condition.kind === 'tag',
  );
  const all = facets?.pool ?? 0;
  const plate = ({ food, n }: { food: string; n: number }, i: number) => {
    const at = foodState(d, food);
    return (
      <button
        key={food}
        type="button"
        data-state={at}
        style={css({ '--i': i % 6 })}
        aria-pressed={at !== 'any'}
        aria-label={
          at === 'without'
            ? w.withoutFood(food)
            : at === 'with'
              ? w.withFood(food)
              : food
        }
        onPointerEnter={() => setPeek({ food, n })}
        onFocus={() => setPeek({ food, n })}
        onClick={() => turnFood(d, food)}
      >
        <i>
          <FoodGlyph food={food} size={21} />
        </i>
        <span>{food}</span>
      </button>
    );
  };
  return (
    <>
      <h2 className="sr-only">{t.filter}</h2>
      <div className="d3-filter-in">
        <Calories d={d} />
        <section data-half>
          <h3>{w.goal}</h3>
          <div className="d3-goals">
            {GOALS.map((goal) => {
              const n = facets?.goals[goal] ?? 0;
              const on = goalNow?.kind === 'goal' && goalNow.goal === goal;
              return (
                <button
                  key={goal}
                  type="button"
                  aria-pressed={on}
                  disabled={!n && !on}
                  onClick={() =>
                    turnOne(d, (x) => x.kind === 'goal', { kind: 'goal', goal })
                  }
                >
                  <GoalGlyph goal={goal} size={38} />
                  <span>{cap(GOAL_WORD[d.locale][goal])}</span>
                  <small>{num(n)}</small>
                </button>
              );
            })}
          </div>
        </section>
        <section data-half>
          <h3>{w.meals}</h3>
          <div className="d3-cuts">
            {MEAL_CHOICES.map((n) => {
              const next: Condition = {
                kind: 'number',
                field: 'meals',
                op: 'exact',
                value: n,
              };
              const same = (x: Condition) =>
                x.kind === 'number' && x.field === 'meals';
              const left = facets?.meals[n] ?? 0;
              const on = mealsNow?.kind === 'number' && mealsNow.value === n;
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  disabled={!left && !on}
                  onClick={() => turnOne(d, same, next)}
                >
                  <b>
                    {n}
                    <span className="sr-only">
                      {c.meals(n).replace(String(n), '')},{' '}
                    </span>
                  </b>
                  <span aria-hidden>
                    {DAYS[n].map(({ slot }, i) => {
                      const { light, ...hour } = lightOf(DAYS[n], i);
                      return (
                        <i
                          key={i}
                          {...hour}
                          style={{
                            ...light,
                            ...css({ '--i': i }),
                            flexGrow:
                              slot === 'snack' || slot === 'training' ? 1 : 2,
                          }}
                        />
                      );
                    })}
                  </span>
                  <small>{num(left)}</small>
                </button>
              );
            })}
          </div>
        </section>
        <section
          onPointerLeave={() => setPeek(null)}
          onBlur={() => setPeek(null)}
        >
          <h3>
            <span className="d3-peek" data-on={peek ? '' : undefined}>
              <span>
                {w.foods}
                <small>{t.foodHow}</small>
              </span>
              <span aria-hidden>
                {peek && (
                  <>
                    {peek.food}
                    <small>{t.plansN(peek.n)}</small>
                  </>
                )}
              </span>
            </span>
          </h3>
          <div className="d3-foodplates">
            {[...chosen, ...foods].slice(0, 6).map(plate)}
          </div>
          <div
            className="d3-drawer"
            data-open={more || undefined}
            inert={!more}
          >
            <div>
              <div className="d3-foodplates">
                {[...chosen, ...foods].slice(6, 18).map(plate)}
              </div>
              {(kinds.length > 0 || kindsOn.length > 0) && (
                <>
                  <h3>{t.kind}</h3>
                  <div className="d3-kinds">
                    {kindsOn.map((p) => (
                      <button
                        key={write(p.condition, d.locale)}
                        type="button"
                        aria-pressed
                        onClick={() => d.remove(p)}
                      >
                        <Check size={14} aria-hidden />
                        {write(p.condition, d.locale)}
                      </button>
                    ))}
                    {kinds.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={false}
                        onClick={() => d.add(s.condition)}
                      >
                        {write(s.condition, d.locale)}
                        <small>{num(s.count)}</small>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            className="d3-drawer-pull"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            {more ? t.lessFood : t.moreFood}
            <ChevronDown size={15} aria-hidden />
          </button>
        </section>
      </div>
      <footer>
        <p role="status">
          <b>
            <Roll value={d.count} />
          </b>{' '}
          {t.ofAll(num(all))}
        </p>
        <button
          type="button"
          className="d3-clear"
          disabled={!d.text}
          onClick={() => d.setText('')}
        >
          <X size={15} aria-hidden />
          {t.clearAll}
        </button>
        <button type="button" className="nt-go" onClick={onDone}>
          {t.seeN(d.count)}
        </button>
      </footer>
    </>
  );
}

/** The library's own shape. Press where you want it, or pull an edge. What is chosen is lit. */
function Calories({ d }: { d: Unified }) {
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const t = say(d.locale);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const pull = useRef<{
    what: 'from' | 'to' | 'new' | 'about';
    start: number;
  } | null>(null);
  const [live, setLive] = useState<{ from: number; to: number } | null>(null);
  const steps = d.answer?.shelf;
  const shelf = useMemo(() => steps ?? [], [steps]);
  // The range of the first opening, so the shape never slides away under the finger.
  const [ends] = useState(() => {
    const full = shelf.filter((s) => s.count > 0);
    return {
      lo: (full[0]?.value ?? 1300) - 150,
      hi: (full.at(-1)?.value ?? 3200) + 150,
    };
  });
  const { lo, hi } = ends;
  const share = (v: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const part = d.query.parts.find((p) => isKcal(p.condition));
  const now = ((): { from: number; to: number; about?: number } | null => {
    const x = part?.condition;
    if (!x) return null;
    if (x.kind === 'target') {
      const v = d.target?.kcal ?? lo;
      return {
        from: v - nearBand('kcal', v),
        to: v + nearBand('kcal', v),
        about: v,
      };
    }
    if (x.kind !== 'number') return null;
    if (x.op === 'between') return { from: x.value, to: x.max ?? x.value };
    if (x.op === 'lt' || x.op === 'lte') return { from: lo, to: x.value };
    if (x.op === 'gt' || x.op === 'gte') return { from: x.value, to: hi };
    const near = x.within ?? Math.max(50, nearBand('kcal', x.value));
    return { from: x.value - near, to: x.value + near, about: x.value };
  })();
  const shown = live ?? now;
  const tall = Math.max(1, ...shelf.map((s) => s.count));
  const top = useMemo(() => {
    const points = [
      [lo, 0],
      ...shelf
        .filter((s) => s.value > lo && s.value < hi)
        .map((s) => [s.value, s.count / tall]),
      [hi, 0],
    ] as [number, number][];
    const at = points.map(
      ([v, h]) => [((v - lo) / (hi - lo)) * 100, 92 - h * 84] as const,
    );
    return at.reduce((path, [x, y], i) => {
      if (!i) return `M${x} ${y}`;
      const [px, py] = at[i - 1]!;
      const mid = (px + x) / 2;
      return `${path}C${mid} ${py} ${mid} ${y} ${x} ${y}`;
    }, '');
  }, [shelf, tall, lo, hi]);
  const put = (next: Condition | null) => {
    if (!next) {
      if (part) d.remove(part);
    } else if (part) d.replace(part, next);
    else d.add(next);
  };
  const valueAt = (e: Press) => {
    const r = box.current!.getBoundingClientRect();
    const s =
      d.locale === 'ar'
        ? (r.right - e.clientX) / r.width
        : (e.clientX - r.left) / r.width;
    return Math.round((lo + Math.max(0, Math.min(1, s)) * (hi - lo)) / 50) * 50;
  };
  const settle = (range: { from: number; to: number }) => {
    if (range.to - range.from < 100) {
      const about = Math.round((range.from + range.to) / 100) * 50;
      put(
        now?.about === about
          ? null
          : { kind: 'number', field: 'kcal', op: 'about', value: about },
      );
    } else
      put({
        kind: 'number',
        field: 'kcal',
        op: 'between',
        value: range.from,
        max: range.to,
      });
  };
  const edge = (which: 'from' | 'to') =>
    shown && (
      <button
        type="button"
        role="slider"
        className="d3-edge"
        data-edge={which}
        style={css({ '--v': share(shown[which]) })}
        aria-label={which === 'from' ? t.lowEnd : t.highEnd}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={Math.round(shown[which])}
        onKeyDown={(e: KeyboardEvent) => {
          const by = {
            ArrowUp: 50,
            ArrowDown: -50,
            ArrowRight: d.locale === 'ar' ? -50 : 50,
            ArrowLeft: d.locale === 'ar' ? 50 : -50,
          }[e.key];
          if (!by) return;
          e.preventDefault();
          const next = {
            from: Math.round(shown.from / 50) * 50,
            to: Math.round(shown.to / 50) * 50,
            [which]: Math.round((shown[which] + by) / 50) * 50,
          };
          if (next.from < next.to) settle(next);
        }}
      />
    );
  // "About" is one place, so it has one handle. A range has two.
  const single = live ? live.from === live.to : now?.about !== undefined;
  const spot = live ? live.from : (now?.about ?? lo);
  const said = live
    ? live.to - live.from < 100
      ? t.around(num((live.from + live.to) / 2))
      : t.between(num(live.from), num(live.to))
    : !now
      ? t.anyKcal
      : now.about
        ? t.around(num(now.about))
        : t.between(num(now.from), num(now.to));
  return (
    <section>
      <h3>
        {w.kcal}
        <output data-on={shown ? '' : undefined}>{said}</output>
      </h3>
      <div
        ref={box}
        className="d3-shape"
        data-live={live ? '' : undefined}
        data-set={shown ? '' : undefined}
        style={
          shown
            ? css({ '--from': share(shown.from), '--to': share(shown.to) })
            : undefined
        }
        onPointerDown={(e) => {
          const v = valueAt(e);
          const r = box.current!.getBoundingClientRect();
          const px = (x: number) => Math.abs(share(x) - share(v)) * r.width;
          const what =
            now?.about !== undefined && px(now.about) < 16
              ? 'about'
              : shown &&
                  single === false &&
                  px(shown.from) < 16 &&
                  px(shown.from) <= px(shown.to)
                ? 'from'
                : shown && single === false && px(shown.to) < 16
                  ? 'to'
                  : 'new';
          e.currentTarget.setPointerCapture(e.pointerId);
          pull.current = { what, start: v };
          setLive(
            what === 'new' || what === 'about'
              ? { from: v, to: v }
              : { from: shown!.from, to: shown!.to },
          );
        }}
        onPointerMove={(e) => {
          const p = pull.current;
          if (!p || !live) return;
          const v = valueAt(e);
          setLive(
            p.what === 'about'
              ? { from: v, to: v }
              : p.what === 'new'
                ? { from: Math.min(p.start, v), to: Math.max(p.start, v) }
                : p.what === 'from'
                  ? { from: Math.min(v, live.to), to: live.to }
                  : { from: live.from, to: Math.max(v, live.from) },
          );
        }}
        onPointerUp={() => {
          if (pull.current && live)
            settle({
              from: Math.round(live.from / 50) * 50,
              to: Math.round(live.to / 50) * 50,
            });
          pull.current = null;
          setLive(null);
        }}
        onPointerCancel={() => {
          pull.current = null;
          setLive(null);
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" />
              <stop offset="1" />
            </linearGradient>
          </defs>
          <path d={`${top}V100H0Z`} />
        </svg>
        <svg
          data-lit
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <path d={`${top}V100H0Z`} fill={`url(#${id})`} />
        </svg>
        {shown && single && (
          <button
            type="button"
            role="slider"
            className="d3-edge"
            data-edge="about"
            style={css({ '--v': share(spot) })}
            aria-label={w.kcal}
            aria-valuemin={lo}
            aria-valuemax={hi}
            aria-valuenow={Math.round(spot)}
            onKeyDown={(e: KeyboardEvent) => {
              const by = {
                ArrowUp: 50,
                ArrowDown: -50,
                ArrowRight: d.locale === 'ar' ? -50 : 50,
                ArrowLeft: d.locale === 'ar' ? 50 : -50,
              }[e.key];
              if (by) {
                e.preventDefault();
                put({
                  kind: 'number',
                  field: 'kcal',
                  op: 'about',
                  value: Math.round((spot + by) / 50) * 50,
                });
              }
            }}
          />
        )}
        {!single && edge('from')}
        {!single && edge('to')}
      </div>
      <p className="d3-shape-ends">
        <bdi>{num(lo + 50)}</bdi>
        <bdi>
          {num(hi - 50)} {c.kcal}
        </bdi>
      </p>
    </section>
  );
}
