'use client';

/* eslint react-hooks/set-state-in-effect: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/* The page of the open day. A clock runs down its edge; the client's own time is a band where it runs out. */
import {
  ClipboardCopy,
  Copy,
  Ellipsis,
  Focus,
  FoldHorizontal,
  Link2,
  Moon,
  NotebookPen,
  Plus,
  Rows2,
  Rows4,
  StretchHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { limitIn, type Clock } from '../../lib/workout-lab/engine';
import { patchDay, setField, type Field } from '../../lib/workout-lab/ops';
import {
  REST_MAX,
  rirOf,
  working,
  type Day,
  type Item,
} from '../../lib/workout-lab/types';
import {
  copyDayText,
  dayName,
  doubleDay,
  dropDay,
  dropPicks,
  duplicate,
  moveTo,
  nameDay,
  newDay,
  remove,
  together,
  turnDay,
} from './actions';
import { focusPage, foldPage, showAll, showDense } from './keys';
import { reduced } from './motion';
import { slice } from './Muscles';
import { fieldName, FIELDS, readCell } from './Num';
import { PasteDraft } from './Paste';
import { presetEntries, Row } from './Row';
import { exercise, useLab, useLabStore, useShown } from './store';
import { Icon, Menu, Pop } from './ui';
import {
  exercises,
  minutes,
  rangeText,
  restText,
  rirText,
  sets,
  span,
} from './words';
import { WritingLine } from './Write';

/** The day's name is a line you can write on. */
export function DayTitle({ day, className }: { day: Day; className?: string }) {
  const lab = useLabStore();
  const input = useRef<HTMLInputElement>(null);
  const n = useLab((s) => s.program.days.findIndex((d) => d.id === day.id) + 1);
  return (
    <span
      className={`ec-title ${className ?? ''}`}
      data-value={day.title || lab.t(`يوم ${n}`, `Day ${n}`)}
    >
      <input
        ref={input}
        key={day.id + day.title}
        defaultValue={day.title}
        size={1}
        maxLength={120}
        dir="auto"
        placeholder={lab.t(`يوم ${n}`, `Day ${n}`)}
        aria-label={lab.t('اسم اليوم', 'Name of the day')}
        onInput={(e) => {
          (e.currentTarget.parentNode as HTMLElement).dataset.value =
            e.currentTarget.value || e.currentTarget.placeholder;
        }}
        onBlur={(e) => nameDay(lab, day.id, e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            e.currentTarget.value = day.title;
            e.currentTarget.blur();
          }
        }}
      />
    </span>
  );
}

/** What a session's time is made of. The same drawing in the day's own note and in the calculator. */
export function TimeParts({ clock }: { clock: Clock }) {
  const lab = useLabStore();
  const t = lab.t;
  const arrival = useLab((s) => s.settings.arrival);
  const { client } = lab.get();
  const limit = client.minutes ? limitIn(clock, client.minutes) : null;
  const said =
    limit &&
    {
      yes: t(
        `يكفي في الـ ${client.minutes} دقيقة بتوع ${client.first.ar}`,
        `Fits in ${client.first.en}'s ${client.minutes} minutes`,
      ),
      likely: t(
        `غالباً يكفي في ${client.minutes} دقيقة، ولو أبطأ هيعدّيها`,
        `Likely fits in ${client.minutes} minutes. A slow day runs over`,
      ),
      unlikely: t(
        `غالباً هيعدّي الـ ${client.minutes} دقيقة`,
        `Likely runs over ${client.minutes} minutes`,
      ),
      no: t(
        `أطول من ${client.minutes} دقيقة حتى لو بسرعة`,
        `Longer than ${client.minutes} minutes even at a quick pace`,
      ),
    }[limit.fits];
  const rows: [string, number][] = [
    [t('رفع', 'Lifting'), clock.parts.work],
    [t('راحة بين المجموعات', 'Rest between sets'), clock.parts.rest],
    [t('مجموعات إحماء', 'Warm-up sets'), clock.parts.warm],
    [t('تنقّل وتجهيز', 'Moving and setting up'), clock.parts.between],
    [t('إحماء عام', 'General warm-up'), arrival * 60],
  ];
  return (
    <div className="ec-time">
      <h3>
        {t(
          `حوالي ${minutes(clock.total[1])} دقيقة`,
          `About ${minutes(clock.total[1])} minutes`,
        )}{' '}
        <small dir="ltr">{span(clock.total)}</small>
      </h3>
      {said && <p>{said}</p>}
      <div className="ec-time-bar" aria-hidden>
        {rows.map(
          ([name, s], i) =>
            s > 0 && <i key={name} data-n={i} style={{ flexGrow: s }} />,
        )}
      </div>
      <dl>
        {rows.map(
          ([name, s], i) =>
            (s > 0 || i === 4) && (
              <div key={name} data-n={i}>
                <dt>{name}</dt>
                <dd dir="ltr">
                  {i === 4 ? (
                    <Stepper
                      value={arrival}
                      max={20}
                      onValue={(v) => lab.tune({ arrival: v })}
                      label={t(
                        'دقايق الإحماء العام',
                        'General warm-up minutes',
                      )}
                    />
                  ) : (
                    <>
                      {minutes(s)}
                      <small>{t('د', 'm')}</small>
                    </>
                  )}
                </dd>
              </div>
            ),
        )}
      </dl>
      <small>
        {t(
          'تقدير من سرعة بطيئة لسريعة. التجهيز بيتحسب جوه الراحة اللي قبله، مش فوقها.',
          'An estimate from a quick to a slow pace. Setting up happens inside the rest before it, so it is not added twice.',
        )}
        {clock.assumed.length > 0 &&
          ` ${t(`فيه ${clock.assumed.length} أرقام ناقصة اتحسبت بالمعتاد.`, `${clock.assumed.length} missing numbers were taken as usual ones.`)}`}
      </small>
    </div>
  );
}
export function Total({ day }: { day: Day }) {
  const lab = useLabStore();
  const t = lab.t;
  const clock = lab.clock(day);
  useLab((s) => s.settings);
  const limit = lab.limit(day);
  if (!clock.total[1]) return null;
  return (
    <Pop
      label={t('وقت التمرينة', 'Session time')}
      align="end"
      trigger={
        <button
          type="button"
          className="ec-total"
          data-over={
            limit && (limit.fits === 'no' || limit.fits === 'unlikely')
              ? ''
              : undefined
          }
        >
          <b>{minutes(clock.total[1])}</b> <small>{t('دقيقة', 'min')}</small>
          <em dir="ltr">{span(clock.total)}</em>
        </button>
      }
    >
      <TimeParts clock={clock} />
    </Pop>
  );
}
export function Stepper({
  value,
  onValue,
  min = 0,
  max,
  step = 1,
  label,
  say = String,
}: {
  value: number;
  onValue: (n: number) => void;
  min?: number;
  max: number;
  step?: number;
  label: string;
  say?: (n: number) => string;
}) {
  return (
    <span className="ec-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="−"
        disabled={value <= min}
        onClick={() => onValue(Math.max(min, value - step))}
      >
        −
      </button>
      <b dir="ltr">{say(value)}</b>
      <button
        type="button"
        aria-label="+"
        disabled={value >= max}
        onClick={() => onValue(Math.min(max, value + step))}
      >
        +
      </button>
    </span>
  );
}

/** One number for the whole day, from the column's own name. */
function Column({ field, day }: { field: Field; day: Day }) {
  const lab = useLabStore();
  const t = lab.t;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const ids = useMemo(() => new Set(day.items.map((i) => i.id)), [day]);
  const read = text.trim() ? readCell(field, text, false) : undefined;
  const name = fieldName(lab, field);
  const usual: Record<string, string[]> = {
    sets: ['2', '3', '4'],
    reps: ['6-8', '8-12', '12-15'],
    rir: ['0', '1', '2', '2·1·0'],
    rest: ['1:00', '1:30', '2:00', '3:00'],
  };
  const show = (v: string) => {
    const r = readCell(field, v, false);
    if (r && r.value !== null)
      lab.preview(setField(lab.get().program, ids, field, r.value), 'column');
    else lab.preview(null, 'column');
  };
  const apply = (v: string) => {
    const r = readCell(field, v, false);
    if (!r || r.value === null) return;
    lab.edit((p) => setField(p, ids, field, r.value), {
      label: 'column',
      say: t(`${name} ${v} لكل اليوم`, `${v} ${name} for the whole day`),
    });
    setOpen(false);
  };
  return (
    <Pop
      label={name}
      align="center"
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setText('');
        if (!o) lab.preview(null, 'column');
      }}
      trigger={
        <button type="button" className="ec-col" data-col={field}>
          {name}
        </button>
      }
    >
      <div className="ec-all">
        <label>
          {t(
            `${name} لكل اليوم`,
            `${name[0]!.toUpperCase()}${name.slice(1)} for the whole day`,
          )}
          <input
            value={text}
            dir="ltr"
            autoComplete="off"
            placeholder={usual[field]![1]}
            onChange={(e) => {
              setText(e.target.value);
              show(e.target.value);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' && read) {
                e.preventDefault();
                apply(text);
              }
              if (e.key === 'Escape') setOpen(false);
            }}
          />
        </label>
        <div>
          {usual[field]!.map((v) => (
            <button
              key={v}
              type="button"
              dir="ltr"
              onPointerEnter={() => show(v)}
              onFocus={() => show(v)}
              onPointerLeave={() => lab.preview(null, 'column')}
              onClick={() => apply(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
    </Pop>
  );
}

/** Where the client's time runs out among the rows. */
function Band({ day }: { day: Day }) {
  const mark = useRef<HTMLLIElement>(null);
  const lab = useLabStore();
  const [box, setBox] = useState<{
    top: number;
    height: number;
    end: boolean;
  } | null>(null);
  const clock = lab.clock(day);
  const { client } = lab.get();
  const limit = client.minutes ? limitIn(clock, client.minutes) : null;
  const key = limit
    ? limit.at.map((n) => (n === null ? 'x' : n.toFixed(3))).join()
    : '';
  useLayoutEffect(() => {
    const node = mark.current?.parentElement;
    if (!node || !limit || limit.at[2] === null) return setBox(null);
    const work = () => {
      const rows = [
        ...node.querySelectorAll<HTMLElement>(':scope > [data-row]'),
      ];
      const y = (n: number) => {
        const r = rows[Math.min(rows.length - 1, Math.floor(n))];
        return r ? r.offsetTop + r.offsetHeight * (n - Math.floor(n)) : 0;
      };
      const last = rows.at(-1);
      const end = last ? last.offsetTop + last.offsetHeight : 0;
      const top = y(limit.at[2]!),
        bottom = limit.at[1] == null ? end : y(limit.at[1]);
      setBox((b) =>
        b &&
        Math.abs(b.top - top) < 0.5 &&
        Math.abs(b.height - (bottom - top)) < 0.5
          ? b
          : {
              top,
              height: Math.max(12, bottom - top),
              end: limit.at[1] === null,
            },
      );
    };
    /* The first answer comes with the first layout, so nothing is measured twice. */
    const watch = new ResizeObserver(work);
    watch.observe(node);
    for (const r of node.children) watch.observe(r);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when the answer changed
  }, [key, day.items.length]);
  if (!box) return <li ref={mark} hidden />;
  return (
    <li
      ref={mark}
      className="ec-band"
      data-end={box.end ? '' : undefined}
      aria-hidden
      style={{ transform: `translateY(${box.top}px)`, height: box.height }}
    />
  );
}

export function groupsOf(
  items: Item[],
): ('first' | 'mid' | 'last' | undefined)[] {
  return items.map((i, n) => {
    if (!i.group) return undefined;
    const up = items[n - 1]?.group === i.group,
      down = items[n + 1]?.group === i.group;
    return up && down ? 'mid' : up ? 'last' : down ? 'first' : undefined;
  });
}
/** How many sets of the same main muscle come earlier that day. */
export function earlier(items: Item[]): number[] {
  const seen: Record<string, number> = {};
  return items.map((i) => {
    const m = exercise(i.ex).primary;
    const n = seen[m] ?? 0;
    seen[m] = n + working(i);
    return n;
  });
}

function Chosen({ day }: { day: Day }) {
  const lab = useLabStore();
  const t = lab.t;
  const picked = useLab((s) => s.picked);
  const { locale, program } = lab.get();
  const [text, setText] = useState<Partial<Record<Field, string>>>({});
  useEffect(() => setText({}), [picked]);
  if (!picked.size) return null;
  /* With every day on the sheet they may come from more than one. */
  const items = program.days
    .flatMap((d) => d.items)
    .filter((i) => picked.has(i.id));
  const common = (f: Field) => {
    const v = items.map((i) =>
      f === 'sets'
        ? String(working(i))
        : f === 'reps'
          ? rangeText(i.seconds ?? i.reps)
          : f === 'rir'
            ? rirText(rirOf(i))
            : i.rest === null
              ? ''
              : restText(i.rest),
    );
    return v.every((x) => x === v[0]) ? (v[0] ?? '') : '';
  };
  const grouped =
    items.length > 1 &&
    items.every((i) => i.group && i.group === items[0]!.group);
  return (
    <div
      className="ec-chosen"
      role="toolbar"
      aria-label={t('اللي اخترتهم', 'Chosen exercises')}
    >
      <b>{exercises(picked.size, locale)}</b>
      {FIELDS.map((f) => (
        <label key={f}>
          {fieldName(lab, f)}
          <input
            dir="ltr"
            value={text[f] ?? common(f)}
            placeholder={t('مختلف', 'mixed')}
            autoComplete="off"
            max={REST_MAX}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const v = e.target.value;
              setText({ ...text, [f]: v });
              const r = v.trim() ? readCell(f, v, false) : undefined;
              if (r && r.value !== null)
                lab.preview(
                  setField(lab.get().program, picked, f, r.value),
                  'chosen',
                );
              else lab.preview(null, 'chosen');
            }}
            onBlur={(e) => {
              const v = text[f];
              const r = v?.trim() ? readCell(f, v, false) : undefined;
              if (r && r.value !== null)
                lab.edit((p) => setField(p, picked, f, r.value), {
                  label: 'chosen',
                });
              else lab.preview(null, 'chosen');
              setText({});
              void e;
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setText({});
                lab.preview(null, 'chosen');
                (e.target as HTMLElement).blur();
              }
            }}
          />
        </label>
      ))}
      <span className="ec-chosen-do">
        <Menu
          label={t('أرقام جاهزة', 'Number sets')}
          align="center"
          trigger={
            <button type="button" className="ec-text">
              {t('أرقام جاهزة', 'Number sets')}
            </button>
          }
          entries={presetEntries(lab, picked)}
        />
        <Menu
          label={t('انقلهم', 'Move')}
          align="center"
          trigger={
            <button type="button" className="ec-text">
              {t('انقلهم', 'Move')}
            </button>
          }
          entries={program.days
            .filter((d) => d.kind === 'session' && d.id !== day.id)
            .map((d) => ({
              label: dayName(lab, d),
              run: () => void moveTo(lab, picked, d),
            }))}
        />
        {picked.size > 1 && (
          <Icon
            label={
              grouped
                ? t('فك السوبرسيت', 'Undo superset')
                : t('سوبرسيت', 'Superset')
            }
            cmd="together"
            side="top"
            aria-pressed={grouped}
            onClick={() => together(lab, picked)}
          >
            <Link2 size={17} aria-hidden />
          </Icon>
        )}
        <Icon
          label={t('كررهم', 'Duplicate')}
          cmd="duplicate"
          side="top"
          onClick={() => duplicate(lab, picked)}
        >
          <Copy size={17} aria-hidden />
        </Icon>
        <Icon
          label={t('شيلهم', 'Remove')}
          cmd="remove"
          side="top"
          onClick={() => remove(lab, picked)}
        >
          <Trash2 size={17} aria-hidden />
        </Icon>
        <Icon
          label={t('سيبهم', 'Clear')}
          keys="Esc"
          side="top"
          onClick={() => dropPicks(lab)}
        >
          <X size={17} aria-hidden />
        </Icon>
      </span>
    </div>
  );
}

/** What can be done with a day as a whole. */
function DayMenu({ day, onNote }: { day: Day; onNote: () => void }) {
  const lab = useLabStore();
  const t = lab.t;
  return (
    <Menu
      label={t('اختيارات اليوم', 'Day options')}
      trigger={
        <button
          type="button"
          className="ec-icon"
          aria-label={t('اختيارات اليوم', 'Day options')}
        >
          <Ellipsis size={18} aria-hidden />
        </button>
      }
      entries={[
        {
          label: t('انسخه كنص', 'Copy as text'),
          cmd: 'copy',
          icon: <ClipboardCopy size={16} />,
          run: () => void copyDayText(lab, day),
          off: !day.items.length,
        },
        {
          label: t('كرر اليوم', 'Duplicate day'),
          icon: <Copy size={16} />,
          run: () => doubleDay(lab, day),
        },
        {
          label: t('ملحوظة لليوم', 'Day note'),
          icon: <NotebookPen size={16} />,
          run: onNote,
        },
        {
          label:
            day.kind === 'rest'
              ? t('خليه يوم تمرين', 'Make it a training day')
              : t('خليه يوم راحة', 'Make it a rest day'),
          icon: day.kind === 'rest' ? <Sun size={16} /> : <Moon size={16} />,
          run: () => turnDay(lab, day),
        },
        'line',
        {
          label: t('شيل اليوم', 'Remove day'),
          icon: <Trash2 size={16} />,
          danger: true,
          run: () => dropDay(lab, day),
        },
      ]}
    />
  );
}
function DayNote({
  day,
  open,
  onDone,
}: {
  day: Day;
  open: boolean;
  onDone: () => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  if (!open && !day.note) return null;
  return (
    <textarea
      className="ec-day-note"
      rows={1}
      dir="auto"
      defaultValue={day.note}
      key={day.id + day.note}
      autoFocus={open && !day.note}
      placeholder={t('حاجة تخص اليوم كله', 'Something about the whole day')}
      aria-label={t('ملحوظة اليوم', 'Day note')}
      onBlur={(e) => {
        onDone();
        const v = e.target.value.trim();
        if (v !== day.note)
          lab.edit((p) => patchDay(p, day.id, { note: v }), {
            label: 'day-note',
          });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}

/** The exercises of one day, with the client's time beside them. */
function Rows({
  day,
  base,
  previewing,
}: {
  day: Day;
  base: Day;
  previewing: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  useLab((s) => s.settings);
  const { client } = lab.get();
  const starts = lab.clock(day).starts,
    limit = lab.limit(day);
  /* After which exercise the client's time is gone, said once, under it. */
  const cut =
    !limit || limit.at[2] === null || !day.items.length
      ? null
      : limit.at[1] === null
        ? {
            row: day.items.length - 1,
            text: t(
              `لو أبطأ، الـ ${client.minutes} دقيقة بتخلص هنا`,
              `At a slow pace the ${client.minutes} minutes end here`,
            ),
          }
        : {
            row: Math.min(day.items.length - 1, Math.floor(limit.at[1]!)),
            text: t(
              `الـ ${client.minutes} دقيقة بتخلص هنا`,
              `The ${client.minutes} minutes end here`,
            ),
          };
  const groups = useMemo(() => groupsOf(day.items), [day]),
    before = useMemo(() => earlier(day.items), [day]);
  return (
    <ol className="ec-rows">
      {day.items.map((item, i) => (
        <Row
          key={item.id}
          item={item}
          was={
            previewing
              ? (base.items.find((x) => x.id === item.id) ?? null)
              : undefined
          }
          start={starts.get(item.id)?.[1] ?? 0}
          before={before[i]!}
          group={groups[i]}
          cut={cut?.row === i ? cut.text : undefined}
          soft={limit?.fits === 'likely'}
        />
      ))}
      <Band key={day.id} day={day} />
    </ol>
  );
}

/** How the sheet is looked at. It never changes the plan. */
function Views() {
  const lab = useLabStore();
  const t = lab.t;
  const dense = useLab((s) => s.dense),
    all = useLab((s) => s.all),
    focus = useLab((s) => s.focus !== null);
  const many = useLab((s) => s.program.days.length > 1);
  return (
    <span className="ec-views">
      {many && (
        <Icon
          label={
            all
              ? t('يوم واحد', 'One day')
              : t('كل الأيام ورا بعض', 'All days, one after the other')
          }
          cmd="all"
          aria-pressed={all}
          onClick={() => showAll(lab)}
        >
          <StretchHorizontal size={17} aria-hidden />
        </Icon>
      )}
      <Icon
        label={t('مختصر: الاسم والأرقام بس', 'Compact: names and numbers only')}
        cmd="dense"
        className="ec-icon ec-dense-do"
        aria-pressed={dense}
        onClick={() => showDense(lab)}
      >
        {dense ? (
          <Rows2 size={17} aria-hidden />
        ) : (
          <Rows4 size={17} aria-hidden />
        )}
        <span aria-hidden>{t('مختصر', 'Compact')}</span>
      </Icon>
      <Icon
        label={
          focus
            ? t('اخرج من التركيز', 'Leave focus')
            : t('وضع التركيز', 'Focus mode')
        }
        cmd="focus"
        aria-pressed={focus}
        onClick={() => focusPage(lab)}
      >
        <Focus size={17} aria-hidden />
      </Icon>
      <Icon
        label={t(
          'اطوي المحرر والأسبوع يكبر',
          'Fold the editor and give its room to the week',
        )}
        cmd="week"
        onClick={() => foldPage(lab, true)}
      >
        <FoldHorizontal size={17} aria-hidden />
      </Icon>
    </span>
  );
}

const TALL = 40,
  LOW = 28,
  WRITE = 82;
/** Compact fills the sheet with the whole day: the rows are as tall as the room allows, and no taller than they need. */
function useFit(on: boolean, rows: number) {
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = page.current,
      room = node?.querySelector<HTMLElement>('.ec-scroll');
    if (!node || !room || !on || !rows) return;
    const fit = () =>
      node.style.setProperty(
        '--ec-fit',
        `${Math.min(TALL, Math.max(LOW, Math.floor((room.clientHeight - WRITE) / rows)))}px`,
      );
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(room);
    return () => watch.disconnect();
  }, [on, rows]);
  return page;
}

/** One day among all of them. */
function DayIn({
  day,
  base,
  previewing,
  index,
}: {
  day: Day;
  base: Day;
  previewing: boolean;
  index: number;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const { locale } = lab.get();
  const box = useRef<HTMLElement>(null);
  const here = useLab((s) => s.dayId === day.id),
    paste = useLab((s) => s.paste);
  const sought = useLab((s) => (s.seek?.id === day.id ? s.seek.at : 0));
  const [note, setNote] = useState(false);
  useEffect(() => {
    if (sought)
      box.current?.scrollIntoView({
        block: 'start',
        behavior: reduced() ? 'auto' : 'smooth',
      });
  }, [sought]);
  const n = day.items.reduce((a, i) => a + working(i), 0);
  /* Working in a day makes it the open one. Nothing moves for that. The button that opens the writing line does it
     itself: taken away under the pointer it would never be pressed. */
  const take = (e: React.SyntheticEvent) => {
    if (
      lab.get().dayId !== day.id &&
      !(e.target as HTMLElement).closest('.ec-day-blank')
    )
      lab.set({ dayId: day.id, last: null });
  };
  return (
    <section
      ref={box}
      className="ec-dayin"
      data-kind={day.kind}
      data-drop-day={day.id}
      data-on={here ? '' : undefined}
      aria-label={dayName(lab, day)}
      onPointerDownCapture={take}
      onFocusCapture={take}
    >
      <header className="ec-head">
        <i dir="ltr" aria-hidden>
          {index + 1}
        </i>
        {day.kind === 'rest' ? (
          <h2>{t('راحة', 'Rest')}</h2>
        ) : (
          <DayTitle day={base} />
        )}
        {day.items.length > 0 && (
          <p>
            {exercises(day.items.length, locale)}
            {locale === 'ar' ? '، ' : ', '}
            {sets(n, locale)}
          </p>
        )}
        <span className="ec-gap" />
        {day.kind === 'session' && <Total day={day} />}
        <DayMenu day={base} onNote={() => setNote(true)} />
      </header>
      <DayNote day={base} open={note} onDone={() => setNote(false)} />
      {day.kind === 'session' && (
        <>
          <Rows day={day} base={base} previewing={previewing} />
          {here && paste ? (
            <PasteDraft key={paste.at} day={base} />
          ) : here ? (
            <WritingLine day={base} />
          ) : (
            <button
              type="button"
              className="ec-day-blank"
              onClick={() =>
                lab.set({ dayId: day.id, ask: { text: '', at: Date.now() } })
              }
            >
              <Plus size={15} aria-hidden />
              {t('تمرين', 'Exercise')}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export function SessionPage() {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const dayId = useLab((s) => s.dayId),
    dense = useLab((s) => s.dense),
    all = useLab((s) => s.all) && shown.days.length > 1;
  const previewing = useLab((s) => s.preview !== null);
  const paste = useLab((s) => s.paste);
  const { locale } = lab.get();
  useLab((s) => s.settings);
  const day = shown.days.find((d) => d.id === dayId) ?? null;
  const real = (id: string | null) =>
    previewing
      ? (lab.get().program.days.find((d) => d.id === id) ?? null)
      : (shown.days.find((d) => d.id === id) ?? null);
  const base = real(dayId);
  const [noteOpen, setNoteOpen] = useState(false);
  useEffect(() => setNoteOpen(false), [dayId]);
  /* A long plan shows the week that is open: nobody reads thirty days in one go. */
  const [from, to] = all ? slice(shown.days, dayId) : [0, 0];
  const page = useFit(dense, all ? 0 : (day?.items.length ?? 0));
  const cols = (
    <div className="ec-cols">
      <div>
        <span />
        <span />
        {FIELDS.map((f) =>
          day && base && !all ? (
            <Column key={f} field={f} day={base} />
          ) : (
            <span key={f} className="ec-col" data-col={f}>
              {fieldName(lab, f)}
            </span>
          ),
        )}
        <span />
      </div>
    </div>
  );
  if (all) {
    const list = shown.days.slice(from, to),
      items = list.flatMap((d) => d.items);
    return (
      <section
        ref={page}
        className="ec-page"
        data-all=""
        data-dense={dense ? '' : undefined}
        aria-label={t('كل الأيام', 'All days')}
      >
        <header className="ec-head">
          <h2>
            {shown.days.length > 10
              ? t(`أسبوع ${from / 7 + 1}`, `Week ${from / 7 + 1}`)
              : t('كل الأيام', 'All days')}
          </h2>
          <p>
            {exercises(items.length, locale)}
            {locale === 'ar' ? '، ' : ', '}
            {sets(
              items.reduce((a, i) => a + working(i), 0),
              locale,
            )}
          </p>
          <span className="ec-gap" />
          <Views />
        </header>
        {items.length > 0 && cols}
        <div className="ec-scroll" data-scroll="" data-sheet="">
          {list.map((d, i) => {
            const b = real(d.id) ?? d;
            return (
              <DayIn
                key={d.id}
                day={d}
                base={b}
                previewing={previewing}
                index={from + i}
              />
            );
          })}
        </div>
        {day && <Chosen day={day} />}
      </section>
    );
  }
  if (!day || !base)
    return (
      <section
        className="ec-page"
        data-none=""
        aria-label={t('التمرينة', 'Session')}
      />
    );
  const n = day.items.reduce((a, i) => a + working(i), 0);
  return (
    <section
      ref={page}
      className="ec-page"
      aria-label={dayName(lab, day)}
      data-kind={day.kind}
      data-dense={dense ? '' : undefined}
    >
      <header className="ec-head">
        {day.kind === 'rest' ? (
          <h2>{t('راحة', 'Rest')}</h2>
        ) : (
          <DayTitle day={base} />
        )}
        {day.kind === 'session' && day.items.length > 0 && (
          <p>
            {exercises(day.items.length, locale)}
            {locale === 'ar' ? '، ' : ', '}
            {sets(n, locale)}
          </p>
        )}
        <span className="ec-gap" />
        <Total day={day} />
        <Views />
        <DayMenu day={base} onNote={() => setNoteOpen(true)} />
      </header>
      <DayNote day={base} open={noteOpen} onDone={() => setNoteOpen(false)} />
      {day.kind === 'rest' ? (
        <div className="ec-rest-day">
          <p>{t('مفيش تمرين في اليوم ده.', 'No training on this day.')}</p>
          <button
            type="button"
            className="ec-text"
            onClick={() => turnDay(lab, base)}
          >
            {t('خليه يوم تمرين', 'Make it a training day')}
          </button>
        </div>
      ) : (
        <>
          {day.items.length > 0 && cols}
          <div
            className="ec-scroll"
            data-scroll=""
            data-drop-day={day.id}
            data-sheet=""
          >
            <Rows day={day} base={base} previewing={previewing} />
            {paste ? (
              <PasteDraft key={paste.at} day={base} />
            ) : (
              <WritingLine day={base} />
            )}
          </div>
        </>
      )}
      {day.kind === 'session' && <Chosen day={base} />}
    </section>
  );
}
export { newDay };
