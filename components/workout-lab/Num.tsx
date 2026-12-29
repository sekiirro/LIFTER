'use client';

/*
 * A number that is its own control. Press and type; pull sideways to change it; pull down to give it to the exercises
 * below; arrows walk the sheet. The wheel does nothing on purpose: scrolling past must never change a plan.
 */
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  cleanRange,
  nudgeField,
  readField,
  setField,
  type Field,
  type FieldValue,
} from '../../lib/workout-lab/ops';
import { readLine } from '../../lib/workout-lab/read';
import { plain } from '../../lib/workout-lab/text';
import {
  REPS_MAX,
  REST_MAX,
  RIR_MAX,
  SECONDS_MAX,
  SETS_MAX,
  working,
  type Id,
  type Item,
  type Range,
} from '../../lib/workout-lab/types';
import { giveReps, misread, step as stepRow } from './actions';
import { byKey, nod, told } from './motion';
import { useLab, useLabStore, type Lab } from './store';
import { rangeText, restText, rirShort, rirText } from './words';

export const FIELDS: Field[] = ['sets', 'reps', 'rir', 'rest'];
export const cellKey = (id: Id, field: Field) => `${id}:${field}`;
export const cellNode = (id: Id, field: Field) =>
  document.querySelector<HTMLElement>(
    `.ec [data-cell="${CSS.escape(cellKey(id, field))}"]`,
  );

/** What a coach may type into one cell. undefined = not understood. */
export function readCell(
  field: Field,
  typed: string,
  timed: boolean,
): { value: FieldValue; warm?: number; unit?: 'reps' | 'seconds' } | undefined {
  const s = plain(typed).trim();
  if (!s) return { value: null };
  if (field === 'sets') {
    const m = /^(?:(\d{1,2})\s*\+\s*)?(\d{1,2})$/.exec(s);
    return m
      ? {
          value: Math.min(Number(m[2]), SETS_MAX),
          ...(m[1] !== undefined ? { warm: Number(m[1]) } : {}),
        }
      : undefined;
  }
  if (field === 'reps') {
    const m =
      /^(\d{1,3})(?:\s*[-/ ]\s*(\d{1,3}))?\s*[a-z\u0621-\u064a"]*$/.exec(s);
    if (!m || Number(m[1]) < 1) return undefined;
    /* "30s" and "10 reps" say the unit; a number alone keeps the one that is there. */
    const unit =
      /(?:s|secs?|seconds?|"|ث|ثانيه|ثواني)$/.test(s) && !/reps$/.test(s)
        ? ('seconds' as const)
        : /(?:r|reps?|عده|عدات|مره|مرات)$/.test(s)
          ? ('reps' as const)
          : undefined;
    return {
      value: cleanRange(
        { min: Number(m[1]), max: Number(m[2] ?? m[1]) },
        (unit ? unit === 'seconds' : timed) ? SECONDS_MAX : REPS_MAX,
      ),
      ...(unit ? { unit } : {}),
    };
  }
  if (field === 'rir') {
    const m = /^@?\s*(\d)$/.exec(s);
    if (m) return Number(m[1]) <= RIR_MAX ? { value: Number(m[1]) } : undefined;
    /* 210, 2-1-0, 2 1 0: one for each set. */
    if (/^[0-5](?:[\s,/·-]*[0-5])+$/.test(s))
      return { value: s.match(/[0-5]/g)!.map(Number) };
    const rir = readLine(`x ${s}`).rx.rir;
    return rir === undefined ? undefined : { value: rir };
  }
  if (/^\d$/.test(s)) return { value: Number(s) * 60 };
  if (/^\d{1,3}$/.test(s))
    return Number(s) <= REST_MAX ? { value: Number(s) } : undefined;
  const rest = readLine(`راحه ${s}`).rx.rest;
  return rest === undefined ? undefined : { value: rest };
}

export function cellText(item: Item, field: Field, short = false): string {
  const v = readField(item, field);
  if (field === 'reps') return rangeText(v as Range | null);
  if (field === 'rest') return v === null ? '' : restText(v as number);
  if (field === 'sets') return working(item) ? String(v) : '';
  return (short ? rirShort : rirText)(v as number | number[] | null);
}

/** The exercises one change speaks for: the chosen ones when this is one of them. */
export const speaksFor = (lab: Lab, id: Id): ReadonlySet<Id> =>
  lab.get().picked.has(id) && lab.get().picked.size > 1
    ? lab.get().picked
    : new Set([id]);
const LABEL: Record<Field, [string, string]> = {
  sets: ['مجموعات', 'sets'],
  warm: ['إحماء', 'warm-up'],
  reps: ['عدّات', 'reps'],
  rir: ['RIR', 'RIR'],
  rest: ['راحة', 'rest'],
};
export const fieldName = (lab: Lab, f: Field) =>
  lab.t(LABEL[f][0], LABEL[f][1]);

const PACE: Record<Field, number> = {
  sets: 16,
  warm: 16,
  reps: 11,
  rir: 18,
  rest: 9,
};

/** Goes to the cell beside, above or below. Up and down stay in the day that is open. */
export function walk(
  from: HTMLElement,
  dx: number,
  dy: number,
): HTMLElement | null {
  const [id, field] = (from.dataset.cell ?? '').split(':') as [Id, Field];
  const sheet = from.closest('[data-sheet]');
  if (!sheet) return null;
  if (dx) {
    const next = FIELDS[FIELDS.indexOf(field) + dx];
    return next
      ? sheet.querySelector(`[data-cell="${CSS.escape(`${id}:${next}`)}"]`)
      : null;
  }
  const column = [
    ...sheet.querySelectorAll<HTMLElement>(`[data-field="${field}"]`),
  ];
  return column[column.indexOf(from) + dy] ?? null;
}

type Pull = {
  id: number;
  x: number;
  y: number;
  way: null | 'side' | 'down';
  part: 'min' | 'max' | 'both';
  steps: number;
  ids: ReadonlySet<Id>;
  reach: Id[];
  moved: boolean;
};

export const Num = memo(function Num({
  item,
  field,
  compact,
}: {
  item: Item;
  field: Field;
  compact?: boolean;
}) {
  const lab = useLabStore();
  const [typed, setTyped] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pull = useRef<Pull | null>(null);
  const first = useRef(false);
  const text = cellText(item, field);
  const base = useLab((s) => {
    if (!s.preview) return null;
    const was = lab.itemOf(item.id);
    return was ? cellText(was, field) : null;
  });
  const changed = base !== null && base !== text;
  const name = `${lab.nameOf(item.ex)}, ${fieldName(lab, field)}`;

  /* Undo, a whole column, a pulled muscle: what changed away from the hand is pointed at. */
  const settled = useRef(text);
  useLayoutEffect(() => {
    if (base !== null || settled.current === text) return;
    const was = settled.current;
    settled.current = text;
    if (was && document.activeElement !== button.current && typed === null)
      told(button.current);
  }, [text, base, typed]);

  useLayoutEffect(() => {
    if (typed === null || first.current) return;
    first.current = true;
    const node = input.current;
    node?.focus({ preventScroll: true });
    if (typed === text) node?.select();
    else node?.setSelectionRange(typed.length, typed.length);
  }, [typed, text]);

  const start = (value: string) => {
    first.current = false;
    setTyped(value);
    lab.set({ cursor: { itemId: item.id, field } });
  };
  const leave = (keep: boolean): boolean => {
    if (typed === null) return true;
    if (keep && typed !== text) {
      const read = readCell(field, typed, Boolean(item.seconds));
      if (!read) {
        nod(input.current);
        return false;
      }
      const ids = speaksFor(lab, item.id);
      lab.edit(
        (p) => {
          const next =
            field === 'reps'
              ? giveReps(p, ids, read.value as Range | null, read.unit)
              : setField(
                  p,
                  ids,
                  field,
                  field === 'sets' && read.value === null ? 0 : read.value,
                );
          return read.warm === undefined
            ? next
            : setField(next, ids, 'warm', read.warm);
        },
        { label: field },
      );
    }
    setTyped(null);
    return true;
  };
  const go = (dx: number, dy: number) => {
    const here = button.current ?? input.current;
    const next = here && walk(here, dx, dy);
    /* At once, not on the next frame: a quick hand has already typed the next number by then. */
    flushSync(() => undefined);
    (next?.isConnected ? next : cellNode(item.id, field))?.focus();
    return Boolean(next);
  };

  /* ---- pulling ---- */
  const down = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button || e.pointerType === 'touch') return;
    const part = (e.target as HTMLElement).closest<HTMLElement>('[data-part]')
      ?.dataset.part as Pull['part'] | undefined;
    pull.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      way: null,
      part: part ?? 'both',
      steps: 0,
      ids: speaksFor(lab, item.id),
      reach: [],
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const p = pull.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!p.way) {
      if (Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy)) p.way = 'side';
      else if (Math.abs(dy) > 9 && !compact) p.way = 'down';
      else return;
      p.moved = true;
      document.documentElement.dataset.ecPull = p.way;
    }
    if (p.way === 'side') {
      const steps = Math.round(
        (dx * (lab.get().locale === 'ar' ? -1 : 1)) / PACE[field],
      );
      if (steps === p.steps) return;
      p.steps = steps;
      const start = lab.get().program;
      if (field === 'reps' && p.part !== 'both') {
        const r =
          (item.seconds ?? item.reps) &&
          (lab.item(item.id)!.item.seconds ?? lab.item(item.id)!.item.reps);
        if (!r) return;
        const by = steps * (item.seconds ? 5 : 1);
        const next =
          p.part === 'min'
            ? { min: Math.min(r.max, Math.max(1, r.min + by)), max: r.max }
            : { min: r.min, max: Math.max(r.min, r.max + by) };
        return lab.preview(setField(start, p.ids, 'reps', next), 'pull');
      }
      return lab.preview(
        steps ? nudgeField(start, p.ids, field, steps) : start,
        'pull',
      );
    }
    /* Down or up: everything between here and the hand takes this number. */
    const sheet = e.currentTarget.closest('[data-sheet]');
    const column = [
      ...(sheet?.querySelectorAll<HTMLElement>(`[data-field="${field}"]`) ??
        []),
    ];
    const me = column.findIndex(
      (n) => n.dataset.cell === cellKey(item.id, field),
    );
    const reach = column
      .filter((n, i) => {
        const r = n.getBoundingClientRect();
        return (
          i !== me &&
          (i > me ? e.clientY > r.top : e.clientY < r.bottom) &&
          i > me === dy > 0
        );
      })
      .map((n) => n.dataset.cell!.split(':')[0]!);
    if (reach.join() === p.reach.join()) return;
    p.reach = reach;
    const mine = lab.item(item.id)?.item;
    if (mine)
      lab.preview(
        setField(
          lab.get().program,
          new Set(reach),
          field,
          readField(mine, field),
        ),
        'pull',
      );
  };
  const up = (e: React.PointerEvent<HTMLElement>) => {
    const p = pull.current;
    pull.current = null;
    delete document.documentElement.dataset.ecPull;
    if (!p) return;
    if (!p.moved) return;
    const shown = lab.get().preview;
    if (shown && shown.program !== lab.get().program) {
      const n = p.reach.length;
      lab.edit(() => shown.program, {
        label: p.way === 'down' ? 'share' : field,
        cursor: { itemId: item.id, field },
        ...(p.way === 'down' && n > 1
          ? {
              say: lab.t(
                `${text} لـ ${n} تمارين كمان`,
                `${text} given to ${n} more`,
              ),
            }
          : {}),
      });
    } else lab.preview(null);
    e.preventDefault();
    button.current?.focus({ preventScroll: true });
  };
  const cancel = () => {
    if (!pull.current) return;
    pull.current = null;
    delete document.documentElement.dataset.ecPull;
    lab.preview(null);
  };
  const swallow = useRef(false);

  const bad =
    typed !== null &&
    typed.trim() !== '' &&
    !readCell(field, typed, Boolean(item.seconds));
  if (typed !== null)
    return (
      <input
        ref={input}
        className="ec-num ec-num-in"
        data-cell={cellKey(item.id, field)}
        data-field={field}
        value={typed}
        dir="ltr"
        inputMode={field === 'reps' || field === 'rest' ? 'text' : 'numeric'}
        aria-label={name}
        autoComplete="off"
        spellCheck={false}
        data-bad={bad ? '' : undefined}
        aria-invalid={bad || undefined}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={() => {
          if (leave(true)) return;
          misread(lab, typed);
          setTyped(null);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          const enter = e.key === 'Enter',
            tab = e.key === 'Tab',
            vertical = e.key === 'ArrowDown' || e.key === 'ArrowUp';
          if (e.key === 'Escape') {
            e.preventDefault();
            setTyped(null);
            go(0, 0);
            return;
          }
          if (!enter && !tab && !vertical) return;
          if (!leave(true)) {
            e.preventDefault();
            return;
          }
          byKey();
          if (e.altKey && vertical) {
            e.preventDefault();
            stepRow(lab, speaksFor(lab, item.id), e.key === 'ArrowUp' ? -1 : 1);
            go(0, 0);
            return;
          }
          if (tab) {
            if (go(e.shiftKey ? -1 : 1, 0)) e.preventDefault();
            return;
          }
          e.preventDefault();
          go(0, e.key === 'ArrowUp' || (enter && e.shiftKey) ? -1 : 1);
        }}
      />
    );
  const range = field === 'reps' ? (item.seconds ?? item.reps) : null;
  return (
    <button
      ref={button}
      type="button"
      className="ec-num"
      data-cell={cellKey(item.id, field)}
      data-field={field}
      data-empty={text ? undefined : ''}
      data-fresh={changed ? '' : undefined}
      aria-label={`${name}: ${text || lab.t('فاضية', 'empty')}`}
      onPointerDown={(e) => {
        swallow.current = false;
        down(e);
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        swallow.current = Boolean(pull.current?.moved);
        up(e);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onFocus={() => {
        const c = lab.get().cursor;
        if (c?.itemId !== item.id || c.field !== field)
          lab.set({ cursor: { itemId: item.id, field } });
      }}
      onClick={(e) => {
        if (swallow.current) {
          swallow.current = false;
          return;
        }
        if (e.detail) start(text);
      }}
      onKeyDown={(e) => {
        if (pull.current && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancel();
          return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const rtl = lab.get().locale === 'ar' ? -1 : 1;
        const step =
          e.key === 'ArrowDown'
            ? [0, 1]
            : e.key === 'ArrowUp'
              ? [0, -1]
              : e.key === 'ArrowRight'
                ? [rtl, 0]
                : e.key === 'ArrowLeft'
                  ? [-rtl, 0]
                  : null;
        if (step && e.shiftKey && step[1]) {
          e.preventDefault();
          return void lab.edit(
            (p) => nudgeField(p, speaksFor(lab, item.id), field, -step[1]!),
            { label: field, key: `nudge:${item.id}:${field}` },
          );
        }
        if (step) {
          e.preventDefault();
          byKey();
          walk(e.currentTarget, step[0]!, step[1]!)?.focus();
          return;
        }
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault();
          return start(text);
        }
        if (e.key === '+' || e.key === '=' || e.key === '-') {
          e.preventDefault();
          return void lab.edit(
            (p) =>
              nudgeField(
                p,
                speaksFor(lab, item.id),
                field,
                e.key === '-' ? -1 : 1,
              ),
            { label: field, key: `nudge:${item.id}:${field}` },
          );
        }
        if (/^[0-9\u0660-\u0669]$/.test(e.key)) {
          e.preventDefault();
          return start(plain(e.key));
        }
      }}
    >
      {!text ? (
        <i aria-hidden>{'–'}</i>
      ) : range && range.min !== range.max ? (
        <span dir="ltr">
          <span data-part="min">{range.min}</span>
          <span data-part="both" className="ec-dash">
            –
          </span>
          <span data-part="max">{range.max}</span>
        </span>
      ) : (
        <span
          dir="ltr"
          title={field === 'rir' && text.length > 7 ? text : undefined}
        >
          {field === 'rir' ? cellText(item, field, true) : text}
        </span>
      )}
      {item.seconds && field === 'reps' && text && (
        <small>{lab.t('ث', 's')}</small>
      )}
    </button>
  );
});
