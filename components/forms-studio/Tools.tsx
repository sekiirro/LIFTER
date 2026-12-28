'use client';

/**
 * Shaping an answer by handling it. Every kind has the tool its answer suggests: a rating is a run of numbers whose
 * end can be pulled, options are written where they will be read, a duration is the client's own time ruler. A follow-up starts
 * from the answer that causes it.
 */
import { CornerDownLeft, Plus, X } from 'lucide-react';
import { motion } from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { nextUniqueChoiceValue } from '../../lib/forms/builder-model';
import { kindOf, SCALE_ENDS, type KindId } from '../../lib/forms/engine/kinds';
import { range, type Trigger } from '../../lib/forms/engine/tree';
import type { StaffFormQuestion } from '../../lib/forms/staff-contracts';
import type { FormAnswer, FormAnswerSet } from '../../lib/forms/types';
import type { Lang } from '../../lib/forms-studio/dates';
import { duration } from '../../lib/forms-studio/review';
import { RealControl } from './shared/RealControl';
import { useWords } from './shared/studio';
import { FAMILY, Glyph } from './glyphs';
import { settle, travel } from './move';
import { whenLine } from './saying';
import { wordsOf } from './Strand';

export type Edit = (next: StaffFormQuestion, merge?: string) => void;
export type Child = { q: StaffFormQuestion; trigger: Trigger | null };
type ToolProps = {
  q: StaffFormQuestion;
  lang: Lang;
  onChange: Edit;
  kids: readonly Child[];
  onAsk: (t: Trigger) => void;
  onOpen: (id: string) => void;
};
const other = (l: Lang): Lang => (l === 'ar' ? 'en' : 'ar');
const digits = (t: string) =>
  t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
const has = (t: Trigger | null, v: string | number | boolean) =>
  t?.type === 'values' && t.values.some((x) => String(x) === String(v));

/** Which kinds have something to shape. The rest stay a line and a phone. */
export const shapes = (k: KindId) =>
  [
    'scale',
    'yesNo',
    'one',
    'many',
    'weight',
    'measure',
    'number',
    'days',
    'duration',
    'tags',
  ].includes(k);

export function Tool(p: ToolProps & { onKind: (k: KindId) => void }) {
  const kind = kindOf(p.q).id;
  switch (kind) {
    case 'scale':
      return <Scale {...p} />;
    case 'yesNo':
      return <YesNo {...p} />;
    case 'one':
    case 'many':
      return <Options {...p} />;
    case 'days':
      return <Count {...p} />;
    case 'duration':
      return <Stretch {...p} />;
    case 'weight':
    case 'measure':
    case 'number':
      return <Ruler {...p} />;
    case 'tags':
      return <Source {...p} />;
    default:
      return null;
  }
}

/** The questions an answer leads to, and the place to write another. */
/** The words are on the rows right below, so here a follow-up is only its drawing. */
function Next({
  list = [],
  onAsk,
  onOpen,
  label,
  when,
  hot,
  onLook,
}: {
  list?: readonly Child[];
  onAsk?: () => void;
  onOpen: (id: string) => void;
  label?: string;
  when?: (c: Child) => string | null;
  hot?: boolean;
  onLook?: (c: Child | null) => void;
}) {
  const { lang } = useWords();
  return (
    <>
      {list.map((c) => {
        const said = when?.(c);
        return (
          <button
            key={c.q.id}
            type="button"
            className="fr-nx"
            data-has
            title={wordsOf(c.q, lang)}
            aria-label={wordsOf(c.q, lang)}
            data-f={FAMILY[kindOf(c.q).id]}
            onPointerEnter={() => onLook?.(c)}
            onPointerLeave={() => onLook?.(null)}
            onClick={() => onOpen(c.q.id)}
          >
            {said ? <em>{said}</em> : null}
            <Glyph kind={kindOf(c.q).id} size={22} />
          </button>
        );
      })}
      {onAsk ? (
        <button
          type="button"
          className="fr-nx"
          data-hot={hot || undefined}
          onClick={onAsk}
        >
          <CornerDownLeft size={15} className="fr-flip" aria-hidden />
          <span>{label}</span>
        </button>
      ) : null}
    </>
  );
}

function YesNo({ kids, onAsk, onOpen }: ToolProps) {
  const { ar } = useWords();
  return (
    <div className="fr-tl-yn">
      {([true, false] as const).map((v) => (
        <div key={String(v)}>
          <span className="fr-tl-yn-face">
            {v ? (ar ? 'نعم' : 'Yes') : ar ? 'لأ' : 'No'}
          </span>
          <span className="fr-tl-yn-next">
            <Next
              list={kids.filter((c) => has(c.trigger, v))}
              onOpen={onOpen}
              onAsk={() => onAsk({ type: 'values', values: [v] })}
              label={
                v
                  ? ar
                    ? 'لو نعم، اسأل…'
                    : 'If yes, ask…'
                  : ar
                    ? 'لو لأ، اسأل…'
                    : 'If no, ask…'
              }
            />
          </span>
        </div>
      ))}
    </div>
  );
}

/** A rating: pull the last number to make it shorter or longer, sweep across numbers to ask more about them. */
function Scale({ q, lang, onChange, kids, onAsk, onOpen }: ToolProps) {
  const { ar } = useWords();
  const min = q.validation?.min ?? 0,
    max = q.validation?.max ?? 10;
  const row = useRef<HTMLDivElement>(null);
  const [sweep, setSweep] = useState<[number, number] | null>(null);
  const [held, setHeld] = useState(false);
  const ends = q.labels ?? SCALE_ENDS;
  const text = (l: typeof ends.minimum, g: Lang) =>
    typeof l === 'string' ? l : l[g];
  const setEnd = (key: 'minimum' | 'maximum', g: Lang, t: string) => {
    const now = ends[key];
    const base = typeof now === 'string' ? { en: now, ar: now } : now;
    onChange(
      { ...q, labels: { ...ends, [key]: { ...base, [g]: t } } },
      `end-${q.id}-${key}-${g}`,
    );
  };
  // A pull outlives the render it started in, so it compares with what is set now, not then.
  const live = useRef({ q, min, max });
  useEffect(() => {
    live.current = { q, min, max };
  });
  const set = (a: number, b: number) => {
    if (a === live.current.min && b === live.current.max) return;
    live.current = { ...live.current, min: a, max: b };
    onChange(
      {
        ...live.current.q,
        validation: { min: a, max: b, step: 1 },
        feedbackBands: [{ min: a, max: b, text: '\u00a0' }],
      },
      `rng-${q.id}`,
    );
  };
  const at = (x: number) => {
    const r = row.current!.getBoundingClientRect();
    return Math.max(0, Math.min(10, Math.floor(((x - r.left) / r.width) * 11)));
  };
  const drag = (e: PointerEvent, on: (v: number) => void, end: () => void) => {
    e.preventDefault();
    e.stopPropagation();
    const move = (ev: globalThis.PointerEvent) => on(at(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      end();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const [seen, setSeen] = useState<Child | null>(null);
  return (
    <div className="fr-tl-scale" data-held={held || undefined}>
      <div
        className="fr-tl-scale-run"
        dir="ltr"
        ref={row}
        style={{ '--from': min, '--to': max } as React.CSSProperties}
        onPointerDown={(e) => {
          const v = at(e.clientX);
          if (v < min || v > max) {
            set(v < min ? v : min, v > max ? v : max);
            return;
          }
          let now: [number, number] = [v, v];
          setSweep(now);
          drag(
            e,
            (x) => {
              const c = Math.max(min, Math.min(max, x));
              now = [Math.min(v, c), Math.max(v, c)];
              setSweep(now);
            },
            () => {},
          );
        }}
      >
        <i className="fr-tl-scale-fill" aria-hidden />
        {range(0, 10).map((v) => (
          <span
            key={v}
            data-out={v < min || v > max || undefined}
            data-sweep={
              (sweep
                ? v >= sweep[0] && v <= sweep[1]
                : seen
                  ? has(seen.trigger, v)
                  : false) || undefined
            }
          >
            {v}
          </span>
        ))}
        <b
          className="fr-tl-scale-end"
          role="slider"
          tabIndex={0}
          aria-label={ar ? 'آخر رقم في التقييم' : 'Last number of the rating'}
          aria-valuemin={min + 2}
          aria-valuemax={10}
          aria-valuenow={max}
          onKeyDown={(e) => {
            const d = {
              ArrowRight: 1,
              ArrowUp: 1,
              ArrowLeft: -1,
              ArrowDown: -1,
            }[e.key];
            if (d) {
              e.preventDefault();
              e.stopPropagation();
              set(min, Math.max(min + 2, Math.min(10, max + d)));
            }
          }}
          onPointerDown={(e) => {
            setHeld(true);
            setSweep(null);
            drag(
              e,
              (v) => set(min, Math.max(min + 2, v)),
              () => setHeld(false),
            );
          }}
        />
      </div>
      <div className="fr-tl-ends">
        {(['minimum', 'maximum'] as const).map((key) => (
          <span key={key} data-end={key}>
            <label>
              <em dir="ltr">{key === 'minimum' ? min : max}</em>
              <input
                dir="auto"
                value={text(ends[key], lang)}
                onChange={(e) => setEnd(key, lang, e.target.value)}
                aria-label={
                  ar
                    ? `معنى ${key === 'minimum' ? min : max}`
                    : `What ${key === 'minimum' ? min : max} means`
                }
              />
            </label>
          </span>
        ))}
        <button
          type="button"
          className="fr-tl-zero"
          aria-pressed={min === 0}
          onClick={() => set(min === 0 ? 1 : 0, max)}
        >
          {ar ? 'يبدأ من صفر' : 'Starts at zero'}
        </button>
      </div>
      <div className="fr-tl-asks">
        <Next
          list={kids}
          onOpen={onOpen}
          onLook={setSeen}
          when={(c) => (c.trigger ? whenLine(q, c.trigger, lang) : null)}
        />
        {sweep ? (
          <motion.span
            key="ask"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={settle}
          >
            <Next
              hot
              onOpen={onOpen}
              onAsk={() => {
                onAsk({ type: 'values', values: range(sweep[0], sweep[1]) });
                setSweep(null);
              }}
              label={
                sweep[0] === sweep[1]
                  ? ar
                    ? `لو ${sweep[0]}، اسأل…`
                    : `If ${sweep[0]}, ask…`
                  : ar
                    ? `لو من ${sweep[0]} لـ ${sweep[1]}، اسأل…`
                    : `If ${sweep[0]} to ${sweep[1]}, ask…`
              }
            />
          </motion.span>
        ) : (
          <p className="fr-tl-hint">
            {ar
              ? kids.length
                ? 'أو اسحب على أرقام تانية'
                : 'اسحب على الأرقام اللي تحب تسأل عنها أكتر'
              : kids.length
                ? 'Or sweep across other numbers'
                : 'Sweep across the numbers you want to ask more about'}
          </p>
        )}
      </div>
    </div>
  );
}

/** Options written where they will be read. Enter adds, Backspace on an empty one removes, a pasted list becomes options. */
function Options({ q, lang, onChange, kids, onAsk, onOpen }: ToolProps) {
  const { ar } = useWords();
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const want = useRef<number | null>(null);
  const choices = (q.choices ?? []) as string[];
  const labels = choices.map(
    (_, i) => q.optionLabels?.[i] ?? { en: '', ar: '' },
  );
  const many = kindOf(q).id === 'many';
  useEffect(() => {
    if (want.current !== null) {
      refs.current[want.current]?.focus();
      want.current = null;
    }
  });
  const put = (
    c: string[],
    l: { en: string; ar: string }[],
    merge?: string,
  ) => {
    const { optionDescriptions, ...rest } = q;
    onChange(
      {
        ...rest,
        choices: c,
        optionLabels: l,
        ...(optionDescriptions && c.length === choices.length
          ? { optionDescriptions }
          : {}),
      },
      merge,
    );
  };
  const mine = (t: string) =>
    lang === 'ar' ? { ar: t, en: '' } : { en: t, ar: '' };
  const add = (at: number, texts: string[] = ['']) => {
    const c = [...choices],
      l = [...labels];
    texts.forEach((t, i) => {
      c.splice(at + i, 0, nextUniqueChoiceValue(c));
      l.splice(at + i, 0, mine(t));
    });
    want.current = at + texts.length - 1;
    put(c, l);
  };
  const drop = (i: number) => {
    if (choices.length <= 1) return;
    want.current = Math.max(0, i - 1);
    put(
      choices.filter((_, x) => x !== i),
      labels.filter((_, x) => x !== i),
    );
  };
  const shift = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= choices.length) return;
    const c = [...choices],
      l = [...labels];
    [c[i], c[j]] = [c[j]!, c[i]!];
    [l[i], l[j]] = [l[j]!, l[i]!];
    want.current = j;
    put(c, l);
  };
  const key = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (labels[i]![lang].trim()) add(i + 1);
    } else if (
      e.key === 'Backspace' &&
      !labels[i]![lang] &&
      choices.length > 2
    ) {
      e.preventDefault();
      drop(i);
    } else if (e.altKey && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      shift(i, e.key === 'ArrowUp' ? -1 : 1);
    } else if (e.key === 'ArrowDown' && refs.current[i + 1]) {
      e.preventDefault();
      e.stopPropagation();
      refs.current[i + 1]!.focus();
    } else if (e.key === 'ArrowUp' && i > 0) {
      e.preventDefault();
      e.stopPropagation();
      refs.current[i - 1]!.focus();
    }
  };
  return (
    <ul className="fr-tl-opts" data-many={many || undefined}>
      {labels.map((l, i) => {
        const mineKids = kids.filter((c) => has(c.trigger, choices[i]!));
        const n = ar ? `اختيار ${i + 1}` : `Option ${i + 1}`;
        return (
          <motion.li
            key={choices[i]}
            layout="position"
            transition={travel}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <i className="fr-tl-mark" aria-hidden />
            <span className="fr-tl-opt-in">
              <input
                ref={(el) => {
                  refs.current[i] = el;
                }}
                value={l[lang]}
                placeholder={n}
                aria-label={n}
                dir={l[lang] ? 'auto' : undefined}
                onKeyDown={key(i)}
                onChange={(e) =>
                  put(
                    choices,
                    labels.map((x, k) =>
                      k === i ? { ...x, [lang]: e.target.value } : x,
                    ),
                    `opt-${q.id}-${i}`,
                  )
                }
                onPaste={(e) => {
                  const lines = e.clipboardData
                    .getData('text')
                    .split(/\r?\n/)
                    .map((s) => s.replace(/^[-•*\d.)\s]+/, '').trim())
                    .filter(Boolean);
                  if (lines.length < 2) return;
                  e.preventDefault();
                  const c = [...choices];
                  const x = labels.map((v, k) =>
                    k === i ? { ...v, [lang]: v[lang] || lines[0]! } : v,
                  );
                  lines.slice(1).forEach((t, k) => {
                    c.splice(i + 1 + k, 0, nextUniqueChoiceValue(c));
                    x.splice(i + 1 + k, 0, mine(t));
                  });
                  put(c, x);
                }}
              />
            </span>
            <span
              className="fr-tl-opt-end"
              data-has={mineKids.length ? '' : undefined}
            >
              <Next
                list={mineKids}
                onOpen={onOpen}
                onAsk={
                  mineKids.length
                    ? undefined
                    : () => onAsk({ type: 'values', values: [choices[i]!] })
                }
                label={ar ? 'اسأل بعدها…' : 'Then ask…'}
              />
              {choices.length > 2 ? (
                <button
                  type="button"
                  className="fr-tl-x"
                  aria-label={ar ? `امسح ${n}` : `Remove ${n}`}
                  onClick={() => drop(i)}
                >
                  <X size={14} />
                </button>
              ) : null}
            </span>
          </motion.li>
        );
      })}
      <li className="fr-tl-add">
        <button type="button" onClick={() => add(choices.length)}>
          <Plus size={16} />
          {ar ? 'اختيار كمان' : 'Another option'}
        </button>
      </li>
    </ul>
  );
}

/** A small count: press or pull to the highest number that makes sense. */
function Count({ q, lang, onChange, kids, onAsk, onOpen }: ToolProps) {
  const { ar } = useWords();
  const max = Number(q.choices?.at(-1) ?? 7),
    min = Number(q.choices?.[0] ?? 1);
  const set = (a: number, b: number) => {
    if (a === min && b === max) return;
    const list = range(a, b).map(String);
    onChange(
      {
        ...q,
        choices: list,
        optionLabels: list.map((n) => ({ en: n, ar: n })),
      },
      `cnt-${q.id}`,
    );
  };
  const down = useRef(false);
  return (
    <div className="fr-tl-count">
      <div
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label={ar ? 'أكبر رقم' : 'Highest number'}
        aria-valuemin={min + 1}
        aria-valuemax={12}
        aria-valuenow={max}
        onKeyDown={(e) => {
          const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[
            e.key
          ];
          if (d) {
            e.preventDefault();
            e.stopPropagation();
            set(min, Math.max(min + 1, Math.min(12, max + d)));
          }
        }}
        onPointerLeave={() => {
          down.current = false;
        }}
        onPointerUp={() => {
          down.current = false;
        }}
      >
        {range(0, 12).map((n) => (
          <button
            key={n}
            type="button"
            tabIndex={-1}
            data-on={(n >= min && n <= max) || undefined}
            style={{ '--i': n } as React.CSSProperties}
            onPointerDown={(e) => {
              (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
              down.current = n > 0;
              if (n === 0) set(min === 0 ? 1 : 0, max);
              else set(min, Math.max(min + 1, n));
            }}
            onPointerEnter={() => {
              if (down.current && n > min) set(min, n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="fr-tl-asks">
        <Next
          list={kids}
          onOpen={onOpen}
          when={(c) => (c.trigger ? whenLine(q, c.trigger, lang) : null)}
          onAsk={() => onAsk({ type: 'values', values: [String(min)] })}
          label={ar ? `لو ${min}، اسأل…` : `If ${min}, ask…`}
        />
      </div>
    </div>
  );
}

const STRETCH: {
  id: string;
  v: { min: number; max: number; step: number };
  presets: number[];
  ar: string;
  en: string;
}[] = [
  {
    id: 'short',
    v: { min: 15, max: 180, step: 5 },
    presets: [45, 60, 90, 120],
    ar: 'تمرينة أو مشوار',
    en: 'A session or a walk',
  },
  {
    id: 'long',
    v: { min: 0, max: 720, step: 15 },
    presets: [360, 420, 480, 540],
    ar: 'نوم أو يوم شغل',
    en: 'Sleep or a work day',
  },
];
/** The answers being tried on this page. The live phone and a tool that shows the client's own control hold the same ones. */
export const Hand = createContext<{
  answers: FormAnswerSet;
  put: (id: string, v: FormAnswer | undefined) => void;
} | null>(null);
/** Two stretches of time: a session, or a night. Below them is the client's own time ruler, not a drawing of it. */
function Stretch({ q, lang, onChange }: ToolProps) {
  const { ar } = useWords();
  const hand = useContext(Hand);
  const now = (q.validation?.max ?? 180) > 240 ? 'long' : 'short';
  const v = hand?.answers[q.id];
  const pick = (s: (typeof STRETCH)[number]) => {
    if (now === s.id) return;
    if (typeof v === 'number' && (v < s.v.min || v > s.v.max))
      hand?.put(q.id, undefined);
    onChange({
      ...q,
      validation: s.v,
      presentation: {
        ...q.presentation,
        renderer: 'timeRuler',
        presets: s.presets,
      },
    });
  };
  return (
    <div
      className="fr-tl-time"
      onKeyDown={(e) => {
        if (/^(Arrow|Home|End)/.test(e.key)) e.stopPropagation();
      }}
    >
      <div role="radiogroup" aria-label={ar ? 'أطول مدة' : 'Longest time'}>
        {STRETCH.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={now === s.id}
            onClick={() => pick(s)}
          >
            {now === s.id ? (
              <motion.i
                layoutId={`time-${q.id}`}
                transition={travel}
                aria-hidden
              />
            ) : null}
            <b>{s[lang]}</b>
            <small>
              {ar ? 'لحد' : 'up to'} {duration(s.v.max, lang)}
            </small>
          </button>
        ))}
      </div>
      <RealControl
        q={q}
        lang={lang}
        value={v}
        onChange={(x) => hand?.put(q.id, x)}
      />
    </div>
  );
}

const UNITS: Record<
  'weight' | 'measure' | 'number',
  { en: string; ar: string }[]
> = {
  weight: [{ en: 'kg', ar: 'كجم' }],
  measure: [{ en: 'cm', ar: 'سم' }],
  number: [
    { en: 'steps', ar: 'خطوة' },
    { en: 'L', ar: 'لتر' },
    { en: 'kcal', ar: 'سعر' },
    { en: 'bpm', ar: 'نبضة' },
  ],
};
/** A number with a unit: the two ends of the ruler are the smallest and largest answers that make sense. */
function Ruler({ q, lang, onChange }: ToolProps) {
  const { ar } = useWords();
  const kind = kindOf(q).id as 'weight' | 'measure' | 'number';
  const v = q.validation ?? {};
  const setV = (key: 'min' | 'max', n: number | undefined) => {
    const next = { ...v, [key]: n };
    if (n === undefined) delete next[key];
    onChange({ ...q, validation: next }, `v-${q.id}-${key}`);
  };
  const setUnit = (u: { en: string; ar: string } | null) => {
    const { unit: _u, ...rest } = q;
    void _u;
    onChange(u ? { ...rest, unit: u } : rest);
  };
  const typed = (t: string) => {
    const next = { en: '', ar: '', ...q.unit, [lang]: t };
    if (!next[other(lang)] || next[other(lang)] === q.unit?.[lang])
      next[other(lang)] = t;
    const { unit: _u, ...rest } = q;
    void _u;
    onChange(t.trim() ? { ...rest, unit: next } : rest, `u-${q.id}`);
  };
  const known = UNITS[kind];
  const own = q.unit && !known.some((u) => u.en === q.unit!.en) ? q.unit : null;
  return (
    <div className="fr-tl-ruler">
      <div className="fr-tl-ruler-run" dir="ltr">
        <Num
          value={v.min}
          label={ar ? 'أقل رقم' : 'Lowest'}
          hint={ar ? 'أقل' : 'min'}
          onChange={(n) => setV('min', n)}
        />
        <i aria-hidden>
          <b>{q.unit?.[lang] ?? ''}</b>
        </i>
        <Num
          value={v.max}
          label={ar ? 'أكبر رقم' : 'Highest'}
          hint={ar ? 'أكبر' : 'max'}
          onChange={(n) => setV('max', n)}
        />
      </div>
      <div
        className="fr-tl-units"
        role="group"
        aria-label={ar ? 'الوحدة' : 'Unit'}
      >
        {known.map((u) => (
          <button
            key={u.en}
            type="button"
            aria-pressed={q.unit?.en === u.en}
            onClick={() =>
              setUnit(q.unit?.en === u.en && kind === 'number' ? null : u)
            }
          >
            {u[lang]}
          </button>
        ))}
        <input
          value={own?.[lang] ?? ''}
          onChange={(e) => typed(e.target.value)}
          placeholder={ar ? 'وحدة تانية' : 'Other unit'}
          aria-label={ar ? 'وحدة تانية' : 'Other unit'}
          data-on={own ? '' : undefined}
        />
      </div>
    </div>
  );
}
function Num({
  value,
  onChange,
  label,
  hint,
}: {
  value: number | undefined;
  onChange: (n: number | undefined) => void;
  label: string;
  hint: string;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current !== value) {
      shown.current = value;
      setText(value === undefined ? '' : String(value));
    }
  }, [value]);
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      placeholder={hint}
      value={text}
      onChange={(e) => {
        const t = digits(e.target.value);
        setText(t);
        const n = t.trim() === '' ? undefined : Number(t);
        if (n === undefined || Number.isFinite(n)) {
          shown.current = n;
          onChange(n);
        }
      }}
    />
  );
}

function Source({ q, lang, onChange }: ToolProps) {
  const { ar } = useWords();
  const now = q.presentation?.autocompleteSource ?? 'none';
  const list: ['foods' | 'exercises' | 'none', string, string[]][] =
    lang === 'ar'
      ? [
          ['foods', 'يقترح أكلات', ['فراخ', 'رز', 'بيض']],
          ['exercises', 'يقترح تمارين', ['سكوات', 'ضغط', 'عقلة']],
          ['none', 'يكتب من غير اقتراح', ['…']],
        ]
      : [
          ['foods', 'Suggest foods', ['Chicken', 'Rice', 'Eggs']],
          ['exercises', 'Suggest exercises', ['Squat', 'Push-up', 'Pull-up']],
          ['none', 'No suggestions', ['…']],
        ];
  return (
    <div
      className="fr-tl-stretch"
      role="radiogroup"
      aria-label={ar ? 'يقترح إيه' : 'What to suggest'}
    >
      {list.map(([id, name, some]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={now === id}
          onClick={() => {
            const { autocompleteSource: _a, ...p } = q.presentation ?? {};
            void _a;
            onChange({
              ...q,
              presentation: {
                ...p,
                renderer: 'tagInput',
                ...(id === 'none' ? {} : { autocompleteSource: id }),
              },
            });
          }}
        >
          <b>{name}</b>
          <span className="fr-tl-chips" aria-hidden>
            {some.map((s) => (
              <i key={s}>{s}</i>
            ))}
          </span>
        </button>
      ))}
    </div>
  );
}
