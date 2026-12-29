'use client';

/* eslint react-hooks/set-state-in-effect: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/* One exercise: a written line that ends in its sets. */
import {
  ArrowDownUp,
  ArrowLeftRight,
  Copy,
  FlipHorizontal2,
  GripVertical,
  Heart,
  Link2,
  Link2Off,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Plus,
  Repeat2,
  SquareStack,
  Timer,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Reason } from '../../lib/workout-lab/find';
import {
  addAlternative,
  removeAlternative,
  setField,
  setLoad,
  setSetReps,
  setSides,
  setTechnique,
  setTempo,
  setTimed,
} from '../../lib/workout-lab/ops';
import {
  rirAt,
  working,
  warmups,
  type Id,
  type Item,
  type SetRow,
} from '../../lib/workout-lab/types';
import { plain } from '../../lib/workout-lab/text';
import {
  about,
  alternative,
  dayName,
  duplicate,
  givePreset,
  giveUsual,
  habitOf,
  keepPreset,
  misread,
  moveTo,
  note,
  notFor,
  pick,
  presets,
  remove,
  replaceWith,
  say,
  swapIn,
  together,
} from './actions';
import type { Exercise } from './data/library';
import { dragItems } from './drag';
import { Marks, strengthAt } from './Marks';
import {
  minutes,
  MUSCLE,
  numbersText,
  rangeText,
  sets as setsText,
} from './words';
import { OUT, reduced } from './motion';
import { readCell, Num } from './Num';
import { exercise, useLab, useLabStore, type Lab } from './store';
import { instead, look, opinion } from './suggest';
import { Suggestions } from './Write';
import { MenuAt, Tip, type Entry } from './ui';

/** The coach's named numbers, ready to be given. */
export const presetEntries = (
  lab: Lab,
  ids: ReadonlySet<Id>,
  item?: Item,
): Entry[] => [
  ...presets(lab).map((n): Entry => ({
    label: n.name || lab.t('من غير اسم', 'Untitled'),
    note: numbersText(n, lab.get().locale),
    icon: null,
    run: () => givePreset(lab, ids, n),
  })),
  'line',
  Boolean(item && working(item)) && {
    label: lab.t('احفظ أرقام التمرين ده', 'Keep the numbers of this one'),
    icon: <Plus size={16} />,
    run: () => keepPreset(lab, item!),
  },
  {
    label: lab.t('عدّل الأرقام الجاهزة', 'Edit number sets'),
    icon: <SquareStack size={16} />,
    run: () => lab.set({ window: 'sets' }),
  },
];
/** What the coach thinks of it. It changes what is offered next, never what is already in the plan. */
export const opinionEntries = (lab: Lab, ex: Id): Entry[] => {
  const t = lab.t,
    o = opinion(lab, ex),
    { client, template } = lab.get();
  return [
    {
      label: t('بحبه، قدّمه', 'I like it, offer it first'),
      icon: <Heart size={16} />,
      on: o === 'liked',
      run: () => say(lab, ex, 'like', o !== 'liked'),
    },
    {
      label: t('متقترحوش عليا', 'Do not suggest it to me'),
      icon: <X size={16} />,
      on: o === 'hidden',
      run: () => say(lab, ex, 'hide', o !== 'hidden'),
    },
    !template && {
      label: t(`مش مناسب لـ ${client.first.ar}`, `Not for ${client.first.en}`),
      icon: <X size={16} />,
      on: o === 'notFor',
      run: () => notFor(lab, ex, o !== 'notFor'),
    },
  ];
};
export function itemMenu(lab: Lab, item: Item): Entry[] {
  const t = lab.t;
  const ids = about(lab, item.id);
  const many = ids.size > 1;
  const { program } = lab.get();
  const here = lab.item(item.id)?.day.id;
  const grouped = Boolean(item.group);
  return [
    !many && {
      label: t('بدّل التمرين', 'Replace'),
      cmd: 'replace',
      icon: <Repeat2 size={16} />,
      run: () => lab.set({ replacing: item.id }),
    },
    !many && {
      label: t('ملحوظة', 'Note'),
      cmd: 'note',
      icon: <MessageSquareText size={16} />,
      run: () => lab.set({ noting: item.id }),
    },
    !many && {
      label: t('أوزان كل مجموعة', 'Weight per set'),
      cmd: 'sets',
      icon: <Marks work={3} size="line" />,
      run: () =>
        lab.set({ opened: lab.get().opened === item.id ? null : item.id }),
    },
    {
      label: many ? t('كررهم', 'Duplicate') : t('كرره', 'Duplicate'),
      cmd: 'duplicate',
      icon: <Copy size={16} />,
      run: () => duplicate(lab, ids),
    },
    {
      label: grouped
        ? t('فك السوبرسيت', 'Undo superset')
        : many
          ? t('سوبرسيت مع بعض', 'Make a superset')
          : t('سوبرسيت مع اللي بعده', 'Superset with the next'),
      cmd: 'together',
      icon: grouped ? <Link2Off size={16} /> : <Link2 size={16} />,
      run: () => together(lab, ids),
    },
    {
      label:
        item.technique?.kind === 'drop'
          ? t('شيل الدروب سيت', 'Remove drop set')
          : t('آخر مجموعة دروب سيت', 'Last set is a drop set'),
      icon: <Zap size={16} />,
      run: () =>
        void lab.edit(
          (p) =>
            setTechnique(
              p,
              ids,
              item.technique?.kind === 'drop'
                ? null
                : { kind: 'drop', times: 1 },
            ),
          { label: 'technique' },
        ),
    },
    {
      label:
        item.technique?.kind === 'rest_pause'
          ? t('شيل الريست بوز', 'Remove rest-pause')
          : t('آخر مجموعة ريست بوز', 'Last set is rest-pause'),
      icon: <Pause size={16} />,
      run: () =>
        void lab.edit(
          (p) =>
            setTechnique(
              p,
              ids,
              item.technique?.kind === 'rest_pause'
                ? null
                : { kind: 'rest_pause', times: 2 },
            ),
          { label: 'technique' },
        ),
    },
    {
      label: item.tempo ? t('شيل التمبو', 'Remove tempo') : t('تمبو', 'Tempo'),
      icon: <Timer size={16} />,
      run: () => {
        lab.edit((p) => setTempo(p, ids, item.tempo ? null : [3, 1, 1, 0]), {
          label: 'tempo',
        });
        if (!item.tempo && !many) lab.set({ pacing: item.id });
      },
    },
    {
      label:
        (item.perSide ?? exercise(item.ex).perSide)
          ? t('الجنبين مع بعض', 'Both sides together')
          : t('كل جنب لوحده', 'Each side on its own'),
      icon: <FlipHorizontal2 size={16} />,
      run: () =>
        void lab.edit(
          (p) =>
            setSides(
              p,
              ids,
              (item.perSide ?? exercise(item.ex).perSide)
                ? exercise(item.ex).perSide
                  ? false
                  : null
                : exercise(item.ex).perSide
                  ? null
                  : true,
            ),
          { label: 'sides' },
        ),
    },
    (item.reps || item.seconds) && {
      label: item.seconds
        ? t('احسبه بالعدّات', 'Count it in reps')
        : t('احسبه بالثواني', 'Count it in seconds'),
      icon: <ArrowLeftRight size={16} />,
      run: () =>
        void lab.edit((p) => setTimed(p, ids, !item.seconds), {
          label: 'unit',
        }),
    },
    'line',
    {
      label: t('أرقام جاهزة', 'Number sets'),
      icon: <SquareStack size={16} />,
      more: presetEntries(lab, ids, many ? undefined : item),
    },
    !many && {
      label: t('رأيك فيه', 'What you think of it'),
      icon: <Heart size={16} />,
      more: opinionEntries(lab, item.ex),
    },
    'line',
    { title: t('انقله لـ', 'Move to') },
    ...program.days
      .filter((d) => d.kind === 'session' && d.id !== here)
      .slice(0, 8)
      .map((d): Entry => ({
        label: dayName(lab, d),
        icon: <ArrowDownUp size={16} />,
        run: () => void moveTo(lab, ids, d),
      })),
    'line',
    {
      label: many ? t('شيلهم', 'Remove') : t('شيله', 'Remove'),
      cmd: 'remove',
      icon: <Trash2 size={16} />,
      danger: true,
      run: () => remove(lab, ids),
    },
  ];
}

/** The menu of whichever row asked for it. */
export function RowMenu() {
  const lab = useLabStore();
  const menu = useLab((s) => s.menu);
  const item = menu && lab.itemOf(menu.id);
  if (!menu || !item) return null;
  const close = () => {
    lab.set({ menu: null });
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        document
          .querySelector<HTMLElement>(
            `.ec-page [data-row="${menu.id}"] .ec-more`,
          )
          ?.focus({ preventScroll: true });
    });
  };
  return (
    <MenuAt
      key={`${menu.id}${menu.x}`}
      at={menu}
      label={lab.nameOf(item.ex)}
      entries={itemMenu(lab, item)}
      onClose={close}
    />
  );
}

const REASON: Record<Reason, [string, string]> = {
  same_movement: ['نفس الحركة', 'same movement'],
  same_region: ['نفس الجزء من العضلة', 'same part of the muscle'],
  same_muscle: ['نفس العضلة', 'same muscle'],
  chosen: ['من المكتبة', 'from the library'],
  other_equipment: ['أداة تانية', 'other equipment'],
};

/** The name becomes a line to write in. Nothing else on the row moves. */
function Replace({ item }: { item: Item }) {
  const lab = useLabStore();
  const t = lab.t;
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);
  const now = useLab(
    (s) =>
      s.program.days.flatMap((d) => d.items).find((i) => i.id === item.id) ??
      item,
  );
  const list = useMemo((): { entry: Exercise; why?: string }[] => {
    if (text.trim())
      return look(lab, text, 7, new Set([now.ex])).hits.map((h) => ({
        entry: h.entry,
      }));
    const mine = now.alts.map((a) => ({
      entry: exercise(a),
      why: t('بديل اخترته', 'your alternative'),
    }));
    const skip = new Set(now.alts);
    return [
      ...mine,
      ...instead(lab, now.ex, 6 - mine.length, skip).map((a) => ({
        entry: a.entry,
        why: a.reasons
          .slice(0, 2)
          .map((r) => REASON[r]![lab.get().locale === 'ar' ? 0 : 1])
          .join(lab.get().locale === 'ar' ? '، ' : ', '),
      })),
    ];
  }, [text, lab, now, t]);
  const chosen = list[active]?.entry ?? null;

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => setActive(0), [text]);
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    const scroller = box.current
      ?.closest('[data-scroll]')
      ?.getBoundingClientRect();
    if (r && scroller)
      setUp(scroller.bottom - r.bottom < 330 && r.top - scroller.top > 330);
  }, []);
  useEffect(() => {
    if (chosen && chosen.id !== now.ex)
      lab.preview(
        swapIn(lab.get().program, about(lab, item.id), chosen),
        'replace',
      );
    else lab.preview(null, 'replace');
  }, [chosen, lab, item.id, now.ex]);
  useEffect(() => () => lab.preview(null, 'replace'), [lab]);
  const close = (focus = true) => {
    lab.set({ replacing: null });
    if (focus)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`.ec [data-name="${item.id}"]`)
          ?.focus(),
      );
  };
  const full = now.alts.length >= 3;

  return (
    <div className="ec-swap" ref={box}>
      <input
        ref={input}
        value={text}
        dir="auto"
        autoComplete="off"
        spellCheck={false}
        placeholder={lab.nameOf(now.ex)}
        role="combobox"
        aria-expanded
        aria-controls={`ec-swap-${item.id}`}
        aria-activedescendant={`ec-swap-${item.id}-${active}`}
        aria-label={t(
          `بدّل ${exercise(now.ex).ar}`,
          `Replace ${exercise(now.ex).en}`,
        )}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => {
          if (!box.current?.contains(e.relatedTarget)) close(false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive(Math.min(list.length - 1, active + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(Math.max(0, active - 1));
          } else if (e.key === 'Enter' && chosen) {
            e.preventDefault();
            if (e.shiftKey) {
              if (!full) alternative(lab, item.id, chosen.id);
            } else {
              replaceWith(lab, item.id, chosen.id);
              close();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
        }}
      />
      <div
        className="ec-swap-list"
        data-up={up ? '' : undefined}
        onPointerDown={(e) => e.preventDefault()}
      >
        {list.length ? (
          <Suggestions
            id={`ec-swap-${item.id}`}
            lab={lab}
            found={list}
            active={active}
            onActive={setActive}
            onPick={(e) => replaceWith(lab, item.id, e.id)}
            reasonOf={(e) => {
              const why = list.find((l) => l.entry.id === e.id)?.why;
              return why ?? null;
            }}
            extra={(e) => {
              const is = now.alts.includes(e.id);
              /* The mouse's way to what Shift and Enter do; the reason beside the name already says it is one. */
              return (
                <span
                  aria-hidden
                  className="ec-as-alt"
                  data-on={is ? '' : undefined}
                  data-off={!is && full ? '' : undefined}
                  title={
                    !is && full
                      ? t('أقصى حاجة 3 بدايل', 'Three alternatives at most')
                      : undefined
                  }
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (is || !full)
                      lab.edit(
                        (p) =>
                          is
                            ? removeAlternative(p, item.id, e.id)
                            : addAlternative(p, item.id, e.id),
                        { label: 'alternative' },
                      );
                  }}
                >
                  {is ? (
                    <X size={13} aria-hidden />
                  ) : (
                    <Plus size={13} aria-hidden />
                  )}
                  {is ? t('بديل', 'Alternative') : t('كبديل', 'As alternative')}
                </span>
              );
            }}
          />
        ) : (
          <p>{t(`مش لاقي «${text}»`, `Nothing matches “${text}”`)}</p>
        )}
        <footer>
          <kbd>↵</kbd>
          {t('بدّل', 'replace')}
          <kbd>⇧↵</kbd>
          {t('ضيفه كبديل', 'add as alternative')}
        </footer>
      </div>
    </div>
  );
}

/** Enter goes on through the sets, line after line, and from the last one back to the exercise. What was written may
 *  redraw the fields, so the next one is found by its place. */
function onward(from: HTMLInputElement) {
  const strip = from.closest('.ec-strip'),
    fields = () => [
      ...(strip?.querySelectorAll<HTMLInputElement>('input') ?? []),
    ];
  const next = fields().indexOf(from) + 1,
    row = from.closest('[data-row]');
  from.blur();
  requestAnimationFrame(() =>
    (fields()[next] ?? row?.querySelector<HTMLElement>('.ec-marks-hit'))?.focus(
      { preventScroll: next < fields().length ? false : true },
    ),
  );
}
/** Every set on its own, under its own mark: weight, reps, and how much is left. */
export function SetStrip({ item }: { item: Item }) {
  const lab = useLabStore();
  const t = lab.t;
  const w = warmups(item),
    n = working(item);
  const load = item.sets.find((s) => s.load.mode !== 'bodyweight')?.load;
  const unit = !load || load.mode === 'bodyweight' ? 'kg' : load.unit,
    helped = load?.mode === 'assisted';
  /* kg, kg of help, lb, lb of help: said once, for the whole exercise. */
  const turn = () =>
    lab.edit(
      (p) =>
        item.sets
          .filter((s) => s.load.mode !== 'bodyweight')
          .reduce(
            (acc, s) =>
              setLoad(acc, item.id, s.id, {
                mode: helped ? 'added_weight' : 'assisted',
                value: (s.load as { value: string }).value,
                unit: helped ? (unit === 'kg' ? 'lb' : 'kg') : unit,
              }),
            p,
          ),
      { label: 'load' },
    );
  const only = new Set([item.id]);
  const name = (s: SetRow, i: number) =>
    s.kind === 'warmup'
      ? t(`إحماء ${i + 1}`, `Warm-up ${i + 1}`)
      : t(`مجموعة ${i - w + 1}`, `Set ${i - w + 1}`);
  const cell = (
    label: string,
    value: string,
    hint: string,
    save: (text: string) => boolean,
    key: string,
  ) => (
    <input
      key={key + value}
      defaultValue={value}
      dir="ltr"
      placeholder={hint}
      aria-label={label}
      autoComplete="off"
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          onward(e.currentTarget);
        }
        if (e.key === 'Escape') {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const typed = e.target.value;
        if (typed === value) return;
        /* What stands here is what is saved. A new value draws the field again. */
        e.target.value = value;
        if (!save(typed)) misread(lab, typed);
      }}
    />
  );
  return (
    <div
      className="ec-strip"
      style={{ '--n': item.sets.length } as React.CSSProperties}
    >
      {item.sets.length > 0 && (
        <div
          className="ec-strip-table"
          role="group"
          aria-label={t('كل مجموعة لوحدها', 'Each set on its own')}
        >
          <span />
          <>
            {item.sets.map((s, i) => (
              <i
                key={s.id}
                data-kind={s.kind}
                aria-hidden
                style={{
                  opacity: s.kind === 'working' ? strengthAt(i - w) : undefined,
                }}
              />
            ))}
          </>
          <button
            type="button"
            className="ec-strip-unit"
            disabled={!load}
            title={t(
              'كجم أو باوند، مضاف أو مساعدة',
              'kg or lb, added or helped',
            )}
            onClick={turn}
          >
            {unit === 'kg' ? t('كجم', 'kg') : t('باوند', 'lb')}
            {helped && <small>{t('مساعدة', 'help')}</small>}
          </button>
          {item.sets.map((s, i) => (
            <Weight
              key={s.id}
              item={item}
              set={s}
              label={t(
                `وزن ${name(s, i)}`,
                `Weight, ${name(s, i).toLowerCase()}`,
              )}
            />
          ))}
          <span>{item.seconds ? t('ثانية', 'sec') : t('عدّات', 'reps')}</span>
          {item.sets.map((s, i) =>
            cell(
              `${name(s, i)}, ${t('العدّات', 'reps')}`,
              s.reps ? rangeText(s.reps) : '',
              s.kind === 'warmup'
                ? '–'
                : rangeText(item.seconds ?? item.reps) || '–',
              (text) => {
                const r = readCell('reps', text, Boolean(item.seconds));
                if (!r) return false;
                lab.edit(
                  (p) => setSetReps(p, item.id, s.id, r.value as never),
                  { label: 'set-reps' },
                );
                return true;
              },
              `r${s.id}`,
            ),
          )}
          <span>RIR</span>
          {item.sets.map((s, i) =>
            s.kind === 'warmup' ? (
              <span key={`q${s.id}`} aria-hidden>
                ·
              </span>
            ) : (
              cell(
                `${name(s, i)}, RIR`,
                Array.isArray(item.rir) ? String(rirAt(item, i - w) ?? '') : '',
                item.rir === null || Array.isArray(item.rir)
                  ? '–'
                  : String(item.rir),
                (text) => {
                  const r = text.trim()
                    ? readCell('rir', text, false)
                    : { value: null };
                  if (!r || Array.isArray(r.value)) return false;
                  const list = Array.from({ length: n }, (_, k) =>
                    k === i - w
                      ? ((r.value as number | null) ?? rirAt(item, 0) ?? 0)
                      : (rirAt(item, k) ?? (r.value as number) ?? 0),
                  );
                  lab.edit((p) => setField(p, only, 'rir', list), {
                    label: 'rir',
                  });
                  return true;
                },
                `i${s.id}`,
              )
            ),
          )}
        </div>
      )}
      <div className="ec-strip-add">
        <button
          type="button"
          onClick={() =>
            lab.edit((p) => setField(p, only, 'warm', w + 1), { label: 'warm' })
          }
        >
          <Plus size={14} aria-hidden />
          {t('إحماء', 'Warm-up')}
        </button>
        <button
          type="button"
          onClick={() =>
            lab.edit((p) => setField(p, only, 'sets', n + 1), { label: 'sets' })
          }
        >
          <Plus size={14} aria-hidden />
          {t('مجموعة', 'Set')}
        </button>
        {w > 0 && (
          <button
            type="button"
            onClick={() =>
              lab.edit((p) => setField(p, only, 'warm', w - 1), {
                label: 'warm',
              })
            }
          >
            <X size={14} aria-hidden />
            {t('شيل إحماء', 'Remove warm-up')}
          </button>
        )}
      </div>
    </div>
  );
}
function Weight({
  item,
  set,
  label,
}: {
  item: Item;
  set: SetRow;
  label: string;
}) {
  const lab = useLabStore();
  const value = set.load.mode === 'bodyweight' ? '' : set.load.value;
  const mode = set.load.mode;
  /** False when it is not a weight. */
  const save = (text: string): boolean => {
    const s = plain(text).trim().toLowerCase().replace(',', '.');
    const m =
      /^(\d{1,3}(?:\.\d{1,2})?)\s*(kgs?|lbs?|كجم|كج|كيلو|باوند|رطل)?$/.exec(s);
    if (!s) {
      if (mode !== 'bodyweight')
        lab.edit((p) => setLoad(p, item.id, set.id, { mode: 'bodyweight' }), {
          label: 'load',
        });
      return true;
    }
    if (!m || !(Number(m[1]) > 0)) return false;
    const other = item.sets.find((x) => x.load.mode !== 'bodyweight')?.load;
    const like =
      set.load.mode !== 'bodyweight'
        ? set.load
        : other && other.mode !== 'bodyweight'
          ? other
          : null;
    const load = {
      mode: like?.mode ?? ('added_weight' as const),
      value: String(Number(m[1])),
      unit: m[2]
        ? /lb|باوند|رطل/.test(m[2])
          ? ('lb' as const)
          : ('kg' as const)
        : (like?.unit ?? 'kg'),
    };
    lab.edit(
      (p) => {
        /* The sets after it that had no weight, or had the same one, follow. */
        const from = item.sets.findIndex((x) => x.id === set.id);
        return item.sets
          .slice(from)
          .filter(
            (x, i) =>
              i === 0 ||
              (x.kind === set.kind &&
                JSON.stringify(x.load) === JSON.stringify(set.load)),
          )
          .reduce((acc, x) => setLoad(acc, item.id, x.id, load), p);
      },
      { label: 'load' },
    );
    return true;
  };
  return (
    <input
      defaultValue={value}
      key={`${mode}${value}`}
      dir="ltr"
      inputMode="decimal"
      placeholder="–"
      aria-label={label}
      autoComplete="off"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          onward(e.currentTarget);
        }
        if (e.key === 'Escape') {
          e.currentTarget.value = value;
          e.currentTarget.blur();
        }
      }}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const typed = e.target.value;
        if (typed === value) return;
        const read = save(typed);
        /* What stands here is what is saved: 60.0 and 60 kg are written as 60. */
        const now = lab
          .itemOf(item.id)
          ?.sets.find((x) => x.id === set.id)?.load;
        e.target.value = now && now.mode !== 'bodyweight' ? now.value : '';
        if (!read) misread(lab, typed);
      }}
    />
  );
}

/** Down, pause, up, pause. Written where it is read; emptied, it goes. */
export function Pace({ item }: { item: Item }) {
  const lab = useLabStore();
  const field = useRef<HTMLInputElement>(null);
  const asked = useLab((s) => s.pacing === item.id);
  const said = item.tempo?.join('-') ?? '';
  useEffect(() => {
    if (asked) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
      lab.set({ pacing: null });
    }
  }, [asked, lab]);
  const save = (text: string) => {
    const s = plain(text).trim();
    if (!s)
      return lab.edit((p) => setTempo(p, new Set([item.id]), null), {
        label: 'tempo',
      });
    const m = /^(\d)\D*(\d)\D*(\d)\D*(\d)?$/.exec(s);
    return m
      ? lab.edit(
          (p) =>
            setTempo(p, new Set([item.id]), [
              Number(m[1]),
              Number(m[2]),
              Number(m[3]),
              Number(m[4] ?? 0),
            ]),
          { label: 'tempo' },
        ) || s.replace(/\D+/g, '-') === said
      : false;
  };
  return (
    <label className="ec-pace">
      {lab.t('تمبو', 'Tempo')}{' '}
      <input
        ref={field}
        key={said}
        defaultValue={said}
        dir="ltr"
        size={7}
        maxLength={11}
        inputMode="numeric"
        autoComplete="off"
        placeholder="3-1-1-0"
        title={lab.t(
          'نزول، وقفة تحت، طلوع، وقفة فوق',
          'Down, pause, up, pause',
        )}
        aria-label={lab.t(
          `تمبو ${exercise(item.ex).ar}: نزول، وقفة، طلوع، وقفة`,
          `Tempo, ${exercise(item.ex).en}: down, pause, up, pause`,
        )}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => {
          const typed = e.target.value;
          if (typed === said || save(typed)) return;
          e.target.value = said;
          misread(lab, typed);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = said;
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function NoteField({ item }: { item: Item }) {
  const lab = useLabStore();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const n = field.current;
    if (n) {
      n.focus({ preventScroll: true });
      n.setSelectionRange(n.value.length, n.value.length);
      n.style.height = `${n.scrollHeight}px`;
    }
  }, []);
  return (
    <textarea
      ref={field}
      className="ec-note-in"
      rows={1}
      dir="auto"
      defaultValue={item.note}
      maxLength={2000}
      placeholder={lab.t(
        'اللي عايز العميل ياخد باله منه',
        'What should the client keep in mind?',
      )}
      aria-label={lab.t('ملحوظة', 'Note')}
      onInput={(e) => {
        e.currentTarget.style.height = 'auto';
        e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
      }}
      onBlur={(e) => {
        note(lab, item.id, e.target.value);
        lab.set({ noting: null });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          if (e.key === 'Escape') e.currentTarget.value = item.note;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export const Row = memo(function Row({
  item,
  was,
  start,
  before,
  group,
  cut,
  soft,
}: {
  item: Item;
  was?: Item | null;
  start: number;
  before: number;
  group?: 'first' | 'mid' | 'last';
  /** The client's time ends in this one. */ cut?: string;
  /** Only on a slow day. */ soft?: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const e = exercise(item.ex);
  const { locale } = lab.get();
  const isPicked = useLab((s) => s.picked.has(item.id));
  const isOpen = useLab((s) => s.opened === item.id);
  const swapping = useLab((s) => s.replacing === item.id);
  const noting = useLab((s) => s.noting === item.id);
  const here = useLab((s) => s.cursor?.itemId === item.id);
  const menu = useLab((s) => s.menu?.id === item.id);
  const pacing = useLab((s) => s.pacing === item.id);
  const n = working(item);
  /* Nothing asked of it yet: what this coach usually asks is one press away, and says that it is theirs. */
  const usual =
    !item.sets.length && was === undefined ? habitOf(lab, item.ex) : null;
  /* A replaced exercise: the new name comes up in the old one's place, the numbers do not move. */
  const name = useRef<HTMLButtonElement>(null),
    ex = useRef(item.ex);
  useLayoutEffect(() => {
    if (ex.current === item.ex) return;
    ex.current = item.ex;
    if (!reduced())
      name.current?.animate(
        [
          { opacity: 0, transform: 'translateY(9px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, easing: OUT },
      );
  }, [item.ex]);
  const old = was && was !== item ? working(was) : undefined;
  const fresh = was === null;
  const loads = item.sets.filter((s) => s.load.mode !== 'bodyweight');
  const words = [
    item.technique &&
      (item.technique.kind === 'drop'
        ? t('آخرها دروب سيت', 'last set drops')
        : t('ريست بوز', 'rest-pause')),
    loads.length > 0 &&
      (() => {
        const l = loads.at(-1)!.load;
        return l.mode === 'bodyweight'
          ? ''
          : `${l.value} ${l.unit === 'kg' ? t('كجم', 'kg') : t('باوند', 'lb')}${l.mode === 'assisted' ? t(' مساعدة', ' help') : ''}`;
      })(),
    (item.perSide ?? e.perSide) && t('كل جنب لوحده', 'each side'),
  ].filter(Boolean) as string[];
  const kept = Boolean(
    item.note || item.tempo || item.alts.length || words.length,
  );
  return (
    <li
      className="ec-row"
      data-say={noting || pacing || usual ? '' : undefined}
      data-row={item.id}
      data-fly={`i:${item.id}`}
      data-fly-new={fresh ? undefined : ''}
      data-picked={isPicked ? '' : undefined}
      data-main={e.primary}
      data-help={e.secondary.join(' ')}
      data-here={here ? '' : undefined}
      data-group={group}
      data-ghost={fresh ? '' : undefined}
      data-open={isOpen ? '' : undefined}
      data-swapping={swapping ? '' : undefined}
      onPointerEnter={(ev) => {
        if (
          ev.pointerType === 'mouse' &&
          !document.documentElement.dataset.ecDrag &&
          !document.documentElement.dataset.ecPull
        )
          lab.light({ items: new Set([item.id]) });
      }}
      onPointerLeave={() => lab.light(null)}
      onContextMenu={(ev) => {
        if ((ev.target as HTMLElement).closest('input, textarea')) return;
        ev.preventDefault();
        lab.set({
          menu: { id: item.id, x: ev.clientX, y: ev.clientY, w: 1, h: 1 },
        });
      }}
    >
      <button
        type="button"
        className="ec-at"
        aria-pressed={isPicked}
        aria-label={
          item.sets.length
            ? t(
                `${e.ar}، بيبدأ عند الدقيقة ${minutes(start)}. اختاره أو اسحبه`,
                `${e.en}, starts at minute ${minutes(start)}. Select or drag`,
              )
            : t(
                `${e.ar}، من غير مجموعات. اختاره أو اسحبه`,
                `${e.en}, no sets yet. Select or drag`,
              )
        }
        onPointerDown={(ev) =>
          dragItems(ev, lab, about(lab, item.id), () =>
            pick(lab, item.id, ev.shiftKey ? 'range' : 'toggle'),
          )
        }
        onKeyDown={(ev) => {
          if (ev.key === ' ' || ev.key === 'Enter') {
            ev.preventDefault();
            pick(lab, item.id, ev.shiftKey ? 'range' : 'toggle');
          }
        }}
      >
        {/* With no sets yet it takes no time, so it says none. */}
        <span dir="ltr">
          {item.sets.length > 0 && (
            <>
              {minutes(start)}
              <small>′</small>
            </>
          )}
        </span>
        <GripVertical size={15} aria-hidden />
        <i aria-hidden />
      </button>
      <div className="ec-who">
        {swapping ? (
          <Replace item={item} />
        ) : (
          <p>
            <Tip
              text={t('بدّله أو ضيف بديل', 'Replace it or add an alternative')}
              cmd="replace"
              side="top"
            >
              <button
                type="button"
                ref={name}
                className="ec-name"
                data-fly-name=""
                data-name={item.id}
                dir="auto"
                onClick={() => lab.set({ replacing: item.id })}
              >
                {e[locale]}
              </button>
            </Tip>
            {/* Compact hides what is written about it, and says that there is something. */}
            {kept && (
              <i
                className="ec-kept"
                title={[
                  item.tempo &&
                    `${t('تمبو', 'Tempo')} \u200e${item.tempo.join('-')}`,
                  ...words,
                  item.alts.length &&
                    `${t('أو', 'or')} ${item.alts.map((a) => lab.nameOf(a)).join(locale === 'ar' ? '، ' : ', ')}`,
                  item.note,
                ]
                  .filter(Boolean)
                  .join('\n')}
              />
            )}
            <span className="ec-muscle">{MUSCLE[e.primary]![locale]}</span>
          </p>
        )}
        {(kept || noting || usual) && !swapping && (
          <div className="ec-fold">
            <div className="ec-sub">
              {usual && (
                <button
                  type="button"
                  className="ec-usual"
                  onClick={() => giveUsual(lab, item.id, usual)}
                >
                  <bdi>{numbersText(usual, locale)}</bdi>{' '}
                  <small>
                    {t(
                      `زي ما بتكتبه، ${usual.times} من ${usual.of}`,
                      `as you write it, ${usual.times} of ${usual.of}`,
                    )}
                  </small>
                </button>
              )}
              {item.tempo && <Pace item={item} />}
              {words.map((w) => (
                <span key={w}>{w}</span>
              ))}
              {item.alts.length > 0 && (
                <button
                  type="button"
                  onClick={() => lab.set({ replacing: item.id })}
                >
                  <em>{t('أو', 'or')}</em>{' '}
                  <span dir="auto">
                    {item.alts
                      .map((a) => lab.nameOf(a))
                      .join(locale === 'ar' ? '، ' : ', ')}
                  </span>
                </button>
              )}
              {noting ? (
                <NoteField item={item} />
              ) : (
                item.note && (
                  <button
                    type="button"
                    className="ec-note"
                    dir="auto"
                    onClick={() => lab.set({ noting: item.id })}
                  >
                    {item.note}
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </div>
      <div className="ec-sets">
        <Tip text={t('وزن كل مجموعة', 'Weight per set')} cmd="sets" side="top">
          <button
            type="button"
            className="ec-marks-hit"
            aria-expanded={isOpen}
            aria-label={t(
              `${setsText(n, 'ar')}${warmups(item) ? ` و${warmups(item)} إحماء` : ''}. افتح أوزانهم`,
              `${setsText(n, 'en')}${warmups(item) ? ` and ${warmups(item)} warm-up` : ''}. Open their weights`,
            )}
            onClick={() => lab.set({ opened: isOpen ? null : item.id })}
          >
            <Marks
              warm={warmups(item)}
              work={n}
              was={fresh ? 0 : old}
              before={before}
            />
          </button>
        </Tip>
        {/* On a narrow sheet compact has no line of its own for them, so they stand beside their number. */}
        <span className="ec-mini" aria-hidden>
          <Marks work={n} before={before} size="line" max={15} />
        </span>
        <Num item={item} field="sets" />
      </div>
      <Num item={item} field="reps" />
      <Num item={item} field="rir" />
      <Num item={item} field="rest" />
      <button
        type="button"
        className="ec-icon ec-more"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={t(`اختيارات ${e.ar}`, `Options for ${e.en}`)}
        data-state={menu ? 'open' : undefined}
        onClick={(ev) => {
          const r = ev.currentTarget.getBoundingClientRect();
          lab.set({
            menu: menu
              ? null
              : { id: item.id, x: r.left, y: r.top, w: r.width, h: r.height },
          });
        }}
      >
        <MoreHorizontal size={17} aria-hidden />
      </button>
      {isOpen && <SetStrip item={item} />}
      {cut && (
        <div className="ec-fold ec-fold-cut">
          <p className="ec-cut" data-soft={soft ? '' : undefined}>
            {cut}
          </p>
        </div>
      )}
    </li>
  );
});
