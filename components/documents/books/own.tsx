/**
 * A workspace's own design: its pages carry the look, this carries the plan. Quiet type, dark or light as each page needs,
 * that never leaves the clear space of the page it stands on. The same pieces in the same order as in the three designs.
 */
import type { CSSProperties, ReactNode } from 'react';
import type {
  ArtworkPage,
  ArtworkRole,
  BookArtwork,
} from '../../../lib/documents/types';
import type { Frame } from '../../../lib/documents/paginate';
import type { Family } from './assemble';
import {
  Cuttable,
  PAGE_H,
  PAGE_W,
  tie,
  To,
  useGoesOn,
  usePageOf,
  type Piece,
} from './flow';
import {
  Dose,
  hasMacros,
  int,
  loadsOf,
  Name,
  Num,
  originalOf,
  Qty,
  repsKnown,
  setsSaid,
  RestDay,
  say,
  Big,
  unitOf,
  Weights,
  whenOf,
  type Meal,
  type Reading,
  warmSaid,
} from './model';

/** The clear space is measured on a page of 120 by 200; the page is 456 by 760. */
const K = PAGE_W / 120;
/** The line at the foot of the clear space: the way back and the page's number. */
const FOOT = 30;

export const pageOf = (a: BookArtwork, role: ArtworkRole): ArtworkPage =>
  a.pages.find((p) => p.role === role) ??
  a.pages.find((p) => p.role === 'inside')!;
const boxOf = ({ area: [x, y, w, h] }: ArtworkPage) => ({
  '--l': `${x * K}px`,
  '--r': `${PAGE_W - (x + w) * K}px`,
  '--t': `${y * K}px`,
  '--b': `${PAGE_H - (y + h) * K}px`,
});
const INK = { dark: '#111111', light: '#FFFFFF' } as const;
const inkOf = (p: ArtworkPage) => ({ '--ink': INK[p.ink], color: INK[p.ink] });

/** What a page of it leaves for the plan. */
export function ownFrame(a: BookArtwork): Frame {
  const [, y, , h] = pageOf(a, 'inside').area;
  return { high: PAGE_H, top: y * K, foot: PAGE_H - (y + h) * K + FOOT };
}
export function ownRoot(a: BookArtwork): CSSProperties {
  const inside = pageOf(a, 'inside');
  const [, y, , h] = pageOf(a, 'opening').area;
  return {
    '--paper': '#FFFFFF',
    '--top': `${inside.area[1] * K}px`,
    ...boxOf(inside),
    ...inkOf(inside),
    /* How far down an opening's words stand, and how high the page may be for them. */
    '--ot': `${y * K}px`,
    '--oh': `${Math.min((y + h) * K, (inside.area[1] + inside.area[3]) * K - FOOT - 1)}px`,
  } as CSSProperties;
}
/** Its own last page closes the book, when it has one. */
export const lastPiece = (a: BookArtwork): Piece[] =>
  a.pages.some((p) => p.role === 'last')
    ? [
        {
          id: 'last',
          anchor: 'last',
          section: 'last',
          whole: true,
          node: null,
        },
      ]
    : [];

const comma = (r: Reading) => (r.locale === 'ar' ? '، ' : ', ');
const Macros = ({ m, r }: { m: Meal['totals']; r: Reading }) => (
  <p className="ow-macros">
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
const Note = ({
  children,
  title,
  under,
}: {
  children: string;
  title?: string;
  under?: boolean;
}) => {
  const on = useGoesOn();
  return (
    <div className="ow-note" data-under={under || undefined}>
      {title && !on ? <h2>{title}</h2> : null}
      <p>
        <Cuttable>{children}</Cuttable>
      </p>
    </div>
  );
};
const At = ({ place }: { place: string }) => (
  <em>
    <Num>{usePageOf(place)}</Num>
  </em>
);
const Out = ({
  url,
  label,
  children,
}: {
  url?: string | null;
  label?: string;
  children: ReactNode;
}) =>
  url ? (
    <a
      className="ow-link"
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

export const ownFamily = (a: BookArtwork): Family => {
  const opens = a.pages.some((p) => p.role === 'opening');
  return {
    cover: (r) => (
      <div className="ow-cover">
        <Big cover l={r.locale}>
          {r.title}
        </Big>
        {r.client ? (
          <p>
            <Name>{r.client}</Name>
          </p>
        ) : null}
        {r.issued ? (
          <small>
            <bdi>{r.issued}</bdi>
          </small>
        ) : null}
      </div>
    ),
    title: (t) => <h1 className="ow-title">{t}</h1>,
    weekLine: (r, l, many) => {
      const inside = (
        <>
          <b>{l.day ? <Num>{l.day}</Num> : null}</b>
          <span>
            <Name>{l.name}</Name>
            {l.note ? <small>{l.note}</small> : null}
          </span>
          {l.place ? <At place={l.place} /> : null}
        </>
      );
      return (
        <div className="ow-pad" data-many={many || undefined}>
          {l.place ? (
            <To place={l.place} className="ow-line">
              {inside}
            </To>
          ) : (
            <span className="ow-line" data-rest="">
              {inside}
            </span>
          )}
        </div>
      );
    },
    more: (r) => (
      <div className="ow-pad ow-more">
        {r.notes.length ? (
          <To place="notes" className="ow-line">
            <b />
            <span>{r.w.notes}</span>
            <At place="notes" />
          </To>
        ) : null}
        {r.counted ? (
          <To place="numbers" className="ow-line">
            <b />
            <span>{r.w.numbers}</span>
            <At place="numbers" />
          </To>
        ) : null}
      </div>
    ),
    note: (text, title, under) => (
      <Note title={title} under={under}>
        {text}
      </Note>
    ),
    again: (name) => (
      <div className="ow-again">
        <Name>{name}</Name>
      </div>
    ),
    opener: (r, c) => {
      const { w } = r;
      return (
        <header className="ow-open" data-plain={opens ? undefined : ''}>
          {c.when ? <p>{c.when}</p> : null}
          <Big l={r.locale}>{c.name}</Big>
          <p>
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
    /* An opening of its own is a page of its own; without one the day begins like a chapter in a book. A note for the whole
       day keeps the first thing of the day company. */
    turn: (c) =>
      opens && !(c.kind === 'work' ? c.day.notes : c.day.note)?.trim(),
    move: (r, m, at, short, rest) => {
      const { w } = r;
      const loads = loadsOf(m, w);
      return (
        <div className="ow-move" data-lead="">
          <h2>
            <span>
              <Num>{at.i + 1}</Num>
            </span>
            <span>
              <Name>{m.name}</Name>
            </span>
          </h2>
          <div>
            <p className="ow-do">
              <strong>
                {repsKnown(m) ? (
                  <Dose m={m} times=" × " w={w} />
                ) : (
                  setsSaid(m, w)
                )}
              </strong>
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
            </p>
            {loads.warm.length || (!loads.plain && loads.work.length) ? (
              <p className="ow-loads">
                {loads.warm.length ? (
                  <span>
                    {loads.plain ? (
                      <>+ {w.warmSets(loads.warm.length)}</>
                    ) : (
                      <>
                        {warmSaid(loads, w)}{' '}
                        <Weights all={loads.warm} comma={comma(r)} />
                      </>
                    )}
                  </span>
                ) : null}
                {!loads.plain && loads.work.length ? (
                  <b>
                    <Weights all={loads.work} comma={comma(r)} />
                  </b>
                ) : null}
              </p>
            ) : null}
            {short.map((t) => (
              <p key={t} className="ow-say" dir="auto">
                {tie(t)}
              </p>
            ))}
            {rest}
          </div>
        </div>
      );
    },
    instead: (r, m) =>
      m.alternatives.length || m.videoUrl ? (
        <div className="ow-ors">
          {m.alternatives.map((x, k) => (
            <p key={k}>
              {r.w.or}{' '}
              <Out url={x.videoUrl} label={r.w.watch}>
                <Name>{x.name}</Name>
              </Out>
              {say(x.note, r.locale) ? (
                <small>
                  <bdi>{tie(say(x.note, r.locale))}</bdi>
                </small>
              ) : null}
            </p>
          ))}
          {m.videoUrl ? (
            <p>
              <Out url={m.videoUrl}>{r.w.watch}</Out>
            </p>
          ) : null}
        </div>
      ) : null,
    meal: (r, m) => (
      <div className="ow-meal" data-lead="">
        <h2>
          <Name>{say(m.name, r.locale)}</Name>
        </h2>
        {hasMacros(m.totals) ? (
          <p>
            <Num>{int(m.totals.kcal)}</Num> {r.w.kcal}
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
        <p data-or={or || undefined}>
          <b>
            <Qty value={qty} unit={unit} />
          </b>
          <span>
            {or ? `${w.or} ` : null}
            <Name>{name}</Name>
            {extra ? (
              <small>
                {' '}
                <bdi>{extra}</bdi>
              </small>
            ) : null}
          </span>
        </p>
      );
      return (
        <div className="ow-food">
          {row(
            f.quantityValue,
            unitOf(f.unit, locale),
            say(f.name, locale),
            [
              say(f.prepNote, locale),
              originalOf(f, locale)
                ? `${w.insteadOf} ${originalOf(f, locale)}`
                : '',
            ]
              .filter(Boolean)
              .join(comma(r)),
          )}
          {f.alternatives.map((x) => (
            <div key={x.id}>
              {row(
                x.quantityValue,
                unitOf(x.unit, locale),
                say(x.name, locale),
                say(x.note, locale),
                true,
              )}
            </div>
          ))}
        </div>
      );
    },
    mealEnd: (r, m) => (
      <div className="ow-end">
        {hasMacros(m.totals) ? <Macros m={m.totals} r={r} /> : null}
        {m.recipeUrl ? (
          <p>
            <Out url={m.recipeUrl}>{r.w.recipe}</Out>
          </p>
        ) : null}
      </div>
    ),
    numbers: {
      title: (r) => (
        <div className="ow-numbers-title">
          <h1 className="ow-title">{r.w.numbers}</h1>
          <p>{r.w.numbersLead}</p>
        </div>
      ),
      day: 'ow-numbers',
    },
  };
};

export function OwnSheet({
  r,
  section,
  n,
  total,
  bare,
  children,
}: {
  r: Reading;
  section: string;
  n: number;
  total: number;
  bare: boolean;
  children: ReactNode;
}) {
  const a = r.artwork!;
  const role: ArtworkRole =
    section === 'cover' || section === 'last'
      ? section
      : bare && a.pages.some((p) => p.role === 'opening')
        ? 'opening'
        : 'inside';
  const page = pageOf(a, role);
  return (
    <div
      className="ow-sheet"
      data-role={role}
      style={{ ...boxOf(page), ...inkOf(page) } as CSSProperties}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- printed at its own 300 dpi, never resized */}
      <img className="ow-art" src={page.src} alt="" decoding="sync" />
      {children}
      {role === 'inside' ? (
        <footer className="ow-foot">
          {section === 'contents' ? (
            <span />
          ) : (
            <To place="contents">{r.w.contents}</To>
          )}
          <Num>
            {n} / {total}
          </Num>
        </footer>
      ) : null}
    </div>
  );
}
