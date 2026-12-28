'use client';

/* The whole week, always in sight. Narrow, it is names and set marks, and the open day is only a heading because its lines
   are on the sheet. Pulled wider it says more, a step at a time: the numbers, then the shapes, then the days side by side
   with every number ready to be changed. */
import { Maximize2, Moon, NotebookPen, Plus } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  rirOf,
  working,
  type Day,
  type Item,
} from '../../lib/workout-lab/types';
import { dayName, newDay, openDay, shiftDay } from './actions';
import { dragDay, dragItems } from './drag';
import { RepsGlyph, RestGlyph, RirGlyph } from './Glyphs';
import { foldPage } from './keys';
import { Marks } from './Marks';
import { Num } from './Num';
import { capture } from './motion';
import { DayTitle, earlier } from './Session';
import { exercise, useLab, useLabStore, useShown } from './store';
import { Icon, Menu } from './ui';
import { whose } from './whose';
import { exercises, minutes, rangeText, restText, rirShort } from './words';
import { WritingLine } from './Write';

export type WeekMode = 'marks' | 'numbers' | 'shapes' | 'board';
/** How much the week says at this width. */
export const modeAt = (width: number): WeekMode =>
  width >= 580
    ? 'board'
    : width >= 470
      ? 'shapes'
      : width >= 350
        ? 'numbers'
        : 'marks';

const Line = memo(function Line({
  item,
  before,
  day,
  mode,
  still,
}: {
  item: Item;
  before: number;
  day: Day;
  mode: WeekMode;
  /** Its row is on the sheet too, so this one stays where it is. */ still: boolean;
}) {
  const lab = useLabStore();
  const e = exercise(item.ex);
  const was = useLab((s) => {
    if (!s.preview) return undefined;
    const o = lab.itemOf(item.id);
    return o && o !== item ? working(o) : undefined;
  });
  const n = working(item),
    range = item.seconds ?? item.reps,
    shapes = mode === 'shapes';
  return (
    <li
      className="ec-line"
      data-kind-fly="line"
      data-line={item.id}
      data-row={item.id}
      data-fly={still ? undefined : `i:${item.id}`}
      data-main={e.primary}
      data-help={e.secondary.join(' ')}
      onPointerDown={(ev) =>
        dragItems(ev, lab, new Set([item.id]), () => {
          openDay(lab, day.id);
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(
                `.ec-page [data-cell="${item.id}:sets"]`,
              )
              ?.focus(),
          );
        })
      }
      onPointerEnter={() => {
        if (!document.documentElement.dataset.ecDrag)
          lab.light({ items: new Set([item.id]) });
      }}
      onPointerLeave={() => lab.light(null)}
    >
      <span dir="auto" data-fly-name="">
        {e[lab.get().locale]}
      </span>
      <Marks
        work={n}
        was={was}
        before={before}
        size="line"
        max={mode === 'marks' ? 84 : 34}
      />
      {mode !== 'marks' && (
        <>
          <b dir="ltr">{n || '–'}</b>
          <i>
            {shapes && (
              <RepsGlyph range={range} timed={Boolean(item.seconds)} w={34} />
            )}
            <b dir="ltr">
              {rangeText(range) || '–'}
              {item.seconds && <small>{lab.t('ث', 's')}</small>}
            </b>
          </i>
          <i>
            {shapes && <RirGlyph rir={rirOf(item)} />}
            <b dir="ltr">{rirShort(rirOf(item)) || '–'}</b>
          </i>
          <i>
            {shapes && <RestGlyph rest={item.rest} />}
            <b dir="ltr">{item.rest === null ? '–' : restText(item.rest)}</b>
          </i>
        </>
      )}
    </li>
  );
});

const DayBlock = memo(function DayBlock({
  day,
  index,
  mode,
}: {
  day: Day;
  index: number;
  mode: WeekMode;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const open = useLab((s) => s.dayId === day.id),
    all = useLab((s) => s.all);
  const lit = useLab((s) => s.lit?.day === index);
  useLab((s) => s.settings);
  const clock = lab.clock(day);
  const limit = lab.limit(day);
  const before = earlier(day.items);
  const name = dayName(lab, day);
  const over = limit && (limit.fits === 'no' || limit.fits === 'unlikely');
  /* On the sheet already: only its name is needed here, unless the week was asked for its numbers. */
  const onSheet = open || all,
    listed = mode !== 'marks' || !onSheet;
  return (
    <li
      className="ec-day"
      data-day={day.id}
      data-kind={day.kind}
      data-on={open ? '' : undefined}
      data-lit={lit ? '' : undefined}
      data-drop-day={day.id}
      data-drop-end=""
      data-fly={`d:${day.id}`}
    >
      <button
        type="button"
        className="ec-day-head"
        aria-current={open || undefined}
        onPointerDown={(e) =>
          dragDay(e, lab, day.id, () => openDay(lab, day.id))
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openDay(lab, day.id, true);
          } else if (
            e.altKey &&
            (e.key === 'ArrowUp' || e.key === 'ArrowDown')
          ) {
            e.preventDefault();
            e.stopPropagation();
            shiftDay(lab, day.id, index + (e.key === 'ArrowUp' ? -1 : 1));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const list = [
              ...document.querySelectorAll<HTMLElement>('.ec-day-head'),
            ];
            list[
              list.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)
            ]?.focus();
          }
        }}
      >
        <i dir="ltr">
          <span className="sr-only">{t('يوم ', 'Day ')}</span>
          {index + 1}
        </i>
        {day.kind === 'rest' ? (
          <span>{t('راحة', 'Rest')}</span>
        ) : (
          <b dir="auto">{name}</b>
        )}
        {day.kind === 'session' && clock.total[1] > 0 && (
          <small data-over={over ? '' : undefined} dir="ltr">
            {minutes(clock.total[1])}
            <em>{t('د', 'm')}</em>
          </small>
        )}
        {day.items.length > 0 && (
          <span className="sr-only">
            {exercises(day.items.length, lab.get().locale)}
          </span>
        )}
      </button>
      {listed && day.items.length > 0 && (
        <ul>
          {day.items.map((i, k) => (
            <Line
              key={i.id}
              item={i}
              before={before[k]!}
              day={day}
              mode={mode}
              still={onSheet}
            />
          ))}
        </ul>
      )}
      {!onSheet && day.kind === 'session' && !day.items.length && (
        <button
          type="button"
          className="ec-day-blank"
          onClick={() => openDay(lab, day.id)}
        >
          {t('لسه فاضي', 'Empty so far')}
        </button>
      )}
    </li>
  );
});

export function AddDay({ label }: { label?: boolean }) {
  const lab = useLabStore();
  const t = lab.t;
  return (
    <Menu
      label={t('زوّد يوم', 'Add a day')}
      align="start"
      trigger={
        <button type="button" className="ec-add-day">
          <Plus size={15} aria-hidden />
          {label === false ? (
            <span className="sr-only">{t('زوّد يوم', 'Add a day')}</span>
          ) : (
            t('زوّد يوم', 'Add a day')
          )}
        </button>
      }
      entries={[
        {
          label: t('يوم تمرين', 'Training day'),
          icon: <Plus size={16} />,
          run: () => newDay(lab, 'session'),
        },
        {
          label: t('يوم راحة', 'Rest day'),
          icon: <Moon size={16} />,
          run: () => newDay(lab, 'rest'),
        },
      ]}
    />
  );
}

/** What the coach wants said about all of it. It goes to the client with the plan, above the days. */
export function PlanNote({ open: always }: { open?: boolean }) {
  const lab = useLabStore();
  const note = useLab((s) => s.program.note);
  const label = whose(lab).note;
  const [open, setOpen] = useState(false);
  if (!note && !open && !always)
    return (
      <button
        type="button"
        className="ec-add-day ec-plan-note-add"
        onClick={() => setOpen(true)}
      >
        <NotebookPen size={15} aria-hidden />
        {label}
      </button>
    );
  return (
    <textarea
      key={note}
      className="ec-plan-note"
      rows={always ? 2 : 1}
      dir="auto"
      maxLength={4000}
      defaultValue={note}
      autoFocus={open && !note}
      placeholder={lab.t(
        'مثلًا: زوّد الوزن لما تقفل كل العدّات',
        'For example: add weight once you reach every rep',
      )}
      aria-label={label}
      onBlur={(e) => {
        setOpen(false);
        const v = e.target.value.trim();
        if (v !== note)
          lab.edit((p) => ({ ...p, note: v }), { label: 'plan-note' });
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.blur();
      }}
    />
  );
}

/** What the columns are, once, with the shape that stands for each. */
export function Legend({ mode }: { mode: WeekMode }) {
  const lab = useLabStore();
  const t = lab.t;
  if (mode === 'marks') return null;
  const shapes = mode !== 'numbers';
  return (
    <p className="ec-legend" data-mode={mode} aria-hidden>
      <span />
      <i>
        <Marks work={3} size="line" />
        {t('مجموعات', 'sets')}
      </i>
      <i>
        {shapes && <RepsGlyph range={{ min: 8, max: 12 }} w={26} />}
        {t('عدّات', 'reps')}
      </i>
      <i>{shapes && <RirGlyph rir={1} />}RIR</i>
      <i>
        {shapes && <RestGlyph rest={90} />}
        {t('راحة', 'rest')}
      </i>
    </p>
  );
}

export function WeekPanel({ mode = 'marks' }: { mode?: WeekMode }) {
  const lab = useLabStore();
  const shown = useShown();
  const { locale } = lab.get();
  const blocks: Day[][] = [];
  for (let i = 0; i < shown.days.length; i += 7)
    blocks.push(shown.days.slice(i, i + 7));
  const weeks = shown.days.length > 10;
  return (
    <nav
      className="ec-week"
      data-mode={mode}
      data-full={mode === 'marks' ? undefined : ''}
      data-long={weeks ? '' : undefined}
      aria-label={lab.t('أيام الخطة', 'Days of the plan')}
      data-scroll=""
    >
      {blocks.map((days, b) => (
        <div key={b}>
          {blocks.length > 1 && (
            <h3>{lab.t(`أسبوع ${b + 1}`, `Week ${b + 1}`)}</h3>
          )}
          <ol>
            {days.map((d, i) => (
              <DayBlock key={d.id} day={d} index={b * 7 + i} mode={mode} />
            ))}
          </ol>
        </div>
      ))}
      <AddDay />
      <PlanNote />
      <span hidden>{locale}</span>
    </nav>
  );
}

/* ---- side by side ---- */
const BoardRow = memo(function BoardRow({
  item,
  before,
  day,
}: {
  item: Item;
  before: number;
  day: Day;
}) {
  const lab = useLabStore();
  return (
    <li
      className="ec-brow"
      data-kind-fly="brow"
      data-row={item.id}
      data-fly={`i:${item.id}`}
      data-fly-new=""
      onPointerEnter={() => {
        if (
          !document.documentElement.dataset.ecDrag &&
          !document.documentElement.dataset.ecPull
        )
          lab.light({ items: new Set([item.id]) });
      }}
      onPointerLeave={() => lab.light(null)}
    >
      <button
        type="button"
        className="ec-bname"
        data-fly-name=""
        dir="auto"
        onPointerDown={(e) =>
          dragItems(e, lab, new Set([item.id]), () => {
            capture();
            lab.set({ dayId: day.id, replacing: item.id });
            lab.layout({ wide: null });
          })
        }
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          lab.set({ dayId: day.id, replacing: item.id });
          lab.layout({ wide: null });
        }}
      >
        {exercise(item.ex)[lab.get().locale]}
      </button>
      <span>
        <Marks work={working(item)} before={before} size="line" max={44} />
        <Num item={item} field="sets" compact />
      </span>
      <span>
        <RepsGlyph
          range={item.seconds ?? item.reps}
          timed={Boolean(item.seconds)}
          w={32}
        />
        <Num item={item} field="reps" compact />
      </span>
      <span>
        <RirGlyph rir={rirOf(item)} />
        <Num item={item} field="rir" compact />
      </span>
      <span>
        <RestGlyph rest={item.rest} />
        <Num item={item} field="rest" compact />
      </span>
    </li>
  );
});

function BoardDay({ day, index }: { day: Day; index: number }) {
  const lab = useLabStore();
  const t = lab.t;
  const open = useLab((s) => s.dayId === day.id);
  useLab((s) => s.settings);
  /* The button that opens the writing line does this itself: taken away under the pointer it would never be pressed. */
  const take = (e: React.SyntheticEvent) => {
    if (
      lab.get().dayId !== day.id &&
      !(e.target as HTMLElement).closest('.ec-day-blank')
    )
      lab.set({ dayId: day.id });
  };
  const number = (
    <button
      type="button"
      className="ec-bnum"
      onPointerDown={(e) => dragDay(e, lab, day.id, () => undefined)}
      aria-label={t(
        `يوم ${index + 1}. اسحبه عشان ترتّب`,
        `Day ${index + 1}. Drag to reorder`,
      )}
      onKeyDown={(e) => {
        if (!e.altKey || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const back =
          e.key === 'ArrowUp' ||
          e.key === (lab.get().locale === 'ar' ? 'ArrowRight' : 'ArrowLeft');
        shiftDay(lab, day.id, index + (back ? -1 : 1));
      }}
    >
      {index + 1}
    </button>
  );
  if (day.kind === 'rest')
    return (
      <div
        className="ec-brest"
        data-kind-fly="card"
        data-day={day.id}
        data-drop-day={day.id}
        data-fly={`d:${day.id}`}
      >
        {number}
        <span>{t('راحة', 'Rest')}</span>
      </div>
    );
  const clock = lab.clock(day),
    limit = lab.limit(day),
    before = earlier(day.items);
  return (
    <div
      className="ec-bday"
      data-kind-fly="card"
      data-day={day.id}
      data-kind="session"
      data-on={open ? '' : undefined}
      data-drop-day={day.id}
      data-sheet=""
      data-fly={`d:${day.id}`}
      role="group"
      aria-label={dayName(lab, day)}
      onPointerDownCapture={take}
      onFocusCapture={take}
    >
      <header>
        {number}
        <DayTitle
          day={lab.get().program.days.find((d) => d.id === day.id) ?? day}
        />
        {clock.total[1] > 0 && (
          <small
            dir="ltr"
            data-over={
              limit && (limit.fits === 'no' || limit.fits === 'unlikely')
                ? ''
                : undefined
            }
          >
            {minutes(clock.total[1])}
            {t('د', 'm')}
          </small>
        )}
        <Icon
          label={t('افتحه في المحرر', 'Open in the editor')}
          onClick={() => {
            openDay(lab, day.id);
            foldPage(lab, false);
          }}
        >
          <Maximize2 size={14} aria-hidden />
        </Icon>
      </header>
      <ul>
        {day.items.map((item, k) => (
          <BoardRow key={item.id} item={item} before={before[k]!} day={day} />
        ))}
      </ul>
      {open ? (
        <WritingLine
          day={lab.get().program.days.find((d) => d.id === day.id) ?? day}
          phone
        />
      ) : (
        <button
          type="button"
          className="ec-day-blank"
          onClick={() =>
            lab.set({ dayId: day.id, ask: { text: '', at: Date.now() } })
          }
        >
          <Plus size={14} aria-hidden /> {t('تمرين', 'Exercise')}
        </button>
      )}
    </div>
  );
}

const NARROW = 252,
  ONE_LINE = 436,
  BETWEEN = 10;
/**
 * How many days stand beside each other. A card wide enough for one line an exercise is read like the sheet, so that is
 * taken when the week then fits the screen, or when it is the shorter of the two.
 */
export function columnsFor(
  width: number,
  height: number,
  days: readonly number[],
): number {
  const n = days.length;
  const plan = (least: number, row: number) => {
    const most = Math.max(
        1,
        Math.min(n, Math.floor((width + BETWEEN) / (least + BETWEEN))),
      ),
      lines = Math.ceil(n / most);
    let cols = most;
    /* As few as keep it just as short: the cards get the room. */
    while (cols > 1 && Math.ceil(n / (cols - 1)) === lines) cols--;
    let tall = 0;
    for (let i = 0; i < n; i += cols)
      tall += Math.max(...days.slice(i, i + cols)) * row + 88 + BETWEEN;
    return { cols, tall };
  };
  const two = plan(NARROW, 52);
  if (width < ONE_LINE) return two.cols;
  const one = plan(ONE_LINE, 33);
  return one.tall <= height || one.tall <= two.tall ? one.cols : two.cols;
}
export function Board({
  width,
}: {
  /** As wide as it is about to be, so its lines are there at once for what travels to them. */ width: number;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(() => ({
    w: width,
    h: (document.querySelector('.ec-desk')?.clientHeight ?? 700) - 44,
  }));
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const read = () =>
      setSize((s) =>
        s.w === node.clientWidth && s.h === node.clientHeight
          ? s
          : { w: node.clientWidth, h: node.clientHeight },
      );
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  /* A rest day needs a line, not a card: it stands under the day it follows. */
  const weeks: { first: number; cells: { day: Day; index: number }[][] }[] = [];
  const long = shown.days.length > 10;
  shown.days.forEach((day, index) => {
    if (!weeks.length || (long && index % 7 === 0))
      weeks.push({ first: index, cells: [] });
    const { cells } = weeks.at(-1)!,
      last = cells.at(-1);
    if (
      last &&
      (day.kind === 'rest' || last.every((c) => c.day.kind === 'rest'))
    )
      last.push({ day, index });
    else cells.push([{ day, index }]);
  });
  return (
    <div
      className="ec-board"
      ref={box}
      data-scroll=""
      role="group"
      aria-label={t('الأسبوع كله', 'The whole week')}
    >
      {size.w > 0 &&
        weeks.map((w) => (
          <div key={w.first}>
            {long && (
              <h3>
                {t(`أسبوع ${w.first / 7 + 1}`, `Week ${w.first / 7 + 1}`)}
              </h3>
            )}
            <ol
              style={{
                gridTemplateColumns: `repeat(${columnsFor(
                  size.w,
                  size.h,
                  w.cells.map((c) =>
                    Math.max(...c.map((d) => d.day.items.length)),
                  ),
                )}, minmax(0, 1fr))`,
              }}
            >
              {w.cells.map((cell) => (
                <li key={cell[0]!.day.id}>
                  {cell.map((c) => (
                    <BoardDay key={c.day.id} day={c.day} index={c.index} />
                  ))}
                </li>
              ))}
            </ol>
          </div>
        ))}
      <AddDay />
      <PlanNote />
    </div>
  );
}
