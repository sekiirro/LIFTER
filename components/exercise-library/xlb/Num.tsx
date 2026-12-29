'use client';

/** A number that is edited where it is read. Empty is "not known"; 0 is a value. */
import {
  memo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import type { Exercise } from '../../../lib/exercise-catalog/types';
import { inText, parseNumber, writeNumber, type NumberField } from './model';
import { useLibrary, type Store } from './store';

/** For a browser that cannot size a field to its text: slashes and spaces are half as wide as a digit. */
const widthOf = (s: string) =>
  [...s].reduce((n, c) => n + (/[\d–]/.test(c) ? 1 : 0.46), 0);
/** Ten sets of RIR do not fit a column. At rest it shows where they start and end; in the field, all of them. */
const ends = (s: string) => {
  const all = s.split(' / ');
  return all.length > 4 ? `${all[0]} … ${all.at(-1)}` : s;
};
const STEP: Record<NumberField, number> = {
  sets: 1,
  reps: 1,
  rir: 1,
  rest: 15,
};

type Move = (key: string, field: NumberField, dx: number, dy: number) => void;
type Paste = (key: string, field: NumberField, lines: string[]) => void;

export function Num({
  e,
  field,
  label,
  big,
  grid,
  move,
  paste,
}: {
  e: Exercise;
  field: NumberField;
  label: string;
  big?: boolean;
  grid?: boolean;
  move?: Move;
  paste?: Paste;
}) {
  const {
    t,
    now,
    setNumbers,
    setTyping,
    drafts,
    own,
    workspace,
    shared,
    follow,
    locale,
  } = useLibrary();
  const keys =
    field === 'reps' ? (['reps', 'seconds'] as const) : ([field] as const);
  const unsaved = keys.some(
    (k) => drafts[e.key]?.defaults && k in drafts[e.key]!.defaults!,
  );
  const mine =
    !!workspace &&
    !e.workspace &&
    keys.some((k) => own[e.key]?.defaults && k in own[e.key]!.defaults!);
  const theirs = mine && grid ? (shared(e.key)?.defaults ?? null) : null;
  return (
    <Cell
      id={e.key}
      field={field}
      value={writeNumber(field, now(e).defaults)}
      label={label}
      big={big}
      grid={grid}
      unsaved={unsaved}
      mine={mine}
      everyone={
        theirs
          ? t.sharedIs(inText(writeNumber(field, theirs), locale) || t.unknown)
          : undefined
      }
      follow={follow}
      t={t}
      setNumbers={setNumbers}
      setTyping={setTyping}
      move={move}
      pasteDown={paste}
    />
  );
}

/** Drawn again only when its own value changes: a page may hold thousands of these. */
const Cell = memo(function Cell({
  id: owner,
  field,
  value,
  label,
  big,
  grid,
  unsaved,
  mine,
  everyone,
  follow,
  t,
  setNumbers,
  setTyping,
  move,
  pasteDown,
}: {
  id: string;
  field: NumberField;
  value: string;
  label: string;
  big?: boolean;
  grid?: boolean;
  unsaved: boolean;
  mine: boolean;
  /** What every workspace uses, said while an own value is being looked at. */
  everyone?: string;
  follow: Store['follow'];
  t: Store['t'];
  setNumbers: Store['setNumbers'];
  setTyping: Store['setTyping'];
  move?: Move;
  pasteDown?: Paste;
}) {
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [on, setOn] = useState(false);
  const shown = text ?? value;
  const halfway = text !== null && text.trim() !== value && !problem;
  useEffect(() => {
    if (!halfway) return;
    setTyping(true);
    return () => setTyping(false);
  }, [halfway, setTyping]);
  /* A press selects the whole value, so typing replaces it. */
  useLayoutEffect(() => {
    if (on) input.current?.select();
  }, [on]);
  /* A value that changed under a finished edit is simply shown. */
  useEffect(() => {
    if (document.activeElement !== input.current) setProblem(null);
  }, [value]);

  const read = (raw: string) => {
    const r = parseNumber(field, raw);
    if (!r.ok) return (setProblem(t.problem[r.problem]), false);
    setProblem(null);
    if (raw.trim() !== value) setNumbers([{ key: owner, value: r.value }]);
    return true;
  };
  const done = () => {
    if (text === null) return true;
    const ok = read(text);
    if (ok) setText(null);
    return ok;
  };
  const step = (by: number) => {
    const p = parseNumber(field, shown);
    if (!p.ok) return;
    const v = p.value;
    const next =
      field === 'reps'
        ? v.seconds
          ? {
              seconds: {
                min: Math.max(1, v.seconds.min + by * 5),
                max: Math.min(600, v.seconds.max + by * 5),
              },
            }
          : v.reps
            ? {
                reps: {
                  min: Math.min(100, Math.max(1, v.reps.min + by)),
                  max: Math.min(100, Math.max(1, v.reps.max + by)),
                },
              }
            : { reps: { min: 8, max: 12 } }
        : field === 'rir'
          ? {
              rir: v.rir?.length
                ? v.rir.map((r) => Math.min(5, Math.max(0, r + by)))
                : [1],
            }
          : field === 'sets'
            ? {
                sets: Math.min(
                  20,
                  Math.max(1, (v.sets ?? (by > 0 ? 0 : 2)) + by),
                ),
              }
            : {
                rest: Math.min(
                  600,
                  Math.max(0, (v.rest ?? (by > 0 ? 45 : 75)) + by * STEP.rest),
                ),
              };
    setText(null);
    setProblem(null);
    setNumbers([{ key: owner, value: next }]);
  };
  const onKey = (k: KeyboardEvent<HTMLInputElement>) => {
    if (k.key === 'Escape' && (text !== null || problem)) {
      k.stopPropagation();
      k.preventDefault();
      setText(null);
      setProblem(null);
      return;
    }
    if (k.key === 'Enter') {
      k.preventDefault();
      if (!done()) return;
      if (move) move(owner, field, 0, 1);
      else input.current?.blur();
      return;
    }
    if (k.key === 'ArrowUp' || k.key === 'ArrowDown') {
      const by = k.key === 'ArrowUp' ? 1 : -1;
      k.preventDefault();
      if (move && !k.altKey) return void (done() && move(owner, field, 0, -by));
      return step(by);
    }
    if (
      move &&
      text === null &&
      (k.key === 'ArrowLeft' || k.key === 'ArrowRight')
    ) {
      k.preventDefault();
      const rtl =
        getComputedStyle(k.currentTarget).direction === 'rtl' ? -1 : 1;
      move(owner, field, (k.key === 'ArrowRight' ? 1 : -1) * rtl, 0);
    }
  };
  const paste = (c: ClipboardEvent<HTMLInputElement>) => {
    const lines = c.clipboardData
      .getData('text')
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.trim());
    while (lines.length && !lines.at(-1)) lines.pop();
    if (lines.length < 2 || !pasteDown) return;
    c.preventDefault();
    setText(null);
    pasteDown(owner, field, lines);
  };
  return (
    <span
      className="xlb-num"
      data-big={big || undefined}
      data-field={field}
      data-unknown={!shown || undefined}
      data-unsaved={unsaved || undefined}
      data-own={mine || undefined}
      data-bad={problem ? '' : undefined}
      style={
        {
          '--xlb-w': `calc(${Math.max(widthOf(grid ? ends(shown) : shown), big ? 1 : 2).toFixed(2)}ch + 10px)`,
        } as CSSProperties
      }
    >
      <input
        ref={input}
        value={grid && !on ? ends(shown) : shown}
        title={grid && ends(shown) !== shown ? shown : undefined}
        aria-label={
          grid && ends(shown) !== shown ? `${label}${t.comma}${shown}` : label
        }
        aria-invalid={!!problem}
        aria-describedby={problem ? id : undefined}
        dir="ltr"
        inputMode={
          field === 'reps' || field === 'rir' || field === 'rest'
            ? 'text'
            : 'numeric'
        }
        autoComplete="off"
        spellCheck={false}
        data-cell={grid ? `${owner}:${field}` : undefined}
        data-typing={text !== null || undefined}
        data-long={shown.length > 13 || undefined}
        onMouseDown={(m) => {
          if (document.activeElement === input.current) return;
          m.preventDefault();
          input.current?.focus();
        }}
        onFocus={(f) => (setOn(true), f.currentTarget.select())}
        onChange={(c) => (setText(c.currentTarget.value), setProblem(null))}
        onBlur={() => (setOn(false), done())}
        onKeyDown={onKey}
        onPaste={paste}
      />
      {problem && (
        <span id={id} role="alert" className="xlb-problem">
          {problem}
        </span>
      )}
      {everyone && on && !problem && (
        <span className="xlb-problem xlb-everyone">
          {everyone}{' '}
          <button
            type="button"
            className="xlb-link"
            tabIndex={-1}
            onMouseDown={(m) => m.preventDefault()}
            onClick={() => (
              setText(null),
              follow(owner, field === 'reps' ? ['reps', 'seconds'] : [field]),
              input.current?.blur()
            )}
          >
            {t.useShared}
          </button>
        </span>
      )}
    </span>
  );
});
