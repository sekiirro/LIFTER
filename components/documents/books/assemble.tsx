/**
 * The order of a book, once for all three designs: cover, week, notes, days, numbers. A family only decides how a thing
 * looks, never whether it is there.
 */
import type { ReactNode } from 'react';
import type { Piece } from './flow';
import {
  hasMacros,
  int,
  Name,
  Num,
  say,
  type Chapter,
  type Food,
  type Meal,
  type Move,
  type Reading,
  type WeekLine,
  mealNote,
  wrote,
} from './model';

/** Where a meal or an exercise stands in its day. */
export type Spot = { c: Chapter; i: number; of: number };
export type Family = {
  cover: (r: Reading) => ReactNode;
  title: (text: string) => ReactNode;
  weekLine: (r: Reading, l: WeekLine, many: boolean) => ReactNode;
  more: (r: Reading) => ReactNode;
  /** A paragraph of the coach's. `title` only for the notes at the front. */
  /** `under`: it belongs to an exercise, and stands where the rest of that exercise stands. */
  note: (text: string, title?: string, under?: boolean) => ReactNode;
  /** A name said again at the top of the page it goes on to. */
  again: (name: string) => ReactNode;
  opener: (r: Reading, c: Chapter) => ReactNode;
  /** The day in one look, one line each. */
  glance?: (r: Reading, c: Chapter) => ReactNode[];
  /** False when the first meal or exercise may follow the opening on its page. */
  turn: (c: Chapter) => boolean;
  move: (
    r: Reading,
    m: Move,
    at: Spot,
    short: string[],
    rest: ReactNode,
  ) => ReactNode;
  /** Replacements and the video. */
  instead: (r: Reading, m: Move) => ReactNode;
  meal: (r: Reading, m: Meal, at: Spot) => ReactNode;
  food: (r: Reading, f: Food) => ReactNode;
  mealEnd: (r: Reading, m: Meal) => ReactNode;
  numbers: { title: (r: Reading) => ReactNode; day: string };
  /** What everything of one meal or exercise stands on. */
  ground?: (
    r: Reading,
    at: Spot,
    node: ReactNode,
    edge: { first: boolean; last: boolean },
  ) => ReactNode;
};

/** Longer than this, a note leaves the exercise's own block and may go on over the page. */
const SHORT = 240;

export function assemble(r: Reading, f: Family): Piece[] {
  const { w, locale } = r;
  const out: Piece[] = [];
  if (r.showCover)
    out.push({
      id: 'cover',
      anchor: 'cover',
      section: 'cover',
      whole: true,
      node: f.cover(r),
    });

  /* The week is the table of contents: "what do I do today" is why the book is opened. */
  const week: WeekLine[] = r.week.length
    ? r.week
    : r.chapters.map((c) => ({
        day: 0,
        name: c.name,
        place: c.id,
        chapter: c,
        note: null,
      }));
  /* A list of one is no list. */
  const listed = week.length > 1 || r.notes.length > 0 || r.counted;
  const first = { section: 'contents', group: 'contents', loose: true };
  if (listed)
    out.push({
      ...first,
      id: 'contents',
      anchor: 'contents',
      start: true,
      head: true,
      node: f.title(
        r.week.length ? (r.week.length === 7 ? w.week : w.days) : w.contents,
      ),
    });
  if (listed)
    week.forEach((l, i) =>
      out.push({
        ...first,
        id: `week-${i}`,
        node: f.weekLine(r, l, week.length > 8),
      }),
    );
  if (r.notes.length || r.counted)
    out.push({ ...first, id: 'more', node: f.more(r) });

  r.notes.forEach((n, i) => {
    const group = `note-${i}`;
    if (!i)
      out.push({
        id: 'notes',
        anchor: 'notes',
        section: 'notes',
        group,
        start: true,
        head: true,
        node: f.title(w.notes),
      });
    out.push({
      id: group,
      section: 'notes',
      group,
      text: n.body,
      again: f.again(w.notes),
      node: f.note(n.body, n.title),
    });
  });

  for (const c of r.chapters) {
    out.push({
      id: c.id,
      anchor: c.id,
      section: c.id,
      start: true,
      bleed: true,
      node: f.opener(r, c),
    });
    f.glance?.(r, c).forEach((node, i) =>
      out.push({
        id: `${c.id}-g${i}`,
        section: c.id,
        group: `${c.id}-g`,
        loose: true,
        node,
      }),
    );
    const dayNote = wrote(c.kind === 'work' ? c.day.notes : c.day.note);
    if (dayNote)
      out.push({
        id: `${c.id}-note`,
        section: c.id,
        group: `${c.id}-note`,
        text: dayNote,
        node: f.note(dayNote),
      });
    const list: (Move | Meal)[] =
      c.kind === 'work' ? c.day.exercises : c.day.meals;
    list.forEach((thing, i) => {
      const at: Spot = { c, i, of: list.length };
      const group = `${c.id}-${thing.id}`;
      const own: Piece[] = [];
      const base = { section: c.id, group };
      if (c.kind === 'work') {
        const m = thing as Move;
        const notes = [m.description, m.coachingNote]
          .map(wrote)
          .filter((x): x is string => x !== null);
        const long = notes.some((n) => n.length > SHORT);
        own.push({
          ...base,
          id: group,
          head: long,
          node: f.move(
            r,
            m,
            at,
            long ? [] : notes,
            long ? null : f.instead(r, m),
          ),
        });
        if (long) {
          notes.forEach((n, k) =>
            own.push({
              ...base,
              id: `${group}-n${k}`,
              text: n,
              node: f.note(n, undefined, true),
            }),
          );
          own.push({ ...base, id: `${group}-more`, node: f.instead(r, m) });
        }
        own[0]!.again = f.again(m.name);
      } else {
        const m = thing as Meal;
        const note = mealNote(m);
        own.push({ ...base, id: group, head: true, node: f.meal(r, m, at) });
        if (note)
          own.push({
            ...base,
            id: `${group}-n`,
            text: note,
            node: f.note(note),
          });
        m.items.forEach((x) =>
          own.push({ ...base, id: `${group}-${x.id}`, node: f.food(r, x) }),
        );
        own.push({ ...base, id: `${group}-end`, node: f.mealEnd(r, m) });
        own[0]!.again = f.again(say(m.name, locale));
      }
      own[0]!.anchor = group;
      own[0]!.start = i === 0 && f.turn(c);
      if (f.ground) {
        own.forEach((p, k) => {
          p.node = f.ground!(r, at, p.node, {
            first: k === 0,
            last: k === own.length - 1,
          });
        });
        own[0]!.again = f.ground(r, at, own[0]!.again, {
          first: true,
          last: false,
        });
      }
      out.push(...own);
    });
  }

  if (r.counted) {
    const { title, day } = f.numbers;
    r.chapters.forEach((c, n) => {
      if (c.kind !== 'food') return;
      const group = `numbers-${c.id}`;
      const heads = [w.kcal, w.protein, w.carbs, w.fat];
      const cells = (m: Meal['totals']) =>
        [m.kcal, m.protein, m.carbs, m.fat].map((v, i) => (
          <td key={i}>
            <Num>{int(v)}</Num>
          </td>
        ));
      const head = (
        <div className={`bx-numbers ${day}`}>
          <table>
            <thead>
              <tr>
                <th>
                  <Name>{c.name}</Name>
                  {c.when ? <small>{c.when}</small> : null}
                </th>
                {heads.map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
          </table>
        </div>
      );
      if (!n)
        out.push({
          id: 'numbers',
          anchor: 'numbers',
          section: 'numbers',
          group,
          start: true,
          head: true,
          loose: true,
          again: head,
          node: title(r),
        });
      out.push({
        id: group,
        section: 'numbers',
        group,
        start: n > 0,
        head: true,
        loose: true,
        again: head,
        node: head,
      });
      c.day.meals.forEach((m, i) =>
        out.push({
          id: `${group}-${m.id}`,
          section: 'numbers',
          group,
          node: (
            <div className={`bx-numbers ${day}`}>
              <table>
                <tbody>
                  <tr data-sum="">
                    <th>
                      <Name>{say(m.name, locale)}</Name>
                      {m.trainingOnly ? <small>{w.trainingOnly}</small> : null}
                    </th>
                    {cells(m.totals)}
                  </tr>
                  {m.items.flatMap((x) => [
                    <tr key={x.id}>
                      <th>
                        <Name>{say(x.name, locale)}</Name>
                      </th>
                      {cells(x.macros)}
                    </tr>,
                    ...x.alternatives.map((a) => (
                      <tr key={`${x.id}${a.id}`} data-or="">
                        <th>
                          {w.or} <Name>{say(a.name, locale)}</Name>
                        </th>
                        {cells(a.macros)}
                      </tr>
                    )),
                  ])}
                  {i === c.day.meals.length - 1 ? (
                    <tr data-sum="" data-day="">
                      <th>{w.dayTotal}</th>
                      {cells(c.day.planned)}
                    </tr>
                  ) : null}
                  {i === c.day.meals.length - 1 &&
                  c.day.restPlanned &&
                  hasMacros(c.day.restPlanned) ? (
                    <tr data-sum="" data-rest="">
                      <th>{w.onRest}</th>
                      {cells(c.day.restPlanned)}
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ),
        }),
      );
    });
  }
  return out;
}
