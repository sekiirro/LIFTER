'use client';

/*
 * One plan. Closed, it is its day: a stretch for every meal, as long as its calories. Opened, the same stretches become
 * the lids of a lunch box, each compartment as wide as the meal is big, with what is in it. Nothing is replaced on the
 * way: the pieces that open are the pieces that close, so it can be turned round at any moment.
 */
import {
  ArchiveRestore,
  Check,
  Lock,
  Pencil,
  Plus,
  UserPlus,
} from 'lucide-react';
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import type { Match, VersionFacts } from '../../lib/plan-discovery/types';
import { discoveryCopy, num, sinceWords, type Locale } from './copy';
import { FoodGlyph } from './art';
import {
  cap,
  css,
  Days,
  Favourite,
  firstName,
  foodsOf,
  Gap,
  GoalWord,
  MACRO,
  PlanActions,
  wayOf,
} from './kit';
import type { useLit } from './held';
import { words } from './words';
import { useOpening, type FoodLine } from './use-document';
import { apart, shownPlates } from './figures';
import { lightOf } from './hours';
import type { RoomState } from './Room';
import { Roll } from './Roll';
import { FaceOff, Fold, Keep, Mark } from './signs';
import { say } from './say';

type Lit = ReturnType<typeof useLit>;
/** The day as stretches. With `open`, as compartments. `take` puts one meal in the client's day. */
export function Plates({
  version,
  day = 0,
  max,
  lit,
  open,
  foods,
  locale,
  take,
}: {
  version: VersionFacts;
  day?: number;
  max: number;
  lit?: Lit;
  open?: boolean;
  foods?: (FoodLine[] | undefined)[];
  locale: Locale;
  take?: {
    has: (i: number) => boolean;
    toggle: (i: number, from: DOMRect) => void;
  };
}) {
  const c = discoveryCopy(locale);
  const plates = shownPlates(version, day);
  const total = plates.reduce((sum, p) => sum + p.kcal, 0) || 1;
  return (
    <ol
      className="d3-plates"
      aria-hidden={!open || undefined}
      data-asked={lit && !open ? '' : undefined}
      data-over={(!open && total > max) || undefined}
      style={css({ '--len': Math.min(1, total / max), '--n': plates.length })}
    >
      {plates.map((plate, i) => {
        const answer = lit?.(plate, version) ?? false;
        const food =
          typeof answer === 'object' ? answer : foodsOf(version, plate)[0];
        const has = take?.has(i);
        const called = plate.name[locale] || plate.name.ar;
        const { light, ...hour } = lightOf(plates, i);
        return (
          <li
            key={i}
            className="d3-plate"
            {...hour}
            data-lit={answer ? '' : undefined}
            data-thin={(!open && plate.kcal / max < 0.062) || undefined}
            data-sliver={(!open && plate.kcal / max < 0.01) || undefined}
            data-plate={i}
            data-taken={has || undefined}
            style={{
              ...light,
              ...css({
                '--w': Math.max(plate.kcal, total * 0.05),
                '--box': Math.round(Math.sqrt(Math.max(plate.kcal, 60)) * 10),
                '--i': i,
              }),
            }}
          >
            <i className="d3-skin" data-block="" />
            {/* The whole strip takes the meal, not only its mark: pressed on its name it would fold the plan away. The
                button inside is what a keyboard and a screen reader use. */}
            <span
              className="d3-lid"
              data-takes={(open && Boolean(take)) || undefined}
              onClick={(e) => {
                if (!open || !take || (e.target as Element).closest('button'))
                  return;
                e.stopPropagation();
                e.currentTarget.querySelector('button')?.click();
              }}
            >
              <span data-part={`g${i}`}>
                <FoodGlyph food={food} size={18} />
              </span>
              {open && (
                <>
                  <b className="d3-own" dir={wayOf(called)} title={called}>
                    {called}
                  </b>
                  <bdi>{num(plate.kcal)}</bdi>
                </>
              )}
              {open && take && (
                <button
                  type="button"
                  aria-pressed={has}
                  aria-label={`${words(locale).addMeal}: ${plate.name[locale]}`}
                  onClick={(e) =>
                    take.toggle(
                      i,
                      e.currentTarget
                        .closest('.d3-plate')!
                        .querySelector('.d3-skin')!
                        .getBoundingClientRect(),
                    )
                  }
                >
                  {has ? (
                    <Check size={16} aria-hidden />
                  ) : (
                    <Plus size={16} aria-hidden />
                  )}
                </button>
              )}
            </span>
            {open && (
              <Foods
                known={foodsOf(version, plate).map((f) => f[locale])}
                foods={foods?.[i]}
                locale={locale}
                label={c.alternatives}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
/** Names are there at once, amounts join them when the plan itself has arrived. */
function Foods({
  known,
  foods,
  locale,
  label,
}: {
  known: string[];
  foods?: FoodLine[];
  locale: Locale;
  label: (n: number) => string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (!foods)
    return (
      <ul className="d3-foods">
        {known.map((name, i) => (
          <li key={i}>
            <FoodGlyph food={name} size={16} />
            <span>{name}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="d3-foods" data-ready lang={locale}>
      {foods.map((food, i) => (
        <li key={i} data-readable={food.readable || undefined}>
          <FoodGlyph food={food.name} size={16} />
          <span>
            {food.name}
            {food.alternatives.length > 0 && (
              <button
                type="button"
                className="d3-alt"
                aria-expanded={open === food.id}
                title={label(food.alternatives.length)}
                onClick={() => setOpen(open === food.id ? null : food.id)}
              >
                <FaceOff size={13} />
                <i className="sr-only">{food.name}: </i>
                <span>{num(food.alternatives.length)}</span>
                <em>{label(food.alternatives.length)}</em>
              </button>
            )}
          </span>
          <bdi>{food.amount}</bdi>
          {food.alternatives.length > 0 && (
            <div
              className="d3-alts"
              data-open={open === food.id || undefined}
              inert={open !== food.id}
            >
              <ul>
                {food.alternatives.map((a) => (
                  <li key={a.id}>
                    <FoodGlyph food={a.name} size={14} />
                    <span>{a.name}</span>
                    <bdi>{a.amount}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

type RowProps = {
  m: Match;
  version: VersionFacts;
  open: boolean;
  choosing: boolean;
  /** Where it stands in the list, for the one time the page arrives. */ place: number;
  max: number;
  wanted: number | null;
  near: number;
  lit: Lit;
  active: boolean;
  state: RoomState;
};
/** A closed plan is redrawn only when something on it changes. Opening one plan leaves the other forty alone. */
export const Row = memo(
  PlanRow,
  (a, b) =>
    !a.open &&
    !b.open &&
    a.m.entry === b.m.entry &&
    a.version === b.version &&
    a.choosing === b.choosing &&
    a.place === b.place &&
    a.max === b.max &&
    a.wanted === b.wanted &&
    a.near === b.near &&
    a.lit === b.lit &&
    a.active === b.active &&
    a.state.d.locale === b.state.d.locale,
);
function PlanRow({
  m,
  version,
  open,
  choosing,
  place,
  max,
  wanted,
  near,
  lit,
  active,
  state,
}: RowProps) {
  const {
    d,
    held,
    mode,
    now,
    day,
    setDay,
    target,
    actions,
    onDetails,
    draftIsEmpty,
    pending,
  } = state;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const t = say(d.locale);
  const { entry } = m;
  // A plan can answer with one of its days: then it is that day's figure that is near, and it is named.
  const met = m.numbers.find(
    (n) => n.field === 'kcal' && n.which.kind !== 'day',
  );
  const at = open ? day : 0;
  const facts = version.days[at] ?? version.days[0]!;
  const known = !version.unreadable;
  const mine = entry.source === 'templates';
  const node = useRef<HTMLLIElement>(null);
  const { doc, lost, again } = useOpening(
    d.port,
    open ? entry : null,
    open ? version.version : null,
    d.locale,
  );
  const notes = doc?.notes ?? 0;
  useLayoutEffect(() => {
    if (active) node.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = () =>
    choosing
      ? held.setFacing({ other: { ...m, version }, from: null })
      : state.toggle(entry.id);
  /** Anywhere on the plan opens it and closes it again. What can be pressed, and words being selected, are left alone. */
  const press = (e: MouseEvent) => {
    if (
      (e.target as Element).closest(
        'button:not([data-go]), a, input, [role=menu], [role=tablist]',
      ) ||
      String(window.getSelection())
    )
      return;
    go();
  };
  const take =
    mode === 'lab' && doc
      ? {
          has: (i: number) => {
            const id = doc.days[day]?.meals[i]?.id;
            return Boolean(id) && held.isTaken(entry.id, id!);
          },
          toggle: (i: number, from: DOMRect) => {
            const plate = shownPlates(version, day)[i]!;
            const mealId = doc.days[day]?.meals[i]?.id ?? plate.id;
            state.depart({ key: `${entry.id}:${mealId}`, from });
            held.take({
              entry,
              version: version.version,
              open: doc,
              mealId,
              plate: { ...plate, id: mealId },
              from: entry,
            });
          },
        }
      : undefined;
  return (
    <li
      ref={node}
      className="d3-row"
      data-figure={entry.id}
      data-host="row"
      data-open={open || undefined}
      data-active={active || undefined}
      data-choosing={choosing || undefined}
      style={css({ '--row': Math.min(place, 12) })}
      onClick={press}
    >
      <span data-part="mark">
        <Mark source={entry.source} name={entry.name} goal={entry.goal} />
      </span>
      <div className="d3-name">
        <button
          type="button"
          data-go
          data-part="name"
          className="d3-own"
          dir={wayOf(entry.name)}
          aria-expanded={choosing ? undefined : open}
          aria-label={choosing ? t.compareWith(entry.name) : undefined}
        >
          <bdi>{entry.name}</bdi>
        </button>
        <small data-part="meta" data-bare={mine || undefined}>
          <GoalWord goal={entry.goal} locale={d.locale} size={14} />
          <span>
            {mine
              ? entry.uses
                ? sinceWords(entry.usedAt, d.locale, now)
                : c.used(0, '')
              : c.version(version.version)}
          </span>
        </small>
      </div>
      {known ? (
        <Plates
          version={version}
          day={at}
          max={max}
          lit={lit}
          open={open}
          foods={doc?.days[day]?.meals.map((x) => x.foods)}
          locale={d.locale}
          take={take}
        />
      ) : (
        <em className="d3-unknown">{c.unreadable}</em>
      )}
      {state.phone && wanted !== null && !open && known && (
        <u className="d3-at" style={css({ '--v': wanted / max })} aria-hidden />
      )}
      {open && known && (
        <div className="d3-sum">
          <dl>
            {MACRO.map((k, i) => (
              <div key={k} style={css({ '--i': i })}>
                <dt>{cap(c[k])}</dt>
                <dd>
                  <b>
                    <Roll value={facts.all[k]} />
                  </b>{' '}
                  {c.g}
                  {target && apart(target[k], facts.all[k]) !== 0 && (
                    <Gap value={apart(target[k], facts.all[k])} near={10} />
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <Days version={version} at={day} onPick={setDay} locale={d.locale} />
        </div>
      )}
      <div className="d3-nums">
        <b data-part="kcal">
          {!known ? (
            '؟'
          ) : open ? (
            <Roll value={facts.all.kcal} />
          ) : (
            <bdi>{num(facts.all.kcal)}</bdi>
          )}
        </b>
        <small>
          {!known ? null : open ? (
            c.kcal
          ) : met && !choosing ? (
            <>
              {c.which(met.which)} <bdi>{num(met.value)}</bdi>
            </>
          ) : wanted !== null ? (
            apart(wanted, facts.all.kcal) ? (
              <Gap value={apart(wanted, facts.all.kcal)} near={near} />
            ) : (
              w.equal
            )
          ) : (
            <>
              <bdi>{num(facts.all.protein)}</bdi> {c.protein.toLowerCase()}
            </>
          )}
        </small>
      </div>
      {choosing ? (
        <span className="d3-second" aria-hidden>
          {t.B}
        </span>
      ) : (
        <button
          type="button"
          className="d3-fold"
          tabIndex={open ? 0 : -1}
          aria-label={open ? t.collapse : t.open}
          aria-expanded={open}
          onClick={go}
        >
          <Fold open={open} />
        </button>
      )}
      {open && (
        <footer className="d3-foot">
          {mode === 'lab' ? (
            draftIsEmpty && (
              /* There from the start, and ready once the amounts have arrived. */
              <button
                type="button"
                className="nt-go"
                disabled={!doc || pending}
                onClick={() =>
                  doc && held.applyPlan(entry, version.version, doc)
                }
              >
                <Check size={17} aria-hidden />
                {pending
                  ? t.preparing
                  : version.days.length > 1
                    ? w.putPlan
                    : c.use}
              </button>
            )
          ) : entry.archived ? (
            <button
              type="button"
              className="nt-go"
              onClick={() => actions?.restore(entry)}
            >
              <ArchiveRestore size={17} aria-hidden />
              {c.restore}
            </button>
          ) : mine ? (
            <button
              type="button"
              className="nt-go"
              onClick={(e) =>
                actions?.assign(entry, e.currentTarget.getBoundingClientRect())
              }
            >
              <UserPlus size={17} aria-hidden />
              {c.assign}
            </button>
          ) : null}
          {!mine && (
            <button
              type="button"
              className={mode === 'lab' ? 'nt-soft' : 'nt-go'}
              data-save
              onClick={(e) =>
                onDetails(
                  { ...m, version },
                  e.currentTarget.getBoundingClientRect(),
                )
              }
            >
              <Keep />
              {c.saveTemplate}
            </button>
          )}
          {!entry.archived && (
            <button
              type="button"
              className="nt-soft"
              data-compare
              onClick={() => {
                held.setPinned({ ...m, version });
                held.setOpenId(null);
              }}
            >
              <FaceOff />
              {w.compare}
            </button>
          )}
          {mine && !entry.archived && mode === 'library' && (
            <button
              type="button"
              className="nt-soft"
              onClick={() => actions?.edit(entry)}
            >
              <Pencil size={16} aria-hidden />
              {c.edit}
            </button>
          )}
          {lost && (
            <p role="alert">
              {t.amountsLost}
              <button type="button" className="d3-again" onClick={again}>
                {c.retry}
              </button>
            </p>
          )}
          {notes > 0 && entry.client && (
            <p>
              <Lock size={14} aria-hidden />
              {t.private(notes, firstName(entry.client.name))}
            </p>
          )}
          <span />
          {!mine && entry.versions.length > 1 && (
            <Versions
              m={m}
              at={version.version}
              onPick={(v) => held.setVersion(entry.id, v)}
              locale={d.locale}
            />
          )}
          <Favourite entry={entry} actions={actions} locale={d.locale} />
          <PlanActions
            entry={entry}
            actions={actions}
            locale={d.locale}
            onDetails={(from) => onDetails({ ...m, version }, from)}
          />
        </footer>
      )}
    </li>
  );
}

/** How a client's plan moved, version by version. Every point opens that version. */
function Versions({
  m,
  at,
  onPick,
  locale,
}: {
  m: Match;
  at: number;
  onPick: (version: number) => void;
  locale: Locale;
}) {
  const w = words(locale);
  const list = [...m.entry.versions].reverse();
  const kcal = list.map((v) => Math.round(v.average.kcal));
  const [low, high] = [Math.min(...kcal), Math.max(...kcal)];
  const y = (v: number) => (high === low ? 0.5 : 1 - (v - low) / (high - low));
  return (
    <div
      className="d3-versions"
      role="group"
      aria-label={w.versions}
      style={css({ '--n': list.length })}
    >
      <svg
        viewBox={`0 0 ${list.length - 1} 1`}
        preserveAspectRatio="none"
        aria-hidden
      >
        <polyline
          points={kcal.map((v, i) => `${i},${y(v)}`).join(' ')}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {list.map((v, i) => (
        <button
          key={v.version}
          type="button"
          aria-pressed={v.version === at}
          aria-label={`${w.versionAt(v.version)}: ${num(kcal[i]!)}`}
          title={`${w.versionAt(v.version)}: ${num(kcal[i]!)}`}
          style={css({ '--x': i / (list.length - 1), '--y': y(kcal[i]!) })}
          onClick={() => onPick(v.version)}
        >
          <i />
        </button>
      ))}
    </div>
  );
}
