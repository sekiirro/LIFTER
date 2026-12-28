/**
 * Spectrum. The plan as a colour index: the workspace's one colour, taken from light to deep. What a reader looks up has a
 * step: a day when there are many, a meal when there are few. A meal or an exercise stands on its step from edge to edge,
 * a replacement one tone lighter, and the steps run down the outer edge of every page like the cut thumb index of a
 * dictionary. Pressing one goes there.
 */
import type { CSSProperties, ReactNode } from 'react';
import { ramp, steps } from '../../../lib/documents/book-ink';
import type { Hex } from '../../../lib/design/color';
import type { Family } from './assemble';
import { Cuttable, down, tie, To, useGoesOn, usePageOf } from './flow';
import {
  Dose,
  hasMacros,
  int,
  loadsOf,
  Name,
  Num,
  one,
  originalOf,
  Qty,
  RestDay,
  repsKnown,
  setsSaid,
  say,
  Big,
  unitOf,
  whenOf,
  Weight,
  type Chapter,
  type Meal,
  type Reading,
} from './model';
import { Mark } from './mark';

type Tone = { field: Hex; ink: Hex };
const toneStyle = (t: Tone | undefined) =>
  (t
    ? {
        '--field': t.field,
        '--on': t.ink,
        '--shade': t.ink === '#FFFFFF' ? t.ink : 'var(--strong)',
      }
    : {}) as CSSProperties;
const brandOf = (r: Reading) => r.brand.accentHex as Hex;
/** The colour of a day. */
const paint = (r: Reading, c: Chapter | null | undefined) =>
  toneStyle(c ? ramp(brandOf(r), r.chapters.length)[c.n - 1] : undefined);
const thingsOf = (c: Chapter) =>
  c.kind === 'work' ? c.day.exercises : c.day.meals;

/** What the edge of the page finds: up to three kinds of day are found by their meals, more of them by the day. */
function indexOf(r: Reading) {
  const byMeal = r.data.kind === 'nutrition' && r.chapters.length < 4;
  if (!byMeal) {
    const all = ramp(brandOf(r), Math.max(1, r.chapters.length));
    return [
      r.chapters.map((c, i) => ({
        place: c.id,
        label: c.name,
        section: c.id,
        day: c.days[0] ?? c.n,
        tone: all[i]!,
      })),
    ];
  }
  return r.chapters.map((c) => {
    const list = thingsOf(c) as Meal[];
    const all = ramp(brandOf(r), Math.max(1, list.length));
    return list.map((m, i) => ({
      place: `${c.id}-${m.id}`,
      label: say(m.name, r.locale),
      section: c.id,
      day: null,
      tone: all[i]!,
    }));
  });
}
function Index({
  r,
  section,
  here,
}: {
  r: Reading;
  section: string;
  here: ReadonlySet<string>;
}) {
  return (
    <div className="sp-index" role="group" aria-label={r.w.contents}>
      {indexOf(r).map((group, g) => (
        <span key={g}>
          {group.map((x) => (
            <To key={x.place} place={x.place} label={x.label}>
              <i
                data-at={
                  here.has(x.place) ||
                  (x.day !== null && x.section === section) ||
                  undefined
                }
                style={toneStyle(x.tone)}
              >
                {x.day !== null ? <Num>{x.day}</Num> : null}
              </i>
            </To>
          ))}
        </span>
      ))}
    </div>
  );
}
const At = ({ place }: { place: string }) => (
  <em>
    <Num>{usePageOf(place)}</Num>
  </em>
);
const Macros = ({ m, r }: { m: Meal['totals']; r: Reading }) => (
  <p className="sp-macros">
    {(
      [
        ['protein', m.protein],
        ['carbs', m.carbs],
        ['fat', m.fat],
      ] as const
    ).map(([k, v]) => (
      <span key={k}>
        {r.w[k]}{' '}
        <b>
          <Qty value={int(v)} unit={r.w.g} />
        </b>
      </span>
    ))}
  </p>
);
const Note = ({ children, title }: { children: string; title?: string }) => {
  const on = useGoesOn();
  return (
    <div className="sp-note">
      {title && !on ? <h2>{title}</h2> : null}
      <p>
        <Cuttable>{children}</Cuttable>
      </p>
    </div>
  );
};
const Play = ({
  url,
  children,
  label,
}: {
  url?: string | null;
  children: ReactNode;
  label?: string;
}) =>
  url ? (
    <a
      className="sp-link"
      href={url}
      target="_blank"
      rel="noreferrer"
      title={label}
    >
      {children}
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3.2 1.6v8.8L10.4 6z" />
      </svg>
    </a>
  ) : (
    children
  );

/** The colours the edge finds the meals of a day by. null where the edge finds days instead. */
const mealTones = (r: Reading, c: Chapter) =>
  c.kind === 'food' && r.chapters.length < 4
    ? ramp(brandOf(r), Math.max(1, c.day.meals.length))
    : null;

export const spectrum: Family = {
  cover: (r) => (
    <div className="sp-cover">
      <div className="sp-fan" aria-hidden="true">
        {(indexOf(r)[0] ?? []).map((x) => (
          <i key={x.place} style={{ background: x.tone.field }} />
        ))}
      </div>
      <div className="sp-cover-say">
        <header>
          <Mark brand={r.brand} />
          <Name>{r.brand.workspaceName}</Name>
        </header>
        <Big cover l={r.locale}>
          {r.title}
        </Big>
        {r.client ? (
          <p>
            <Name>{r.client}</Name>
          </p>
        ) : null}
        <footer>
          {r.coach ? (
            <span>
              {r.w.by} <Name>{r.coach}</Name>
            </span>
          ) : null}
          {r.issued ? <bdi>{r.issued}</bdi> : null}
          {r.version ? (
            <span>
              {r.w.version} <Num>{r.version}</Num>
            </span>
          ) : null}
        </footer>
      </div>
    </div>
  ),
  title: (text) => <h1 className="sp-title">{text}</h1>,
  weekLine: (r, l, many) => {
    const c = l.chapter;
    const small =
      l.note ??
      (many || !c ? null : c.kind === 'work' ? (
        r.w.exercises(c.day.exerciseCount)
      ) : hasMacros(c.day.planned) ? (
        <>
          <Num>{int(c.day.planned.kcal)}</Num> {r.w.kcal}
        </>
      ) : null);
    const inside = (
      <>
        <b style={paint(r, c)} data-rest={!c || undefined}>
          {l.day ? <Num>{l.day}</Num> : null}
        </b>
        <span>
          <Name>{l.name}</Name>
          {small ? <small>{small}</small> : null}
        </span>
        {l.place ? <At place={l.place} /> : null}
      </>
    );
    return (
      <div className="sp-row" data-many={many || undefined}>
        {l.place ? (
          <To place={l.place} className="sp-line">
            {inside}
          </To>
        ) : (
          <span className="sp-line">{inside}</span>
        )}
      </div>
    );
  },
  more: (r) => (
    <div className="sp-extras">
      {r.notes.length ? (
        <To place="notes" className="sp-line">
          <span>{r.w.notes}</span>
          <At place="notes" />
        </To>
      ) : null}
      {r.counted ? (
        <To place="numbers" className="sp-line">
          <span>{r.w.numbers}</span>
          <At place="numbers" />
        </To>
      ) : null}
    </div>
  ),
  note: (text, title) => <Note title={title}>{text}</Note>,
  again: (name) => (
    <div className="sp-again">
      <Name>{name}</Name>
    </div>
  ),
  opener: (r, c) => {
    const { w } = r;
    const energy =
      c.kind === 'food' && c.day.meals.some((m) => m.totals.kcal > 0);
    const tones = mealTones(r, c);
    return (
      <header className="sp-open">
        {c.when ? <p>{c.when}</p> : null}
        <Big l={r.locale}>{c.name}</Big>
        <p className="sp-facts">
          <span>
            {c.kind === 'work'
              ? w.exercises(c.day.exerciseCount)
              : w.meals(c.day.meals.length)}
          </span>
          {c.kind === 'work' && c.day.workingSets ? (
            <span>{w.sets(c.day.workingSets)}</span>
          ) : null}
          {c.kind === 'food' && hasMacros(c.day.planned) ? (
            <span>
              <Num>{int(c.day.planned.kcal)}</Num> {w.kcal}
            </span>
          ) : null}
          {c.kind === 'food' && c.day.targets && hasMacros(c.day.targets) ? (
            <span>
              {w.target} <Num>{int(c.day.targets.kcal)}</Num>
            </span>
          ) : null}
        </p>
        {c.kind === 'food' && hasMacros(c.day.planned) ? (
          <Macros m={c.day.planned} r={r} />
        ) : null}
        <RestDay c={c} w={w} />
        {energy && c.kind === 'food' ? (
          <div
            className="sp-share"
            data-tones={tones ? '' : undefined}
            aria-hidden="true"
          >
            {c.day.meals.map((m, i) => (
              <i
                key={m.id}
                style={
                  {
                    flexGrow: m.totals.kcal,
                    '--i': 1 - i / Math.max(1, c.day.meals.length),
                    background: tones?.[i]?.field,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        ) : null}
      </header>
    );
  },
  glance: (r, c) =>
    c.kind === 'work'
      ? c.day.exercises.map((m, i) => (
          <To
            key={m.id}
            place={`${c.id}-${m.id}`}
            className={
              c.day.exercises.length > 7 ? 'sp-plan' : 'sp-plan sp-few'
            }
            many={c.day.exercises.length > 9}
          >
            <b>
              <Num>{i + 1}</Num>
            </b>
            <span className="sp-call">
              <Name>{m.name}</Name>
            </span>
            {/* One box a set, as long as they can be counted at a glance. */}
            {m.workingSetsCount > 10 ? (
              <span>{r.w.sets(m.workingSetsCount)}</span>
            ) : (
              <span aria-hidden="true">
                {m.sets
                  .filter((x) => x.type === 'working')
                  .map((_, k) => (
                    <i key={k} />
                  ))}
              </span>
            )}
          </To>
        ))
      : c.day.meals.map((m, i) => (
          <To
            key={m.id}
            place={`${c.id}-${m.id}`}
            className={c.day.meals.length > 7 ? 'sp-plan' : 'sp-plan sp-few'}
          >
            <b data-tones={mealTones(r, c) ? '' : undefined}>
              <i
                style={
                  {
                    '--i': 1 - i / Math.max(1, c.day.meals.length),
                    background: mealTones(r, c)?.[i]?.field,
                  } as CSSProperties
                }
              />
            </b>
            <span className="sp-call">
              <Name>{say(m.name, r.locale)}</Name>
            </span>
            <span>
              {hasMacros(m.totals) ? (
                <>
                  <Num>{int(m.totals.kcal)}</Num> {r.w.kcal}
                </>
              ) : null}
            </span>
          </To>
        )),
  turn: () => true,
  move: (r, m, at, short, rest) => {
    const { w } = r;
    const loads = loadsOf(m, w);
    /* The same weight every time belongs to the line, not to three equal boxes. */
    const same =
      !loads.plain &&
      !loads.warm.length &&
      loads.work.length > 0 &&
      one(loads.work);
    const cells =
      loads.plain || same
        ? []
        : [
            ...loads.warm.map((x) => ({ x, warm: true })),
            ...loads.work.map((x) => ({ x, warm: false })),
          ];
    return (
      <div className="sp-move">
        <h2>
          <b>
            <Num>{at.i + 1}</Num>
          </b>
          <Name>{m.name}</Name>
        </h2>
        <div>
          <p className="sp-do">
            <strong>
              {repsKnown(m) ? <Dose m={m} times=" × " w={w} /> : setsSaid(m, w)}
            </strong>
            {same ? (
              <span>
                <b>
                  <Weight>{loads.work[0]!}</Weight>
                </b>
              </span>
            ) : null}
            {m.restSec ? (
              <span>
                {w.restFor}{' '}
                <b>
                  <Qty value={String(m.restSec)} unit={w.sec} />
                </b>
              </span>
            ) : null}
            {m.rir !== null && m.rir !== undefined ? (
              <span>
                <bdi dir="ltr">
                  {w.rir} <b>{m.rir}</b>
                </bdi>
              </span>
            ) : null}
            {loads.plain && loads.warm.length ? (
              <span>+ {w.warmSets(loads.warm.length)}</span>
            ) : null}
          </p>
          {cells.length ? (
            <ol className="sp-cells">
              {cells.map((c, i) => (
                <li key={i} data-warm={c.warm || undefined}>
                  <Weight>{c.x}</Weight>
                  {c.warm ? <small>{w.warm}</small> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {short.map((t) => (
            <p key={t} className="sp-say" dir="auto">
              {tie(t)}
            </p>
          ))}
        </div>
        {rest}
      </div>
    );
  },
  instead: (r, m) => (
    <>
      {m.alternatives.map((a, k) => (
        <p key={k} className="sp-or">
          <i>{r.w.or}</i>
          <span>
            <Play url={a.videoUrl} label={r.w.watch}>
              <Name>{a.name}</Name>
            </Play>
            {say(a.note, r.locale) ? (
              <small>
                <bdi>{tie(say(a.note, r.locale))}</bdi>
              </small>
            ) : null}
          </span>
        </p>
      ))}
      {m.videoUrl ? (
        <p className="sp-watch">
          <Play url={m.videoUrl}>{r.w.watch}</Play>
        </p>
      ) : null}
    </>
  ),
  meal: (r, m) => (
    <div className="sp-meal">
      <h2>
        <Name>{say(m.name, r.locale)}</Name>
      </h2>
      {hasMacros(m.totals) ? (
        <p>
          <b>
            <Num>{int(m.totals.kcal)}</Num>
          </b>{' '}
          {r.w.kcal}
        </p>
      ) : null}
      {whenOf(m, r.locale) ? <small>{whenOf(m, r.locale)}</small> : null}
    </div>
  ),
  food: (r, f) => {
    const { w, locale } = r;
    const row = (
      qty: string,
      unit: string,
      name: string,
      extra: string,
      or?: boolean,
    ) => (
      <>
        <p className="sp-amount">
          <Qty value={qty} unit={unit} />
        </p>
        <p className="sp-name">
          {or ? <i>{w.or}</i> : null}
          <Name>{name}</Name>
          {extra ? (
            <small>
              {' '}
              <bdi>{extra}</bdi>
            </small>
          ) : null}
        </p>
      </>
    );
    const extra = [
      say(f.prepNote, locale),
      originalOf(f, locale) ? `${w.insteadOf} ${originalOf(f, locale)}` : '',
    ]
      .filter(Boolean)
      .join(locale === 'ar' ? '، ' : ', ');
    return (
      <div className="sp-food">
        <div>
          {row(
            f.quantityValue,
            unitOf(f.unit, locale),
            say(f.name, locale),
            extra,
          )}
        </div>
        {f.alternatives.map((a) => (
          <div key={a.id} data-or="">
            {row(
              a.quantityValue,
              unitOf(a.unit, locale),
              say(a.name, locale),
              say(a.note, locale),
              true,
            )}
          </div>
        ))}
      </div>
    );
  },
  mealEnd: (r, m) => (
    <div className="sp-end">
      {hasMacros(m.totals) ? <Macros m={m.totals} r={r} /> : null}
      {m.recipeUrl ? (
        <p>
          <Play url={m.recipeUrl}>{r.w.recipe}</Play>
        </p>
      ) : null}
    </div>
  ),
  numbers: {
    title: (r) => (
      <div className="sp-numbers-title">
        <h1>{r.w.numbers}</h1>
        <p>{r.w.numbersLead}</p>
      </div>
    ),
    day: 'sp-numbers',
  },
  ground: (r, { c, i }, node, { first, last }) => {
    const tone = steps(brandOf(r), thingsOf(c).length)[i]!;
    return (
      <div
        className="sp-band"
        data-first={first || undefined}
        data-last={last || undefined}
        style={
          Object.fromEntries(
            Object.entries(tone).map(([k, v]) => [`--${k}`, v]),
          ) as CSSProperties
        }
      >
        {node}
      </div>
    );
  },
};

export function SpectrumSheet({
  r,
  section,
  here,
  n,
  total,
  bare,
  free,
  children,
}: {
  r: Reading;
  section: string;
  here: ReadonlySet<string>;
  n: number;
  total: number;
  bare: boolean;
  free: number;
  children: ReactNode;
}) {
  const c = r.chapters.find((x) => x.id === section);
  const { w } = r;
  if (section === 'cover') return children;
  return (
    <div className="sp-sheet" data-full={bare || undefined} style={paint(r, c)}>
      {bare ? null : (
        <header className="sp-top">
          <To place={c ? c.id : 'contents'}>
            {c ? <i /> : null}
            <Name>{c?.name ?? r.brand.workspaceName}</Name>
          </To>
        </header>
      )}
      {/* A day opens as one page of its colour, with the words at its foot. */}
      <div style={down(bare ? Math.floor(free) : 0)}>{children}</div>
      <Index r={r} section={section} here={here} />
      <footer className="sp-foot">
        <span>
          <To place="contents">{w.contents}</To>
        </span>
        <Num>
          <b>{n}</b> / {total}
        </Num>
      </footer>
    </div>
  );
}
