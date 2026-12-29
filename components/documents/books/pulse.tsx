/**
 * Pulse. The plan as a rhythm, in a dark book for a bright phone in a dim gym. Every figure hangs from one axis: cover the
 * words and the column that is left is still the workout. A session's pulse is drawn from its own sets, repetitions and
 * rests; it opens the session and runs along the foot of its pages to say how far along you are.
 */
import type { ReactNode } from 'react';
import type { Family } from './assemble';
import { Cuttable, tie, To, useGoesOn, usePageOf } from './flow';
import {
  beating,
  beatsOf,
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
  type Beat,
  type Meal,
  type Reading,
  warmSaid,
} from './model';
import { Mark } from './mark';

type Group = { id: string; beats: Beat[] };
/** Bars on one line. `on` is lit; the rest wait. */
export function Wave({
  groups,
  width,
  high,
  bar,
  on,
}: {
  groups: Group[];
  width: number;
  high: number;
  /** The widest a bar may get. */
  bar: number;
  on?: ReadonlySet<string>;
}) {
  const all = groups.flatMap((g) => g.beats);
  if (!all.length) return null;
  const most = Math.max(...all.map((b) => b.high), 1);
  /* Rests are to scale with each other; the space between two exercises is always the widest. */
  const longest = Math.max(...all.map((b) => b.gap), 0.5);
  const gapOf = (b: Beat) => 0.5 + (b.gap / longest) * 1.3;
  const units =
    all.length +
    groups.reduce(
      (n, g) => n + g.beats.slice(0, -1).reduce((m, b) => m + gapOf(b), 0),
      0,
    ) +
    (groups.length - 1) * 2.9;
  const u = Math.min(bar, width / units);
  let x = 0;
  const bars: ReactNode[] = [];
  groups.forEach((g, a) => {
    g.beats.forEach((b, i) => {
      const h = Math.max(u, (0.16 + 0.84 * (b.high / most)) * high);
      bars.push(
        <rect
          key={`${g.id}${i}`}
          x={x.toFixed(2)}
          y={((high - h) / 2).toFixed(2)}
          width={u.toFixed(2)}
          height={h.toFixed(2)}
          rx={(u / 2).toFixed(2)}
          data-on={!on || on.has(g.id) || undefined}
          data-warm={b.warm || undefined}
        />,
      );
      x += u * (1 + (i < g.beats.length - 1 ? gapOf(b) : 0));
    });
    if (a < groups.length - 1) x += u * 2.9;
  });
  return (
    <svg
      className="pu-wave"
      viewBox={`0 0 ${x.toFixed(2)} ${high}`}
      width={x}
      height={high}
      aria-hidden="true"
    >
      {bars}
    </svg>
  );
}

const At = ({ place }: { place: string }) => (
  <em>
    <Num>{usePageOf(place)}</Num>
  </em>
);
const Macros = ({ m, r }: { m: Meal['totals']; r: Reading }) => (
  <p className="pu-macros">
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
    <div className={title === undefined ? 'pu-note' : 'pu-note pu-front'}>
      {title && !on ? <h2>{title}</h2> : null}
      <p>
        <Cuttable>{children}</Cuttable>
      </p>
    </div>
  );
};
const Watch = ({
  url,
  label,
  children,
}: {
  url?: string | null;
  label: string;
  children: ReactNode;
}) =>
  url ? (
    <a href={url} target="_blank" rel="noreferrer" title={label}>
      {children}
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M3.2 1.6v8.8L10.4 6z" />
      </svg>
    </a>
  ) : (
    children
  );
/** What a bar, its height and a gap stand for, shown with bars and gaps. */
const Key = ({ r, work }: { r: Reading; work: boolean }) => (
  <p className="pu-key">
    <span>
      <i data-k="one" />
      {work ? r.w.keySet : r.w.keyFood}
    </span>
    <span>
      <i data-k="tall" />
      {work ? r.w.keyReps : r.w.keyKcal}
    </span>
    {work ? (
      <span>
        <i data-k="gap" />
        {r.w.keyRest}
      </span>
    ) : null}
  </p>
);

export const pulse: Family = {
  cover: (r) => {
    const { w } = r;
    const rows = r.week.length
      ? r.week.map((l) => ({
          key: l.day,
          groups: l.chapter ? beatsOf(l.chapter) : null,
        }))
      : r.chapters.map((c) => ({ key: c.n, groups: beatsOf(c) }));
    const shown = rows.slice(0, 14);
    const high = Math.min(
      rows.length === 1 ? 150 : 44,
      300 / shown.length - (shown.length > 7 ? 7 : 10),
    );
    return (
      <div className="pu-cover">
        <div className="pu-light" />
        <header>
          <Mark brand={r.brand} paper={r.onPaper ? 'light' : 'dark'} />
          <Name>{r.brand.workspaceName}</Name>
        </header>
        <div className="pu-score" style={{ rowGap: shown.length > 7 ? 7 : 13 }}>
          {shown.map((row) =>
            row.groups?.length ? (
              <Wave
                key={row.key}
                groups={row.groups}
                width={560}
                high={high}
                bar={rows.length === 1 ? 14 : 8.5}
              />
            ) : (
              <i key={row.key} style={{ blockSize: high }} />
            ),
          )}
        </div>
        <div className="pu-cover-say">
          <Big cover l={r.locale}>
            {r.title}
          </Big>
          {r.client ? (
            <p>
              <Name>{r.client}</Name>
            </p>
          ) : null}
        </div>
        <footer>
          {r.coach ? (
            <span>
              {w.by} <Name>{r.coach}</Name>
            </span>
          ) : null}
          {r.issued ? (
            <span>
              <bdi>{r.issued}</bdi>
            </span>
          ) : null}
          {r.version ? (
            <span>
              {w.version} <Num>{r.version}</Num>
            </span>
          ) : null}
        </footer>
      </div>
    );
  },
  title: (text) => <h1 className="pu-title">{text}</h1>,
  weekLine: (r, l, many) => {
    const inside = (
      <>
        {l.day ? (
          <b>
            <Num>{l.day}</Num>
          </b>
        ) : null}
        <span>
          <Name>{l.name}</Name>
          {l.note ? <small>{l.note}</small> : null}
        </span>
        {l.place ? <At place={l.place} /> : null}
      </>
    );
    return (
      <div
        className="pu-row"
        data-many={many || undefined}
        data-rest={!l.place || undefined}
      >
        {l.place ? (
          <To place={l.place} className="pu-line">
            {inside}
          </To>
        ) : (
          <span className="pu-line">{inside}</span>
        )}
      </div>
    );
  },
  more: (r) => (
    <div className="pu-extras">
      {r.notes.length ? (
        <To place="notes" className="pu-line">
          <span>{r.w.notes}</span>
          <At place="notes" />
        </To>
      ) : null}
      {r.counted ? (
        <To place="numbers" className="pu-line">
          <span>{r.w.numbers}</span>
          <At place="numbers" />
        </To>
      ) : null}
    </div>
  ),
  note: (text, title) => <Note title={title}>{text}</Note>,
  again: (name) => (
    <div className="pu-again">
      <Name>{name}</Name>
    </div>
  ),
  opener: (r, c) => {
    const { w } = r;
    const planned = c.kind === 'food' ? c.day.planned : null;
    const target = c.kind === 'food' ? c.day.targets : null;
    return (
      <header className="pu-open">
        <div className="pu-light" />
        {beating(c) ? (
          <>
            <Wave
              groups={beatsOf(c)}
              width={393}
              high={c.kind === 'work' && c.day.exercises.length > 7 ? 78 : 112}
              bar={11}
            />
            <Key r={r} work={c.kind === 'work'} />
          </>
        ) : null}
        <Big l={r.locale}>{c.name}</Big>
        <p className="pu-when">
          {[
            c.when,
            c.kind === 'work'
              ? w.exercises(c.day.exerciseCount)
              : w.meals(c.day.meals.length),
            c.kind === 'work' && c.day.workingSets
              ? w.sets(c.day.workingSets)
              : '',
          ]
            .filter(Boolean)
            .map((x) => (
              <span key={x}>{x}</span>
            ))}
        </p>
        {planned && hasMacros(planned) ? (
          <div className="pu-goal">
            <p>
              <b>
                <Num>{int(planned.kcal)}</Num>
              </b>{' '}
              {w.kcal}
              {target && hasMacros(target) ? (
                <span>
                  {w.target} <Num>{int(target.kcal)}</Num>
                </span>
              ) : null}
            </p>
            <Macros m={planned} r={r} />
            <RestDay c={c} w={w} />
          </div>
        ) : null}
      </header>
    );
  },
  glance: (r, c) =>
    c.kind === 'work'
      ? c.day.exercises.map((m) => (
          <To
            key={m.id}
            place={`${c.id}-${m.id}`}
            className={c.day.exercises.length > 6 ? 'pu-in' : 'pu-in pu-few'}
            many={c.day.exercises.length > 8}
          >
            <b>
              {repsKnown(m) ? (
                <Dose m={m} times=" × " w={r.w} />
              ) : (
                setsSaid(m, r.w)
              )}
            </b>
            <span>
              <Name>{m.name}</Name>
            </span>
          </To>
        ))
      : c.day.meals.map((m) => (
          /* Five meals and more stand closer: a day's meals are read on one page, not two here and four on the next. */
          <To
            key={m.id}
            place={`${c.id}-${m.id}`}
            className="pu-in pu-ate"
            many={c.day.meals.length > 4}
          >
            <b>
              {hasMacros(m.totals) ? <Num>{int(m.totals.kcal)}</Num> : null}
            </b>
            <span>
              <Name>{say(m.name, r.locale)}</Name>
            </span>
          </To>
        )),
  turn: () => true,
  move: (r, m, at, short, rest) => {
    const { w } = r;
    const loads = loadsOf(m, w);
    return (
      <div className="pu-hang pu-move" data-lead="">
        <div className="pu-figures">
          <p className="pu-big">
            {repsKnown(m) ? (
              <Dose m={m} times={<i>×</i>} w={w} />
            ) : (
              setsSaid(m, w)
            )}
          </p>
          {m.restSec ? (
            <p>
              <small>{w.restFor}</small>{' '}
              <Qty value={String(m.restSec)} unit={w.sec} />
            </p>
          ) : null}
          {m.rir !== null && m.rir !== undefined ? (
            <p>
              <bdi dir="ltr">
                <small>{w.rir}</small> {m.rir}
              </bdi>
            </p>
          ) : null}
        </div>
        <div>
          <h2>
            <i>
              <Num>{at.i + 1}</Num>
            </i>
            <Name>{m.name}</Name>
          </h2>
          {loads.plain ? (
            loads.warm.length ? (
              <p className="pu-load">+ {w.warmSets(loads.warm.length)}</p>
            ) : null
          ) : (
            <>
              {loads.warm.length ? (
                <p className="pu-load">
                  {warmSaid(loads, w)} <Steps all={loads.warm} />
                </p>
              ) : null}
              {loads.work.length ? (
                <p className="pu-load" data-work="">
                  <Steps all={loads.work} />
                </p>
              ) : null}
            </>
          )}
          {short.map((t) => (
            <p key={t} className="pu-say" dir="auto">
              {tie(t)}
            </p>
          ))}
          {rest}
        </div>
      </div>
    );
  },
  instead: (r, m) => (
    <div className="pu-ors">
      {m.alternatives.map((a, k) => (
        <p key={k} className="pu-or">
          <i>{r.w.or}</i>{' '}
          <Watch url={a.videoUrl} label={r.w.watch}>
            <Name>{a.name}</Name>
          </Watch>
          {say(a.note, r.locale) ? (
            <small>
              <bdi>{tie(say(a.note, r.locale))}</bdi>
            </small>
          ) : null}
        </p>
      ))}
      {m.videoUrl ? (
        <p className="pu-watch">
          <Watch url={m.videoUrl} label={r.w.watch}>
            {r.w.watch}
          </Watch>
        </p>
      ) : null}
    </div>
  ),
  meal: (r, m) => (
    <div className="pu-hang pu-meal" data-lead="">
      <p>
        {hasMacros(m.totals) ? (
          <>
            <b>
              <Num>{int(m.totals.kcal)}</Num>
            </b>{' '}
            {r.w.kcal}
          </>
        ) : null}
      </p>
      <div>
        <h2>
          <Name>{say(m.name, r.locale)}</Name>
        </h2>
        {whenOf(m, r.locale) ? <small>{whenOf(m, r.locale)}</small> : null}
      </div>
    </div>
  ),
  food: (r, f) => {
    const { w, locale } = r;
    return (
      <div className="pu-food">
        <div className="pu-hang">
          <p className="pu-amount">
            <Qty value={f.quantityValue} unit={unitOf(f.unit, locale)} />
          </p>
          <div>
            <p className="pu-name">
              <Name>{say(f.name, locale)}</Name>
              {say(f.prepNote, locale) ? (
                <small>
                  {' '}
                  <bdi>{say(f.prepNote, locale)}</bdi>
                </small>
              ) : null}
            </p>
            {originalOf(f, locale) ? (
              <p className="pu-prep">
                {w.insteadOf} <bdi>{originalOf(f, locale)}</bdi>
              </p>
            ) : null}
          </div>
        </div>
        {f.alternatives.map((a) => (
          <div key={a.id} className="pu-hang" data-or="">
            <p className="pu-amount">
              <i>{w.or}</i>{' '}
              <Qty value={a.quantityValue} unit={unitOf(a.unit, locale)} />
            </p>
            <p className="pu-name">
              <Name>{say(a.name, locale)}</Name>
              {say(a.note, locale) ? (
                <small>
                  {' '}
                  <bdi>{say(a.note, locale)}</bdi>
                </small>
              ) : null}
            </p>
          </div>
        ))}
      </div>
    );
  },
  mealEnd: (r, m) => (
    <div className="pu-hang pu-end">
      <span />
      <div>
        {hasMacros(m.totals) ? <Macros m={m.totals} r={r} /> : null}
        {m.recipeUrl ? (
          <p className="pu-watch">
            <Watch url={m.recipeUrl} label={r.w.recipe}>
              {r.w.recipe}
            </Watch>
          </p>
        ) : null}
      </div>
    </div>
  ),
  numbers: {
    title: (r) => (
      <div className="pu-numbers-title">
        <h1>{r.w.numbers}</h1>
        <p>{r.w.numbersLead}</p>
      </div>
    ),
    day: 'pu-numbers',
  },
};
const Steps = ({ all }: { all: string[] }) =>
  (one(all) ? all.slice(0, 1) : all).map((x, i) => (
    <b key={i}>
      <Weight>{x}</Weight>
    </b>
  ));

/** The foot of a page: the session's pulse with this page's part of it lit, and the page's number. */
export function PulseSheet({
  r,
  section,
  here,
  n,
  total,
  bare,
  children,
}: {
  r: Reading;
  section: string;
  here: ReadonlySet<string>;
  n: number;
  total: number;
  bare: boolean;
  children: ReactNode;
}) {
  const c = r.chapters.find((x) => x.id === section);
  const groups = c ? beatsOf(c) : null;
  const { w } = r;
  const name =
    c?.name ??
    (section === 'notes'
      ? w.notes
      : section === 'numbers'
        ? w.numbers
        : r.title);
  return (
    <>
      {bare ? null : (
        <header className="pu-top">
          <To place={c ? c.id : 'contents'}>
            <Name>{name}</Name>
          </To>
          <To place="contents">{w.contents}</To>
        </header>
      )}
      {children}
      {section === 'cover' ? null : (
        <footer className="pu-foot">
          {groups?.length ? (
            <Wave
              groups={groups}
              width={300}
              high={22}
              bar={4}
              on={
                new Set(
                  groups
                    .filter((g) => here.has(`${section}-${g.id}`))
                    .map((g) => g.id),
                )
              }
            />
          ) : (
            <Name>{r.brand.workspaceName}</Name>
          )}
          <Num>
            <b>{n}</b> / {total}
          </Num>
        </footer>
      )}
    </>
  );
}
