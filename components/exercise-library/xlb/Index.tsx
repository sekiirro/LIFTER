'use client';

/** The list: a line is an exercise. In names it ends with its equipment, in numbers with its four numbers. */
import { Plus } from 'lucide-react';
import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  SearchResult,
  Understood,
} from '../../../lib/exercise-catalog/search';
import type {
  Catalogue,
  Equipment,
  Exercise,
  Locale,
  Muscle,
  Region,
} from '../../../lib/exercise-catalog/types';
import {
  EQUIPMENT_NAMES,
  MUSCLE_NAMES,
  REGION_NAMES,
} from '../../../lib/exercise-catalog/vocabulary';
import {
  NUMBER_FIELDS,
  known,
  nameOf,
  parseNumber,
  runsOf,
  sections,
  type NumberField,
  type Run,
  type Section,
} from './model';
import { Glyph } from './glyphs';
import { Num } from './Num';
import { Ours, Row, RunList, Title, useBody } from './parts';
import { useLibrary } from './store';

type Open = (e: Exercise) => void;

/** Fills what is unknown in a column, never what is known. */
function useFill() {
  const { now, setNumbers } = useLibrary();
  return (list: readonly Exercise[], field: NumberField, raw: string) => {
    const r = parseNumber(field, raw);
    if (!r.ok || !raw.trim()) return r.ok ? null : r.problem;
    setNumbers(
      list
        .filter((e) => !known(field, now(e).defaults))
        .map((e) => ({ key: e.key, value: r.value })),
    );
    return null;
  };
}

type Walk = (key: string, f: NumberField, dx: number, dy: number) => void;
type Paste = (key: string, f: NumberField, lines: string[]) => void;

/** One number for every exercise of a movement that has none yet. */
function FillCell({
  run,
  field,
  name,
}: {
  run: Run;
  field: NumberField;
  name: string;
}) {
  const { t, now } = useLibrary();
  const fill = useFill();
  const [text, setText] = useState('');
  const [bad, setBad] = useState<string | null>(null);
  const blanks = run.list.filter((e) => !known(field, now(e).defaults)).length;
  if (!blanks) return <span />;
  const go = () => {
    if (!text.trim()) return;
    const p = fill(run.list, field, text);
    setBad(p ? t.problem[p] : null);
    if (!p) setText('');
  };
  return (
    <span className="xlb-fill" data-bad={bad ? '' : undefined}>
      <input
        dir="ltr"
        value={text}
        placeholder={t.fillShort(blanks)}
        aria-label={`${t.fill(t[field])}${t.comma}${name}`}
        title={t.fill(t[field])}
        onChange={(c) => (setText(c.target.value), setBad(null))}
        onBlur={() => !bad && setText('')}
        onKeyDown={(k) =>
          k.key === 'Enter'
            ? (k.preventDefault(), go())
            : k.key === 'Escape' &&
              (k.stopPropagation(), setText(''), setBad(null))
        }
      />
      {bad && (
        <span role="alert" className="xlb-problem">
          {bad}
        </span>
      )}
    </span>
  );
}

const NumberRow = memo(function NumberRow({
  e,
  onOpen,
  move,
  paste,
}: {
  e: Exercise;
  onOpen: Open;
  move: Walk;
  paste: Paste;
}) {
  const { locale, t } = useLibrary();
  const body = useBody();
  return (
    <div
      className="xlb-row"
      onPointerEnter={() => body.point(e)}
      onPointerLeave={() => body.point(null)}
      onFocus={() => body.point(e)}
    >
      <button
        type="button"
        className="xlb-row-name"
        data-word={e.key}
        onClick={() => onOpen(e)}
      >
        <span data-name="">
          <Title e={e} />
        </span>
        {e.workspace && <Ours />}
      </button>
      <span
        className="xlb-row-tool"
        title={
          e.equipment[0] ? EQUIPMENT_NAMES[e.equipment[0]][locale] : t.noTool
        }
      >
        <Glyph of={e.equipment[0] ?? null} />
      </span>
      {NUMBER_FIELDS.map((f) => (
        <Num
          key={f}
          e={e}
          field={f}
          grid
          label={`${t[f]}${t.comma}${nameOf(e, locale)}`}
          move={move}
          paste={paste}
        />
      ))}
    </div>
  );
});

const NumberRun = memo(function NumberRun({
  run,
  onOpen,
  move,
  paste,
}: {
  run: Run;
  onOpen: Open;
  move: Walk;
  paste: Paste;
}) {
  const { catalogue, locale } = useLibrary();
  const name = catalogue?.movements[run.movement]?.[locale] ?? run.movement;
  return (
    <div
      className="xlb-run xlb-run-numbers"
      data-family={`${run.movement}:${run.muscle ?? ''}`}
    >
      {run.list.length > 1 && (
        <div className="xlb-row xlb-row-head">
          <h3>{name}</h3>
          <span />
          {NUMBER_FIELDS.map((field) => (
            <FillCell key={field} run={run} field={field} name={name} />
          ))}
        </div>
      )}
      {run.list.map((e) => (
        <NumberRow
          key={e.key}
          e={e}
          onOpen={onOpen}
          move={move}
          paste={paste}
        />
      ))}
    </div>
  );
});

/** The first so many movements, in their sections. */
function visible(all: Section[], count: number) {
  if (count === Infinity) return all;
  const out: Section[] = [];
  let left = count;
  for (const s of all) {
    if (left <= 0) break;
    out.push(s.runs.length <= left ? s : { ...s, runs: s.runs.slice(0, left) });
    left -= s.runs.length;
  }
  return out;
}

/** One column of the page, top to bottom, as it is on screen. */
const cellsOf = (root: HTMLElement | null, field: NumberField) =>
  [...(root?.querySelectorAll<HTMLInputElement>('[data-cell]') ?? [])].filter(
    (c) => c.dataset.cell!.endsWith(`:${field}`),
  );

/** Rows a page draws at once. The rest follow while nothing else is happening. */
const AT_ONCE = 250;
const soon = (f: () => void) => {
  if ('requestIdleCallback' in window) {
    const id = window.requestIdleCallback(f, { timeout: 200 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(f, 30);
  return () => clearTimeout(id);
};

/** What the four numbers of the lines below are. */
function Columns() {
  const { t } = useLibrary();
  return (
    <div className="xlb-section-head xlb-row xlb-columns" aria-hidden="true">
      <span />
      <span />
      {NUMBER_FIELDS.map((f) => (
        <span key={f} className="xlb-column">
          {t[f]}
        </span>
      ))}
    </div>
  );
}

export function Index({
  only,
  whole,
  beyond,
  onOpen,
  onSection,
  onAdd,
}: {
  /** What a typed search leaves. */ only: SearchResult | null;
  /** Draw all of it now: the place to return to may be far down. */ whole: boolean;
  onOpen: Open;
  onSection: (m: string) => void;
  beyond: boolean;
  onAdd: () => void;
}) {
  const {
    t,
    locale,
    open,
    listed,
    catalogue,
    place: here,
    go,
    setNumbers,
  } = useLibrary();
  const place = useMemo(
    () => (beyond ? { ...here, muscle: null, equipment: null } : here),
    [here, beyond],
  );
  const root = useRef<HTMLDivElement>(null);
  const numbers = place.view === 'numbers';
  const kept = useMemo(
    () =>
      only &&
      new Set(
        (only.matches.length ? only.matches : (only.near?.matches ?? [])).map(
          (m) => m.exercise.key,
        ),
      ),
    [only],
  );
  const list = useMemo(
    () =>
      (beyond ? open : listed).filter(
        (e) =>
          (!place.equipment || e.equipment.includes(place.equipment)) &&
          (!kept || kept.has(e.key)),
      ),
    [open, listed, beyond, place.equipment, kept],
  );
  const order = useMemo(() => catalogue?.movements ?? {}, [catalogue]);
  const all = useMemo(() => sections(list, order), [list, order]);
  const shown = place.muscle
    ? all.filter((s) => s.muscle === place.muscle)
    : all;
  const helps = useMemo(
    () =>
      place.muscle
        ? runsOf(
            list.filter((e) => e.secondary.includes(place.muscle!)),
            null,
            order,
          )
        : [],
    [list, place.muscle, order],
  );

  /* Families drawn so far. A long page of numbers starts with what is on screen. */
  const long = numbers && !whole && list.length > AT_ONCE;
  const total = shown.reduce((n, s) => n + s.runs.length, 0) + helps.length;
  const [drawn, setDrawn] = useState({ long, count: long ? 4 : Infinity });
  if (drawn.long !== long) setDrawn({ long, count: long ? 4 : Infinity });
  useEffect(() => {
    if (drawn.count >= total) return;
    return soon(() =>
      startTransition(() => setDrawn((d) => ({ ...d, count: d.count + 6 }))),
    );
  }, [drawn, total]);

  const move = useCallback(
    (key: string, f: NumberField, dx: number, dy: number) => {
      const column =
        NUMBER_FIELDS[Math.min(3, Math.max(0, NUMBER_FIELDS.indexOf(f) + dx))]!;
      const inColumn = cellsOf(root.current, column);
      const i =
        inColumn.findIndex((c) => c.dataset.cell === `${key}:${column}`) + dy;
      const to = inColumn[Math.min(inColumn.length - 1, Math.max(0, i))];
      to?.focus();
      to?.scrollIntoView({ block: 'nearest' });
    },
    [],
  );
  const paste = useCallback(
    (key: string, f: NumberField, lines: string[]) => {
      const column = cellsOf(root.current, f);
      const from = column.findIndex((c) => c.dataset.cell === `${key}:${f}`);
      setNumbers(
        lines.flatMap((l, i) => {
          const cell = column[from + i];
          const r = parseNumber(f, l);
          return cell && r.ok && l
            ? [{ key: cell.dataset.cell!.split(':')[0]!, value: r.value }]
            : [];
        }),
      );
    },
    [setNumbers],
  );
  const Block = (r: Run, id: string) =>
    numbers ? (
      <NumberRun key={id} run={r} onOpen={onOpen} move={move} paste={paste} />
    ) : (
      <RunList key={id} run={r} onOpen={onOpen} />
    );

  if (kept && !shown.length && !helps.length)
    return (
      <div className="xlb-empty" role="status">
        <p>{t.nothing(place.q.trim())}</p>
        <button type="button" className="xlb-second" onClick={onAdd}>
          <Plus aria-hidden size={17} />
          {t.addIt}
        </button>
      </div>
    );
  if (!shown.length && !helps.length)
    return place.video || place.ours ? (
      <div className="xlb-empty" role="status">
        <p>{t.noneOf}</p>
        <button
          type="button"
          className="xlb-second"
          onClick={() => go({ video: null, ours: false })}
        >
          {t.allExercises}
        </button>
      </div>
    ) : (
      <p className="xlb-empty">{t.nothingHere}</p>
    );
  return (
    <div
      ref={root}
      className="xlb-index"
      data-numbers={numbers || undefined}
      data-column={place.column}
    >
      {visible(shown, drawn.count).map((s) => (
        <section
          key={s.muscle}
          className="xlb-section"
          data-section={s.muscle}
          aria-labelledby={`xlb-m-${s.muscle}`}
        >
          {place.muscle ? (
            <h2 id={`xlb-m-${s.muscle}`} className="xlb-sr">
              {MUSCLE_NAMES[s.muscle][locale]}
            </h2>
          ) : null}
          {place.muscle && numbers && <Columns />}
          {!place.muscle && (
            <header
              className={
                numbers
                  ? 'xlb-section-head xlb-row xlb-columns'
                  : 'xlb-section-head'
              }
            >
              <h2 id={`xlb-m-${s.muscle}`}>
                <button
                  type="button"
                  onClick={() => (
                    go({ muscle: s.muscle }),
                    onSection(s.muscle)
                  )}
                >
                  {MUSCLE_NAMES[s.muscle][locale]}
                </button>
              </h2>
              {numbers ? (
                <>
                  <span />
                  {NUMBER_FIELDS.map((f) => (
                    <span key={f} className="xlb-column">
                      {t[f]}
                    </span>
                  ))}
                </>
              ) : (
                <span>{t.countOf(s.count)}</span>
              )}
            </header>
          )}
          {s.runs.map((r) => Block(r, r.movement))}
        </section>
      ))}
      {helps.length > 0 && drawn.count >= total && (
        <section className="xlb-section" data-helps="">
          <header className="xlb-section-head xlb-section-helps">
            <h2>{t.helps(MUSCLE_NAMES[place.muscle!][locale])}</h2>
            <span>
              {t.countOf(helps.reduce((n, r) => n + r.list.length, 0))}
            </span>
          </header>
          {helps.map((r) => Block(r, `h-${r.movement}`))}
        </section>
      )}
    </div>
  );
}

/** What a word was taken to mean, in the reader's language. */
function meaningOf(
  u: Understood,
  locale: Locale,
  catalogue: Catalogue | null,
): string {
  const c = u.concept;
  if (!c || c.codes.length > 3) return u.words;
  const name = (code: string) =>
    c.kind === 'muscle'
      ? MUSCLE_NAMES[code as Muscle][locale]
      : c.kind === 'region'
        ? REGION_NAMES[code as Region][locale]
        : c.kind === 'equipment'
          ? EQUIPMENT_NAMES[code as Equipment][locale]
          : ((c.kind === 'movement'
              ? catalogue?.movements
              : catalogue?.traits)?.[code]?.[locale] ?? code);
  return c.codes.map(name).join(locale === 'ar' ? ' أو ' : ' or ');
}

/** Typed search answers with the same lines, movement by movement, and says why each one is here. */
export function Results({
  result,
  beyond,
  onOpen,
  onAdd,
  onUp,
}: {
  result: SearchResult;
  /** None of this is in the muscle or the equipment chosen earlier. */ beyond?: boolean;
  onOpen: Open;
  onAdd: (() => void) | null;
  onUp: () => void;
}) {
  const { t, locale, catalogue, place, workspace } = useLibrary();
  const why = (m: SearchResult['matches'][number]) =>
    m.reason === 'alias' ? (
      <bdi>
        {m.exercise.aliases.find((a) =>
          a.toLowerCase().includes(place.q.trim().toLowerCase()),
        ) ?? t.reason.alias}
      </bdi>
    ) : undefined;
  const groups = useMemo(() => {
    const by = new Map<string, SearchResult['matches']>();
    for (const m of result.matches)
      by.set(m.exercise.movement, [...(by.get(m.exercise.movement) ?? []), m]);
    return [...by];
  }, [result]);
  const sure = result.confidence === 'exact' || result.confidence === 'clear';
  const fixed = result.understood.some((u) => u.corrected);
  /* Said once, above the answers: the light on the body says the same. */
  const said = result.understood
    .filter((u) => u.concept)
    .map((u) => meaningOf(u, locale, catalogue))
    .filter((x, i, l) => l.indexOf(x) === i);
  const dropped =
    result.near &&
    (result.understood.find((u) => u.words === result.near!.without) ?? null);
  const walk = (k: React.KeyboardEvent<HTMLDivElement>) => {
    if (k.key !== 'ArrowDown' && k.key !== 'ArrowUp') return;
    const all = [
      ...k.currentTarget.querySelectorAll<HTMLButtonElement>('[data-result]'),
    ];
    const i =
      all.indexOf(document.activeElement as HTMLButtonElement) +
      (k.key === 'ArrowDown' ? 1 : -1);
    k.preventDefault();
    if (i < 0) onUp();
    else all[Math.min(i, all.length - 1)]?.focus();
  };
  return (
    <div className="xlb-results" onKeyDown={walk}>
      <p className="xlb-sr" role="status">
        {t.results(result.matches.length)}
      </p>
      {beyond && (
        <p className="xlb-fixed">
          {t.beyond(
            [
              place.muscle && MUSCLE_NAMES[place.muscle][locale],
              place.equipment && EQUIPMENT_NAMES[place.equipment][locale],
              place.video &&
                (workspace ? t.videoHere : t.videoAll)[place.video],
              place.ours && t.onlyHere,
            ]
              .filter(Boolean)
              .join(locale === 'ar' ? '، ' : ', '),
          )}
        </p>
      )}
      {!beyond &&
        result.matches.length > 0 &&
        result.confidence !== 'exact' &&
        said.length > 0 && (
          <p className="xlb-fixed">
            {fixed ? (
              <>
                {t.corrected('')}
                <bdi>{said.join(locale === 'ar' ? '، ' : ', ')}</bdi>
              </>
            ) : (
              said.join(locale === 'ar' ? '، ' : ', ')
            )}
          </p>
        )}
      {!result.matches.length && !result.near && (
        <div className="xlb-empty">
          <p>{t.nothing(place.q.trim())}</p>
          {onAdd && (
            <button type="button" className="xlb-second" onClick={onAdd}>
              <Plus aria-hidden size={17} />
              {t.addIt}
            </button>
          )}
        </div>
      )}
      {groups.map(([movement, matches], g) => (
        <ul
          key={movement}
          className="xlb-run"
          aria-label={catalogue?.movements[movement]?.[locale]}
        >
          {matches.map((m, i) => (
            <Row
              key={m.exercise.key}
              result
              e={m.exercise}
              note={why(m)}
              sure={sure && !g && !i}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ))}
      {result.near && (
        <section className="xlb-section" data-near="">
          <header className="xlb-section-head xlb-section-helps">
            <h2>
              {t.without(
                dropped
                  ? locale === 'en'
                    ? meaningOf(dropped, locale, catalogue).toLowerCase()
                    : meaningOf(dropped, locale, catalogue)
                  : result.near.without,
              )}
            </h2>
          </header>
          <ul className="xlb-run">
            {result.near.matches.map((m) => (
              <Row
                key={m.exercise.key}
                result
                e={m.exercise}
                note={why(m)}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
