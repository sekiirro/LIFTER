'use client';

/* The sentence, and what was understood of it. Every condition can be changed or removed where it stands. */
import {
  ArrowUpDown,
  Ban,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Clock3,
  CornerDownLeft,
  Dumbbell,
  History,
  LayoutGrid,
  Minus,
  Plus,
  Quote,
  Search,
  SlidersHorizontal,
  Target,
  User,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Popover } from 'radix-ui';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { EXERCISE_BY_ID } from '../../workout-lab/data/library';
import { EQUIP } from '../../workout-lab/words';
import type { Locale } from './program';
import {
  keyOf,
  merge,
  read,
  unripe,
  type Cond,
  type Lexicon,
  type Order,
  type Span,
} from './conds';
import type { Fact, Split } from './facts';
import { keeps } from './rank';
import { SPLITS, condText, num, part, type Say } from './say';
import { examples, ideas, type Idea } from './suggest';

const ICON: Record<Cond['k'], LucideIcon> = {
  split: LayoutGrid,
  days: CalendarDays,
  time: Clock3,
  muscle: Target,
  total: ChartNoAxesColumnIncreasing,
  skip: Ban,
  exercise: Dumbbell,
  gear: Dumbbell,
  order: ArrowUpDown,
  text: Quote,
  by: User,
  unfinished: CalendarDays,
  saved: CalendarDays,
};
const SAVED = [7, 30, 90];
export const refuses = (c: Cond) =>
  c.k === 'skip' ||
  ((c.k === 'exercise' || c.k === 'text') && c.not) ||
  (c.k === 'gear' && c.how === 'not') ||
  (c.k === 'split' && Boolean(c.not));

export function Ask({
  l,
  t,
  text,
  setText,
  conds,
  live,
  unsaid,
  change,
  commit,
  all,
  lex,
  recents,
  forget,
  onPreview,
  onOpen,
  input,
  filter,
  setFilter,
  people,
  left,
}: {
  l: Locale;
  t: Say;
  text: string;
  setText: (s: string) => void;
  /** Settled. */ conds: readonly Cond[];
  /** Settled, and what is being written. */ live: readonly Cond[];
  unsaid: ReadonlySet<string>;
  change: (next: Cond[]) => void;
  commit: (text: string, more?: Cond[]) => void;
  all: readonly Fact[];
  lex: Lexicon;
  recents: readonly string[];
  forget: () => void;
  onPreview: (c: Cond | null) => void;
  onOpen: (id: string) => void;
  input: RefObject<HTMLInputElement | null>;
  filter: boolean;
  setFilter: (on: boolean) => void;
  people: readonly string[];
  left: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const typed = useMemo(() => {
    const half = unripe(text, lex);
    return read(half ? text.slice(0, -half.length) : text, lex);
  }, [text, lex]);
  const list = useMemo<Idea[]>(
    () =>
      !open
        ? []
        : text.trim()
          ? ideas(text, conds, all, lex, l)
          : [
              ...recents.slice(0, 3).map((s): Idea => ({
                k: 'said',
                key: `r.${s}`,
                text: s,
                count: 0,
                recent: true,
              })),
              ...examples(all, lex, l).filter((e) => !recents.includes(e.text)),
            ],
    [open, text, conds, all, lex, l, recents],
  );
  const ink = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState(list);
  if (last !== list) {
    setLast(list);
    if (at !== -1) setAt(-1);
  }
  const point = (n: number) => {
    setAt(n);
    const i = list[n];
    onPreview(i?.k === 'cond' ? i.cond : null);
  };
  const take = (i: Idea) => {
    onPreview(null);
    if (i.k === 'program') {
      setOpen(false);
      input.current?.blur();
      return onOpen(i.id);
    }
    if (i.k === 'said') {
      commit(i.text);
      return setOpen(false);
    }
    commit(text.slice(0, i.cut), [i.cond]);
    setOpen(false);
    input.current?.focus();
  };
  const groups = [
    ['said', list.filter((i) => i.k === 'said' && i.recent), t.recent],
    ['try', list.filter((i) => i.k === 'said' && !i.recent), t.try],
    ['cond', list.filter((i) => i.k === 'cond'), t.ideas],
    ['program', list.filter((i) => i.k === 'program'), t.programs],
  ] as const;
  const shown = open && list.length > 0;
  return (
    <div className="wd-ask" data-open={shown || undefined}>
      <div
        className="wd-line"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            e.preventDefault();
            input.current?.focus();
          }
        }}
      >
        <Search size={22} aria-hidden className="wd-glass" />
        <div className="wd-field">
          <div
            className="wd-ink"
            ref={ink}
            dir={text ? 'auto' : undefined}
            aria-hidden
          >
            <Ink text={text} marks={typed.marks} />
          </div>
          <input
            ref={input}
            value={text}
            dir={text ? 'auto' : undefined}
            placeholder={t.ask}
            aria-label={t.askLabel}
            role="combobox"
            aria-expanded={shown}
            aria-controls={`${id}-list`}
            aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
            aria-describedby={`${id}-said`}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={200}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              setOpen(false);
              onPreview(null);
            }}
            onScroll={(e) => {
              if (ink.current)
                ink.current.scrollLeft = e.currentTarget.scrollLeft;
            }}
            onChange={(e) => {
              setText(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown' && !open) {
                e.preventDefault();
                setOpen(true);
              } else if (
                (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
                shown
              ) {
                e.preventDefault();
                const by = e.key === 'ArrowDown' ? 1 : -1;
                const n = at + by;
                point(n >= list.length ? -1 : n < -1 ? list.length - 1 : n);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (at >= 0 && list[at]) take(list[at]);
                else if (text.trim()) {
                  commit(text);
                  setOpen(false);
                } else input.current?.blur();
              } else if (
                e.key === 'Tab' &&
                !e.shiftKey &&
                shown &&
                text.trim() &&
                list[0]?.k === 'cond' &&
                at < 0 &&
                /\S$/.test(text)
              ) {
                e.preventDefault();
                take(list[0]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (shown && at >= 0) point(-1);
                else if (text) setText('');
                else input.current?.blur();
              } else if (e.key === 'Backspace' && !text && conds.length) {
                e.preventDefault();
                change(conds.slice(0, -1));
              }
            }}
          />
        </div>
        {text.trim() ? (
          <button
            type="button"
            className="wd-keep"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => (commit(text), setOpen(false))}
          >
            <CornerDownLeft size={16} aria-hidden className="wd-flip" />
            {t.enter}
          </button>
        ) : (
          <kbd className="wd-kbd" aria-hidden>
            /
          </kbd>
        )}
        <Filter
          {...{
            l,
            t,
            conds,
            change,
            all,
            open: filter,
            setOpen: setFilter,
            people,
          }}
        />
      </div>

      <div className="wd-conds" role="group" aria-label={t.filter}>
        {live.length ? (
          <>
            <ul>
              {live.map((c) => (
                <li key={keyOf(c)}>
                  <Chip
                    c={c}
                    l={l}
                    t={t}
                    wet={!conds.some((x) => keyOf(x) === keyOf(c))}
                    unsaid={unsaid.has(keyOf(c))}
                    all={all}
                    others={live.filter((x) => x !== c)}
                    onChange={(next) => {
                      const now = merge(conds, typed.conds);
                      const i = now.findIndex((x) => keyOf(x) === keyOf(c));
                      const out = now.filter((_, j) => j !== i);
                      if (next) out.splice(i, 0, next);
                      setText('');
                      change(merge([], out));
                    }}
                  />
                </li>
              ))}
            </ul>
            {conds.length > 1 && (
              <button
                type="button"
                className="wd-clear"
                onClick={() => change([])}
              >
                {t.clear}
              </button>
            )}
          </>
        ) : (
          <Tries {...{ t, all, lex, l }} onTake={(s) => commit(s)} />
        )}
        {typed.corrected.length > 0 && (
          <span className="wd-fixed">
            {t.fixed(typed.corrected[0]!.was, typed.corrected[0]!.now)}
          </span>
        )}
        {!typed.corrected.length && typed.lost.length > 0 && (
          <span className="wd-fixed">{t.lost(typed.lost[0]!)}</span>
        )}
        <span id={`${id}-said`} className="sr-only" aria-live="polite">
          {live.map((c) => condText(c, l)).join(l === 'ar' ? '، ' : ', ')}
          {live.length ? `. ${t.found(left)}` : ''}
        </span>
      </div>

      {shown && (
        <div className="wd-ideas" tabIndex={-1}>
          <div id={`${id}-list`} role="listbox" aria-label={t.ideas}>
            {groups.map(([key, items, title]) =>
              items.length ? (
                <div key={key} role="group" aria-label={title} data-kind={key}>
                  <p>{title}</p>
                  {items.map((i) => {
                    const n = list.indexOf(i);
                    const Icon =
                      i.k === 'cond'
                        ? ICON[i.cond.k]
                        : i.k === 'program'
                          ? LayoutGrid
                          : i.recent
                            ? History
                            : Search;
                    return (
                      <div
                        key={i.key}
                        id={`${id}-${n}`}
                        role="option"
                        aria-selected={n === at}
                        onPointerMove={() => n !== at && point(n)}
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => take(i)}
                      >
                        <Icon size={17} aria-hidden />
                        <bdi>{i.text}</bdi>
                        <small>
                          {i.k === 'program'
                            ? condText(
                                { k: 'days', v: { min: i.days, max: i.days } },
                                l,
                              )
                            : i.count
                              ? t.found(i.count)
                              : ''}
                        </small>
                      </div>
                    );
                  })}
                </div>
              ) : null,
            )}
          </div>
          {!text.trim() && recents.length > 0 && (
            <button
              type="button"
              className="wd-link"
              tabIndex={-1}
              onPointerDown={(e) => e.preventDefault()}
              onClick={forget}
            >
              {t.forget}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Tries({
  t,
  all,
  lex,
  l,
  onTake,
}: {
  t: Say;
  all: readonly Fact[];
  lex: Lexicon;
  l: Locale;
  onTake: (s: string) => void;
}) {
  const list = useMemo(() => examples(all, lex, l), [all, lex, l]);
  return (
    <ul className="wd-tries">
      <li aria-hidden>{t.try}</li>
      {list.map((e) => (
        <li key={e.key}>
          <button type="button" onClick={() => onTake(e.text)}>
            {e.text}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The same words again, under the ones being written: what is understood has a tint behind it. */
function Ink({
  text,
  marks,
}: {
  text: string;
  marks: { from: number; to: number; key: string }[];
}) {
  const out: ReactNode[] = [];
  let at = 0;
  const done = new Set<number>();
  for (const m of [...marks].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (m.from < at || done.has(m.from)) continue;
    done.add(m.from);
    out.push(text.slice(at, m.from));
    out.push(
      <mark key={`${m.from}.${m.key}`} data-key={m.key}>
        {text.slice(m.from, m.to)}
      </mark>,
    );
    at = m.to;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

/* --------------------------------------------------------------- one chip */
function Chip({
  c,
  l,
  t,
  wet,
  unsaid,
  all,
  others,
  onChange,
}: {
  c: Cond;
  l: Locale;
  t: Say;
  wet: boolean;
  unsaid: boolean;
  all: readonly Fact[];
  others: readonly Cond[];
  onChange: (c: Cond | null) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const key = keyOf(c);
  /* It is lifted out of the sentence, from the words that said it. */
  useLayoutEffect(() => {
    const el = ref.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    /* Or out of the muscle that was pressed. */
    const from =
      document.querySelector<Element>(
        `.wd-ink mark[data-key="${CSS.escape(key)}"]`,
      ) ??
      (key.startsWith('m:')
        ? document.querySelector<Element>('.wd-touch path[data-point]')
        : null);
    const b = el.getBoundingClientRect();
    if (from) {
      const a = from.getBoundingClientRect();
      const x = a.left + a.width / 2 - (b.left + b.width / 2);
      el.animate(
        [
          {
            transform: `translate(${x}px, ${a.top - b.top}px) scale(0.92)`,
            opacity: 0,
          },
          { opacity: 1, offset: 0.35 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    } else
      el.animate(
        [
          { transform: 'scale(0.9)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it is born
  }, []);
  const Icon = ICON[c.k];
  const no = refuses(c);
  const text = condText(c, l);
  const plain =
    c.k === 'order' || c.k === 'unfinished' || c.k === 'by' || c.k === 'saved';
  const count = (x: Cond) =>
    all.reduce(
      (n, f) => n + Number(keeps(f, x) && others.every((o) => keeps(f, o))),
      0,
    );
  return (
    <span
      ref={ref}
      className="wd-chip"
      data-kind={c.k}
      data-wet={wet || undefined}
      data-no={no || undefined}
      data-soft={c.k === 'order' || undefined}
      data-unsaid={(unsaid && !no) || undefined}
      data-key={key}
    >
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="wd-chip-main"
            data-tip={
              unsaid
                ? no
                  ? t.unsaidNot
                  : t.unsaid(c.k === 'text' ? c.v : '')
                : undefined
            }
          >
            {no ? (
              <Ban size={15} aria-hidden />
            ) : (
              <Icon size={15} aria-hidden />
            )}
            <bdi>{text}</bdi>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="wd-pop"
            lang={l}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
            align="start"
            sideOffset={8}
            collisionPadding={12}
            aria-label={text}
          >
            <Editor
              {...{ c, l, t, unsaid, count }}
              onChange={(n) => (
                onChange(n),
                (n === null || plain) && setOpen(false)
              )}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button
        type="button"
        className="wd-chip-x"
        aria-label={`${t.remove}: ${text}`}
        onClick={() => onChange(null)}
      >
        <X size={14} aria-hidden />
      </button>
    </span>
  );
}

export function Pick<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V | null;
  options: readonly (readonly [V, string, number?])[];
  onChange: (v: V) => void;
}) {
  const name = useId();
  return (
    <fieldset className="wd-pick">
      <legend>{label}</legend>
      <div>
        {options.map(([v, text, n]) => (
          <label key={v} data-none={n === 0 || undefined}>
            <input
              type="radio"
              name={name}
              checked={value === v}
              onChange={() => onChange(v)}
              onClick={() => value === v && onChange(v)}
            />
            <span>
              <bdi>{text}</bdi>
              {n !== undefined && <small>{n}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Step({
  label,
  value,
  none,
  min,
  max,
  by = 1,
  start,
  unit,
  onChange,
}: {
  label: string;
  value: number | null;
  none: string;
  min: number;
  max: number;
  by?: number;
  start: number;
  unit?: string;
  onChange: (n: number | null) => void;
}) {
  const go = (d: number) =>
    onChange(
      value === null
        ? d > 0
          ? start
          : null
        : value + d < min
          ? null
          : Math.min(max, value + d),
    );
  return (
    <div className="wd-step" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        <button
          type="button"
          aria-label={`${label} −`}
          disabled={value === null}
          onClick={() => go(-by)}
        >
          <Minus size={15} aria-hidden />
        </button>
        <output aria-live="polite">
          {value === null ? none : `${num(value)}${unit ? ` ${unit}` : ''}`}
        </output>
        <button
          type="button"
          aria-label={`${label} +`}
          disabled={value !== null && value >= max}
          onClick={() => go(by)}
        >
          <Plus size={15} aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** From, to, or both. The two never pass each other. */
function Sets({
  v,
  t,
  max,
  by,
  start,
  onChange,
}: {
  v: Span | null;
  t: Say;
  max: number;
  by: number;
  start: number;
  onChange: (v: Span | null) => void;
}) {
  const from = v?.min ?? null,
    to = v?.max ?? null;
  const put = (min: number | null, most: number | null) =>
    onChange(min === null && most === null ? null : { min, max: most });
  return (
    <>
      <Step
        label={t.least}
        value={from}
        none={t.any}
        min={by}
        max={max}
        by={by}
        start={to === null ? start : Math.min(start, to)}
        onChange={(n) => put(n, n !== null && to !== null && to < n ? n : to)}
      />
      <Step
        label={t.most}
        value={to}
        none={t.any}
        min={by}
        max={max}
        by={by}
        start={Math.max(start * 2, from ?? 0)}
        onChange={(n) =>
          put(n !== null && from !== null && from > n ? n : from, n)
        }
      />
    </>
  );
}

function Editor({
  c,
  l,
  t,
  unsaid,
  count,
  onChange,
}: {
  c: Cond;
  l: Locale;
  t: Say;
  unsaid: boolean;
  count: (c: Cond) => number;
  onChange: (c: Cond | null) => void;
}) {
  const foot = (
    <div className="wd-pop-foot">
      <span>{t.found(count(c))}</span>
      <button type="button" onClick={() => onChange(null)}>
        {t.remove}
      </button>
    </div>
  );
  switch (c.k) {
    case 'muscle':
    case 'skip': {
      const now =
        c.k === 'muscle'
          ? c
          : {
              k: 'muscle' as const,
              m: c.m,
              level: 'focus' as const,
              sets: null,
              times: null,
            };
      return (
        <>
          <h3>{part(c.m, l)}</h3>
          <Pick
            label={t.hard}
            value={
              c.k === 'skip' ? 'out' : now.level === 'high' ? 'high' : 'focus'
            }
            options={[
              ['focus', t.levels.focus],
              ['high', t.levels.high],
              ['out', t.out],
            ]}
            onChange={(v) =>
              onChange(
                v === 'out' ? { k: 'skip', m: c.m } : { ...now, level: v },
              )
            }
          />
          {c.k === 'muscle' && (
            <>
              <p>{t.levelSay}</p>
              <Sets
                v={now.sets}
                t={t}
                max={40}
                by={2}
                start={8}
                onChange={(sets) => onChange({ ...now, sets })}
              />
              <Step
                label={t.often}
                value={now.times ? (now.times.min ?? now.times.max) : null}
                none={t.any}
                min={1}
                max={6}
                start={2}
                unit="×"
                onChange={(n) =>
                  onChange({
                    ...now,
                    times:
                      n === null
                        ? null
                        : {
                            min: n,
                            max: now.times && now.times.max !== null ? n : null,
                          },
                  })
                }
              />
              {now.times && (
                <Pick
                  label={t.often}
                  value={now.times.max === null ? 'more' : 'is'}
                  options={[
                    ['is', t.exactly],
                    ['more', t.orMore],
                  ]}
                  onChange={(v) => {
                    const n = now.times!.min ?? now.times!.max!;
                    onChange({
                      ...now,
                      times: { min: n, max: v === 'is' ? n : null },
                    });
                  }}
                />
              )}
            </>
          )}
          {foot}
        </>
      );
    }
    case 'days':
      return (
        <>
          <Days
            v={c.v}
            t={t}
            count={(v) => count({ k: 'days', v })}
            onChange={(v) => onChange(v ? { k: 'days', v } : null)}
          />
          {foot}
        </>
      );
    case 'total':
      return (
        <>
          <Sets
            v={c.v}
            t={t}
            max={200}
            by={5}
            start={40}
            onChange={(v) => onChange(v && { k: 'total', v })}
          />
          {foot}
        </>
      );
    case 'time':
      return (
        <>
          <Time c={c} t={t} onChange={onChange} />
          {foot}
        </>
      );
    case 'split':
      return (
        <>
          <Pick
            label={t.split}
            value={c.not ? null : c.v.length === 1 ? c.v[0]! : null}
            options={(Object.keys(SPLITS) as Split[]).map(
              (s) => [s, SPLITS[s][l], count({ k: 'split', v: [s] })] as const,
            )}
            onChange={(v) => onChange({ k: 'split', v: [v] })}
          />
          <p>{t.splitSay}</p>
          {foot}
        </>
      );
    case 'exercise':
      return (
        <>
          <Pick
            label={t.hard}
            value={c.not ? 'not' : 'with'}
            options={[
              ['with', t.with],
              ['not', t.withoutIt],
            ]}
            onChange={(v) => onChange({ ...c, not: v === 'not' })}
          />
          <p>{t.matched(c.ids.length)}</p>
          <ul className="wd-names">
            {c.ids.slice(0, 12).map((x) => (
              <li key={x}>{EXERCISE_BY_ID.get(x)?.[l]}</li>
            ))}
          </ul>
          {foot}
        </>
      );
    case 'gear':
      return (
        <>
          <Pick
            label={t.gear}
            value={c.how}
            options={[
              ['only', t.only],
              ['with', t.with],
              ['not', t.withoutIt],
            ]}
            onChange={(v) => onChange({ ...c, how: v })}
          />
          <Gear
            v={c.v}
            l={l}
            onChange={(v) => onChange(v.length ? { ...c, v } : null)}
          />
          {c.how === 'only' && <p>{t.onlySay}</p>}
          {foot}
        </>
      );
    case 'text':
      return (
        <>
          <h3>{unsaid ? t.unsaid(c.v) : condText(c, l)}</h3>
          <p>{t.unsaidSay}</p>
          {foot}
        </>
      );
    case 'order':
      return (
        <Pick
          label={t.orderBy}
          value={c.v}
          options={(
            ['short', 'long', 'high', 'low', 'new', 'name'] as Order[]
          ).map((o) => [o, t.order[o]] as const)}
          onChange={(v) => onChange({ k: 'order', v })}
        />
      );
    case 'saved':
      return (
        <Pick
          label={t.savedIn}
          value={String(c.v)}
          options={SAVED.map(
            (d) =>
              [
                String(d),
                condText({ k: 'saved', v: d }, l),
                count({ k: 'saved', v: d }),
              ] as const,
          )}
          onChange={(v) => onChange({ k: 'saved', v: Number(v) })}
        />
      );
    default:
      return foot;
  }
}

function Days({
  v,
  t,
  count,
  onChange,
}: {
  v: Span | null;
  t: Say;
  count: (v: Span) => number;
  onChange: (v: Span | null) => void;
}) {
  const on = (n: number) =>
    !!v && (v.min === null || n >= v.min) && (v.max === null || n <= v.max);
  return (
    <fieldset className="wd-pick wd-days">
      <legend>{t.dayCount}</legend>
      <div>
        {[1, 2, 3, 4, 5, 6, 7].map((n) => {
          const c = count({ min: n, max: n });
          return (
            <button
              key={n}
              type="button"
              aria-pressed={on(n)}
              data-none={!c || undefined}
              onClick={(e) => {
                if (v && v.min === n && v.max === n) return onChange(null);
                /* With Shift, or beside the chosen ones: a range. */
                if (
                  v &&
                  (e.shiftKey ||
                    n === (v.max ?? 7) + 1 ||
                    n === (v.min ?? 1) - 1)
                )
                  return onChange({
                    min: Math.min(v.min ?? n, n),
                    max: Math.max(v.max ?? n, n),
                  });
                onChange({ min: n, max: n });
              }}
            >
              {n}
              <small>{c || ''}</small>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
function Time({
  c,
  t,
  onChange,
}: {
  c: Extract<Cond, { k: 'time' }> | null;
  t: Say;
  onChange: (c: Cond | null) => void;
}) {
  const max = c?.v.max ?? null,
    n = max ?? c?.v.min ?? 120;
  const per = c?.per ?? 'each';
  return (
    <div className="wd-time">
      <label>
        <span>{t.time}</span>
        <output>
          {c ? condText(c, t.enter === 'Keep' ? 'en' : 'ar') : t.any}
        </output>
        <input
          type="range"
          min={20}
          max={120}
          step={5}
          value={Math.min(120, n)}
          style={
            { '--v': (Math.min(120, n) - 20) / 100 } as React.CSSProperties
          }
          onChange={(e) => {
            const v = Number(e.target.value);
            onChange(
              v >= 120 ? null : { k: 'time', v: { min: null, max: v }, per },
            );
          }}
        />
      </label>
      {c && (
        <>
          <Pick
            label={t.time}
            value={per}
            options={[
              ['each', t.each],
              ['average', t.average],
            ]}
            onChange={(v) => onChange({ ...c, per: v })}
          />
          <p>{t.timeSay[per]}</p>
        </>
      )}
    </div>
  );
}
function Gear({
  v,
  l,
  onChange,
}: {
  v: readonly string[];
  l: Locale;
  onChange: (v: string[]) => void;
}) {
  return (
    <div className="wd-gear">
      {[
        'dumbbell',
        'barbell',
        'cable',
        'machine',
        'smith_machine',
        'bodyweight',
      ].map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={v.includes(g)}
          onClick={() =>
            onChange(v.includes(g) ? v.filter((x) => x !== g) : [...v, g])
          }
        >
          {EQUIP[g]?.[l]}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- everything */
function Filter({
  l,
  t,
  conds,
  change,
  all,
  open,
  setOpen,
  people,
}: {
  l: Locale;
  t: Say;
  conds: readonly Cond[];
  change: (next: Cond[]) => void;
  all: readonly Fact[];
  open: boolean;
  setOpen: (on: boolean) => void;
  people: readonly string[];
}) {
  const get = <K extends Cond['k']>(k: K) =>
    conds.find((c): c is Extract<Cond, { k: K }> => c.k === k);
  const put = (key: string, c: Cond | null) => {
    const i = conds.findIndex((x) => keyOf(x) === key);
    const out = [...conds];
    if (i < 0) {
      if (c) out.push(c);
    } else if (c) out[i] = c;
    else out.splice(i, 1);
    change(out);
  };
  const count = (key: string, c: Cond) => {
    const rest = conds.filter((x) => keyOf(x) !== key);
    return all.reduce(
      (n, f) => n + Number(keeps(f, c) && rest.every((x) => keeps(f, x))),
      0,
    );
  };
  const split = get('split'),
    gear = conds.find(
      (c): c is Extract<Cond, { k: 'gear' }> =>
        c.k === 'gear' && c.how === 'only',
    ),
    time = get('time') ?? null;
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open)
      requestAnimationFrame(() =>
        first.current
          ?.querySelector<HTMLElement>('input, button')
          ?.focus({ preventScroll: true }),
      );
  }, [open]);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="wd-filter"
          aria-label={t.filter}
          data-tip={t.filter}
          data-tip-key="F"
        >
          <SlidersHorizontal size={18} aria-hidden />
          <span>{t.filter}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="wd-pop wd-panel"
          lang={l}
          dir={l === 'ar' ? 'rtl' : 'ltr'}
          align="end"
          sideOffset={10}
          collisionPadding={{ top: 12, right: 12, left: 12, bottom: 88 }}
          aria-label={t.filter}
        >
          <div ref={first}>
            <Pick
              label={t.split}
              value={
                split && !split.not && split.v.length === 1 ? split.v[0]! : null
              }
              options={(Object.keys(SPLITS) as Split[]).map(
                (s) =>
                  [
                    s,
                    SPLITS[s][l],
                    count('split', { k: 'split', v: [s] }),
                  ] as const,
              )}
              onChange={(v) =>
                put('split', split?.v[0] === v ? null : { k: 'split', v: [v] })
              }
            />
          </div>
          <Days
            v={get('days')?.v ?? null}
            t={t}
            count={(v) => count('days', { k: 'days', v })}
            onChange={(v) => put('days', v && { k: 'days', v })}
          />
          <Time c={time} t={t} onChange={(c) => put('time', c)} />
          <Sets
            v={get('total')?.v ?? null}
            t={t}
            max={200}
            by={5}
            start={40}
            onChange={(v) => put('total', v && { k: 'total', v })}
          />
          <fieldset className="wd-pick">
            <legend>{t.muscles}</legend>
            <div className="wd-gear">
              {[
                'chest',
                'back',
                'shoulders',
                'arms',
                'legs',
                'glutes',
                'abs',
              ].map((m) => {
                const now = conds.find((c) => keyOf(c) === `m:${m}`);
                return (
                  <button
                    key={m}
                    type="button"
                    data-part=""
                    aria-pressed={now?.k === 'muscle'}
                    onClick={() =>
                      put(
                        `m:${m}`,
                        now?.k === 'muscle'
                          ? null
                          : {
                              k: 'muscle',
                              m,
                              level: 'focus',
                              sets: null,
                              times: null,
                            },
                      )
                    }
                  >
                    {part(m, l)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="wd-pick">
            <legend>{t.gearSay}</legend>
            <Gear
              v={gear?.v ?? []}
              l={l}
              onChange={(v) =>
                put('g:only', v.length ? { k: 'gear', v, how: 'only' } : null)
              }
            />
          </fieldset>
          <Pick
            label={t.orderBy}
            value={get('order')?.v ?? null}
            options={(
              ['short', 'long', 'high', 'low', 'new', 'name'] as Order[]
            ).map((o) => [o, t.order[o]] as const)}
            onChange={(v) =>
              put('order', get('order')?.v === v ? null : { k: 'order', v })
            }
          />
          {people.length > 1 && (
            <Pick
              label={t.savedBy}
              value={get('by')?.v ?? null}
              options={people.map(
                (p) => [p, p, count('by', { k: 'by', v: p })] as const,
              )}
              onChange={(v) =>
                put('by', get('by')?.v === v ? null : { k: 'by', v })
              }
            />
          )}
          <Pick
            label={t.savedIn}
            value={get('saved') ? String(get('saved')!.v) : null}
            options={SAVED.map(
              (d) =>
                [
                  String(d),
                  condText({ k: 'saved', v: d }, l),
                  count('saved', { k: 'saved', v: d }),
                ] as const,
            )}
            onChange={(v) =>
              put(
                'saved',
                String(get('saved')?.v) === v
                  ? null
                  : { k: 'saved', v: Number(v) },
              )
            }
          />
          <label className="wd-check">
            <input
              type="checkbox"
              checked={!!get('unfinished')}
              onChange={(e) =>
                put('unfinished', e.target.checked ? { k: 'unfinished' } : null)
              }
            />
            {t.unfinished}
            <small>{count('unfinished', { k: 'unfinished' })}</small>
          </label>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
