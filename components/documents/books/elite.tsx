/**
 * Elite. The plan as a well-made small book: one special ink, mixed from the workspace's colour, on soft paper. Meals and
 * sessions are set like a menu, a name and its amount on one line; still lifes open the chapters and let the reader rest.
 */
import type { ReactNode } from 'react';
import { bookInk } from '../../../lib/documents/book-ink';
import type { Family } from './assemble';
import { Cuttable, down, tie, To, useGoesOn, usePageOf } from './flow';
import {
  Dose,
  hasMacros,
  int,
  loadsOf,
  Mixed,
  Name,
  Num,
  originalOf,
  Qty,
  RestDay,
  repsKnown,
  setsSaid,
  say,
  Big,
  unitOf,
  whenOf,
  Weights,
  arabic,
  type Meal,
  type Reading,
  warmSaid,
} from './model';
import { Mark } from './mark';
import { Plate } from './plate';

/** The first is the cover's; chapters take turns with the others. Tableware and plain forms only: a picture of a food is a claim. */
const Still = ({
  r,
  kind,
  i,
  high,
  fade,
}: {
  r: Reading;
  kind: 'work' | 'food';
  i: number;
  high?: number;
  fade?: number;
}) => {
  const ink = bookInk(r.brand.accentHex, 'elite');
  return (
    <Plate
      className="el-still"
      src={`/documents/still/${kind}-${i ? 2 + ((i - 1) % 5) : 1}.webp`}
      dark={ink.plate!}
      light={fade ? ink.onPlate! : ink.paper!}
      fade={fade}
      style={high ? { blockSize: high } : undefined}
    />
  );
};
const At = ({ place }: { place: string }) => (
  <em>
    <Num>{usePageOf(place)}</Num>
  </em>
);
const Arrow = () => (
  <svg viewBox="0 0 12 12" aria-hidden="true">
    <path d="M3.2 1.6v8.8L10.4 6z" />
  </svg>
);
/** Drawn as a line of round points, so a printer sets them as sharp as the letters. */
const Dots = () => (
  <u aria-hidden="true">
    <svg>
      <line x1="1" x2="100%" y1="1.5" y2="1.5" />
    </svg>
  </u>
);
/** What a food is besides its name, on a line of its own under it. */
const Aside = ({ children }: { children: string }) =>
  children ? (
    <small data-latin={!arabic(children) || undefined}>
      <bdi>{tie(children)}</bdi>
    </small>
  ) : null;
const comma = (r: Reading) => (r.locale === 'ar' ? '، ' : ', ');
const Macros = ({
  m,
  r,
  kcal,
}: {
  m: Meal['totals'];
  r: Reading;
  kcal?: boolean;
}) => (
  <p className="el-macros">
    {kcal ? (
      <span>
        <Num>{int(m.kcal)}</Num> {r.w.kcal}
      </span>
    ) : null}
    {(
      [
        ['protein', m.protein],
        ['carbs', m.carbs],
        ['fat', m.fat],
      ] as const
    ).map(([k, v]) => (
      <span key={k}>
        {r.w[k]} <Qty value={int(v)} unit={r.w.g} />
      </span>
    ))}
  </p>
);
const Note = ({ children, title }: { children: string; title?: string }) => {
  const on = useGoesOn();
  return (
    <div className="el-note">
      {title && !on ? <h2>{title}</h2> : null}
      <p data-latin={!arabic(children) || undefined}>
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
      className="el-link"
      href={url}
      target="_blank"
      rel="noreferrer"
      title={label}
    >
      {children}
      <Arrow />
    </a>
  ) : (
    children
  );

export const elite: Family = {
  cover: (r) => (
    <div className="el-cover">
      <header>
        <Mark brand={r.brand} />
        <Name>{r.brand.workspaceName}</Name>
      </header>
      <Still r={r} kind={r.data.kind === 'nutrition' ? 'food' : 'work'} i={0} />
      <div>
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
  ),
  title: (text) => <h1 className="el-title">{text}</h1>,
  weekLine: (r, l, many) => {
    const inside = (
      <>
        <span>
          {l.day && l.name !== r.w.day(l.day) ? <i>{r.w.day(l.day)}</i> : null}
          <b>
            <Mixed>{l.name}</Mixed>
          </b>
        </span>
        {l.place ? (
          <>
            <Dots />
            <At place={l.place} />
          </>
        ) : null}
      </>
    );
    return (
      <div
        className="el-row"
        data-many={many || undefined}
        data-rest={!l.place || undefined}
      >
        {l.place ? (
          <To place={l.place} className="el-line">
            {inside}
          </To>
        ) : (
          <span className="el-line">{inside}</span>
        )}
        {l.note ? <small>{l.note}</small> : null}
      </div>
    );
  },
  more: (r) => (
    <div className="el-extras">
      {r.notes.length ? (
        <To place="notes" className="el-line">
          <span>
            <b>{r.w.notes}</b>
          </span>
          <Dots />
          <At place="notes" />
        </To>
      ) : null}
      {r.counted ? (
        <To place="numbers" className="el-line">
          <span>
            <b>{r.w.numbers}</b>
          </span>
          <Dots />
          <At place="numbers" />
        </To>
      ) : null}
    </div>
  ),
  note: (text, title) => <Note title={title}>{text}</Note>,
  again: (name) => (
    <div className="el-again">
      <Name>{name}</Name>
    </div>
  ),
  opener: (r, c) => {
    const { w } = r;
    return (
      <header className="el-open" data-kind={c.kind}>
        {c.when ? <p className="el-when">{c.when}</p> : null}
        <Big l={r.locale} mixed>
          {c.name}
        </Big>
        <p className="el-facts">
          {c.kind === 'work' ? (
            <>
              {w.exercises(c.day.exerciseCount)}
              {c.day.workingSets ? (
                <>
                  {comma(r)}
                  {w.sets(c.day.workingSets)}
                </>
              ) : null}
            </>
          ) : (
            <>
              {w.meals(c.day.meals.length)}
              {hasMacros(c.day.planned) ? (
                <>
                  {comma(r)}
                  <Num>{int(c.day.planned.kcal)}</Num> {w.kcal}
                </>
              ) : null}
              {c.day.targets && hasMacros(c.day.targets) ? (
                <>
                  {' '}
                  ({w.target} <Num>{int(c.day.targets.kcal)}</Num>)
                </>
              ) : null}
            </>
          )}
        </p>
        {c.kind === 'food' && hasMacros(c.day.planned) ? (
          <Macros m={c.day.planned} r={r} />
        ) : null}
        <RestDay c={c} w={w} />
      </header>
    );
  },
  turn: (c) => c.kind === 'food',
  move: (r, m, _, short, rest) => {
    const { w } = r;
    const loads = loadsOf(m, w);
    const warm = loads.warm.length > 0;
    const work = !loads.plain && loads.work.length > 0;
    return (
      <div className="el-move" data-lead="">
        <h2 className="el-dish">
          <span>
            <Name>{m.name}</Name>
          </span>
          <b>
            {repsKnown(m) ? <Dose m={m} times=" × " w={w} /> : setsSaid(m, w)}
          </b>
        </h2>
        {/* In the order it is done: warm up, lift, rest. */}
        {warm || work ? (
          <p className="el-lift">
            {warm ? (
              <span>
                {loads.plain ? (
                  w.warmSets(loads.warm.length)
                ) : (
                  <>
                    {warmSaid(loads, w)}{' '}
                    <Weights all={loads.warm} comma={comma(r)} />
                  </>
                )}
              </span>
            ) : null}
            {work ? (
              <b>
                <Weights all={loads.work} comma={comma(r)} />
              </b>
            ) : null}
          </p>
        ) : null}
        <p className="el-how">
          {m.restSec ? (
            <span>
              {w.restFor} <Qty value={String(m.restSec)} unit={w.sec} />
            </span>
          ) : null}
          {m.rir !== null && m.rir !== undefined ? (
            <span>
              <bdi dir="ltr">
                {w.rir} {m.rir}
              </bdi>
            </span>
          ) : null}
        </p>
        {short.map((t) => (
          <p
            key={t}
            className="el-say"
            dir="auto"
            data-latin={!arabic(t) || undefined}
          >
            {tie(t)}
          </p>
        ))}
        {rest}
      </div>
    );
  },
  instead: (r, m) =>
    m.alternatives.length || m.videoUrl ? (
      <div className="el-ors">
        {m.alternatives.map((a, k) => (
          <p key={k}>
            <i>{r.w.or} </i>
            <Play url={a.videoUrl} label={r.w.watch}>
              <Name>{a.name}</Name>
            </Play>
            <Aside>{say(a.note, r.locale)}</Aside>
          </p>
        ))}
        {m.videoUrl ? (
          <p>
            <Play url={m.videoUrl}>{r.w.watch}</Play>
          </p>
        ) : null}
      </div>
    ) : null,
  meal: (r, m) => (
    <div className="el-meal" data-lead="">
      <h2>
        <Name>{say(m.name, r.locale)}</Name>
      </h2>
      {whenOf(m, r.locale) ? <p>{whenOf(m, r.locale)}</p> : null}
    </div>
  ),
  food: (r, f) => {
    const { w, locale } = r;
    const line = (
      name: string,
      extra: string,
      qty: string,
      unit: string,
      or?: boolean,
    ) => {
      /* One short word stays beside the name, "oats dry". Anything longer is a line of its own under it. */
      const beside = extra.length <= 9 && name.length <= 24;
      return (
        <>
          <p className="el-dish" data-or={or || undefined}>
            <span>
              {or ? <i>{w.or} </i> : null}
              <Name>{name}</Name>
              {beside && extra ? (
                <>
                  {' '}
                  <Aside>{extra}</Aside>
                </>
              ) : null}
            </span>
            <Dots />
            <b>
              <Qty value={qty} unit={unit} />
            </b>
          </p>
          {beside ? null : (
            <p className="el-aside" data-or={or || undefined}>
              <Aside>{extra}</Aside>
            </p>
          )}
        </>
      );
    };
    return (
      <div className="el-food">
        {line(
          say(f.name, locale),
          say(f.prepNote, locale),
          f.quantityValue,
          unitOf(f.unit, locale),
        )}
        {originalOf(f, locale) ? (
          <p className="el-swap">
            {w.insteadOf} <bdi>{originalOf(f, locale)}</bdi>
          </p>
        ) : null}
        {f.alternatives.map((a) => (
          <div key={a.id}>
            {line(
              say(a.name, locale),
              say(a.note, locale),
              a.quantityValue,
              unitOf(a.unit, locale),
              true,
            )}
          </div>
        ))}
      </div>
    );
  },
  mealEnd: (r, m) => (
    <div className="el-end">
      {hasMacros(m.totals) ? <Macros m={m.totals} r={r} kcal /> : null}
      {m.recipeUrl ? (
        <p>
          <Play url={m.recipeUrl}>{r.w.recipe}</Play>
        </p>
      ) : null}
    </div>
  ),
  numbers: {
    title: (r) => (
      <div className="el-numbers-title">
        <h1>{r.w.numbers}</h1>
        <p>{r.w.numbersLead}</p>
      </div>
    ),
    day: 'el-numbers',
  },
};

export function EliteSheet({
  r,
  section,
  n,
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
  /* A day of eating opens on a page of ink. Elsewhere every page begins at one height, a fifth down, and its rest falls to the
     foot: a title that moves from page to page is a title to look for. */
  const plate = bare && c?.kind === 'food';
  const lower = Math.floor(
    plate ? free : bare ? Math.min(free, 150) : c ? Math.min(free, 64) : 0,
  );
  return (
    <div className="el-sheet" data-plate={plate || undefined}>
      {plate ? <div className="el-plate" /> : null}
      {bare && c && (!plate || free > 180) ? (
        <Still
          r={r}
          kind={c.kind}
          i={c.n}
          high={plate ? lower + 44 : lower + 150}
          fade={plate ? 0.3 : undefined}
        />
      ) : null}
      {bare ? null : (
        <header className="el-top">
          <To place={c ? c.id : 'contents'}>
            <Mixed>{c?.name ?? r.brand.workspaceName}</Mixed>
          </To>
        </header>
      )}
      <div style={down(lower)}>{children}</div>
      <footer className="el-foot">
        {section === 'contents' ? (
          <Num>{n}</Num>
        ) : (
          <To place="contents">
            <small>{w.contents}</small> <Num>{n}</Num>
          </To>
        )}
      </footer>
    </div>
  );
}
