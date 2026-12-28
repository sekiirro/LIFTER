'use client';

/* The day: what it is made of, how far it is from its target, and the meals that make it. */
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  Dumbbell,
  Eraser,
  Pencil,
  Plus,
  SquareDashed,
  StickyNote,
  Trash2,
  Scaling,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { onTarget } from '../../../../lib/nutrition-lab/balance';
import { foodKey } from '../../../../lib/nutrition-lab/foods';
import {
  clearDay,
  duplicateDay,
  MAX_DAYS,
  moveDay,
  removeDay,
  renameDay,
  setDayNote,
  setPlanNote,
  setTargets,
  toCycle,
  type DayView,
  type LabMeal,
  type Targets,
} from '../../../../lib/nutrition-lab/ops';
import {
  showGrams,
  showKcal,
  shownKcalDifference,
  toMacros,
} from '../../../../lib/nutrition-lab/totals';
import { command, count, countMeals, goToMeal, showCard } from './commands';
import { BalanceGo, ComingWay } from './Decide';
import { startDrag } from './drag';
import { MacroBar, macroShares, MACROS, SplitBar, unitName } from './foods-ui';
import { FoldButton } from './Panels';
import { Roll, Scrub, useThumb } from './kit';
import { handover, travel } from './move';
import { DayRing, Ring, type MacroKey } from './Ring';
import { mealMenu, useDay, useDays } from './Sheet';
import {
  useIsTemplate,
  asks,
  nameOf,
  newId,
  hasKinds,
  useLab,
  useLabStore,
  useT,
  type Lab,
} from './store';
import {
  IconButton,
  Menu,
  NoteField,
  RightClick,
  Segmented,
  Sky,
  skyOf,
  type MenuItem,
} from './ui';

const NOTHING = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const positive = (value: string | undefined) =>
  value !== undefined && Number(value) > 0 ? Number(value) : null;

/** Several days can share one type, so a day is named by its type and its turn within it. */
export const dayKey = (list: DayView[], i: number) =>
  `${list[i]!.typeId}:${list.slice(0, i).filter((day) => day.typeId === list[i]!.typeId).length}`;

/* ---- Days ------------------------------------------------------------------------------------------- */

export const openDay = (lab: Lab, list: DayView[], i: number) =>
  lab.set({
    day: i,
    mealId: list[i]?.meals[0]?.id ?? null,
    cursor: null,
    selected: new Set(),
    swap: null,
  });

const nameFor = (n: number) => ({ ar: `يوم ${n}`, en: `Day ${n}` });
/** "Day 4" when there are three, or the first number nobody uses yet. */
function freeName(list: DayView[]) {
  const used = new Set(list.map((day) => day.name?.ar));
  let n = list.length + 1;
  while (used.has(`يوم ${n}`)) n += 1;
  return nameFor(n);
}
export function addDay(
  lab: Lab,
  list: DayView[],
  from: number,
  full: boolean,
  /** Asked for from the end of the row, it goes to the end. Otherwise it follows the day it was asked from. */
  last = false,
) {
  const { t } = lab;
  const to = last ? list.length : from + 1;
  lab.edit(
    (doc) => {
      const made = duplicateDay(doc, from, freeName(list), nameFor(1), newId);
      const next = full ? made : clearDay(made, from + 1);
      return to === from + 1 ? next : moveDay(next, from + 1, to);
    },
    {
      label: full ? 'copy-day' : 'add-day',
      day: to,
      still: true,
      say: full
        ? t('يوم جديد بنفس الأكل.', 'A new day with the same food.')
        : t('يوم جديد فاضي.', 'A new empty day.'),
    },
  );
}

/** Everything that can be done to a day. Read by the right click, the chevron, and the phone. */
export function dayMenu(
  lab: Lab,
  list: DayView[],
  i: number,
  rename: () => void,
): MenuItem[] {
  const { t } = lab;
  const day = list[i]!;
  const only = list.length === 1;
  const foods = day.meals.reduce((sum, meal) => sum + meal.items.length, 0);
  const lost =
    day.meals.length > 0
      ? {
          label: t('أيوه، شيل اليوم', 'Yes, remove the day'),
          hint: t(
            `معاه ${countMeals(day.meals.length)}${foods ? ` و${count(foods)}` : ''}`,
            `With ${day.meals.length} meals and ${foods} foods`,
          ),
        }
      : undefined;
  return [
    ...(only
      ? []
      : [
          {
            id: 'rename',
            label: t('غيّر الاسم', 'Rename'),
            icon: <Pencil size={16} />,
            combo: 'F2',
            run: rename,
          },
        ]),
    {
      id: 'copy',
      label: t('كرر اليوم', 'Duplicate'),
      icon: <Copy size={16} />,
      disabled: list.length >= MAX_DAYS,
      run: () => addDay(lab, list, day.index, true),
    },
    {
      id: 'empty',
      label: t('يوم فاضي بعده', 'Empty day after it'),
      icon: <SquareDashed size={16} />,
      disabled: list.length >= MAX_DAYS,
      run: () => addDay(lab, list, day.index, false),
    },
    ...(only
      ? []
      : [
          { id: 'l1', line: true as const },
          {
            id: 'before',
            label: t('قدّمه', 'Move earlier'),
            icon: <ArrowLeft size={16} className="nx-mirror" />,
            disabled: i === 0,
            run: () =>
              lab.edit((doc) => moveDay(doc, day.index, i - 1), {
                label: 'move-day',
                day: i - 1,
                still: true,
              }),
          },
          {
            id: 'after',
            label: t('أخّره', 'Move later'),
            icon: <ArrowRight size={16} className="nx-mirror" />,
            disabled: i === list.length - 1,
            run: () =>
              lab.edit((doc) => moveDay(doc, day.index, i + 1), {
                label: 'move-day',
                day: i + 1,
                still: true,
              }),
          },
        ]),
    { id: 'l2', line: true },
    {
      id: 'clear',
      label: t('فضّي الأكل', 'Clear the food'),
      icon: <Eraser size={16} />,
      disabled: !day.meals.length,
      run: () =>
        lab.edit((doc) => clearDay(doc, day.index), {
          label: 'clear-day',
          say: t('اليوم فضي.', 'The day is empty.'),
        }),
    },
    {
      id: 'remove',
      label: t('شيل اليوم', 'Remove the day'),
      icon: <Trash2 size={16} />,
      danger: true,
      disabled: only,
      hint: only
        ? t('ده اليوم الوحيد في الخطة', 'It is the only day in the plan')
        : undefined,
      confirm: lost,
      run: () => {
        const at = lab.get().day;
        lab.edit((doc) => removeDay(doc, day.index), {
          label: 'delete-day',
          day: Math.max(0, i < at || at === list.length - 1 ? at - 1 : at),
          still: true,
          say: t(
            `اتشال «${nameOf(day.name, 'ar') || i + 1}».`,
            `Removed “${nameOf(day.name, 'en') || i + 1}”.`,
          ),
        });
      },
    },
  ];
}

/** `flat` keeps every day on one line, for a phone, where a thumb slides it. */
export function DayTabs({ flat = false }: { flat?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const list = useDays();
  const at = useLab((s) => s.day);
  const totals = useLab((s) => s.totals.days);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [text, setText] = useState('');
  const single = list.length === 1 && !list[0]!.name;
  /* More days than names fit beside each other: the open one says its name above, and under it stands every day. */
  const numbered = list.length > 3;
  const many = numbered && !flat;
  const names = list.map((day) => nameOf(day.name, locale));
  const [box, thumb] = useThumb<HTMLDivElement>(
    `${at}|${names.join('|')}|${renaming}`,
  );
  useEffect(() => {
    box.current
      ?.querySelector('[data-on]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [box, at, list.length]);

  const rename = (i: number) => {
    if (lab.get().doc.structure !== 'cycle')
      lab.edit(toCycle, { label: 'days', still: true });
    setText(names[i] || '');
    setRenaming(i);
  };
  const done = (save: boolean) => {
    const i = renaming;
    setRenaming(null);
    if (save && i !== null && text.trim() && text.trim() !== names[i])
      lab.edit((doc) => renameDay(doc, list[i]!.index, text, newId), {
        label: 'rename-day',
        still: true,
      });
    requestAnimationFrame(() =>
      box.current?.querySelector<HTMLElement>('[data-on] button')?.focus(),
    );
  };

  const nameField = (
    <input
      autoFocus
      type="text"
      dir="auto"
      maxLength={40}
      aria-label={t('اسم اليوم', 'Day name')}
      value={text}
      size={Math.max(4, text.length)}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setText(event.currentTarget.value)}
      onBlur={() => done(true)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') done(false);
      }}
    />
  );
  const here = names[at] || t(`يوم ${at + 1}`, `Day ${at + 1}`);
  const about = single
    ? t('خيارات اليوم', 'Day options')
    : t(`خيارات ${here}`, `Options for ${here}`);
  const menuHere = () =>
    dayMenu(lab, list, single ? 0 : at, () => !single && rename(at));

  return (
    <div className="nx-daytabs" data-many={many || undefined}>
      {single || many ? (
        <div className="nx-dayone">
          {renaming !== null ? (
            nameField
          ) : (
            <RightClick
              under
              within="[data-col='meals']"
              label={about}
              items={menuHere}
            >
              <span>
                <Menu
                  align="start"
                  within="[data-col='meals']"
                  label={about}
                  items={menuHere}
                  trigger={
                    <button
                      type="button"
                      className="nx-dayname"
                      aria-label={single ? undefined : about}
                      title={single ? undefined : here}
                    >
                      <b dir="auto">
                        {single ? t('كل الأيام', 'Every day') : here}
                      </b>
                      <ChevronDown size={15} strokeWidth={2.4} aria-hidden />
                    </button>
                  }
                />
              </span>
            </RightClick>
          )}
        </div>
      ) : null}
      {!single && (
        <div
          ref={box}
          className="nx-daystrip"
          role="group"
          aria-label={t('الأيام', 'Days')}
          onKeyDown={(event) => {
            if (renaming !== null) return;
            const by =
              event.key === 'ArrowRight'
                ? 1
                : event.key === 'ArrowLeft'
                  ? -1
                  : 0;
            if (event.key === 'F2') {
              event.preventDefault();
              rename(at);
            }
            if (event.key === 'Delete' && list.length > 1) {
              // The key opens the menu on the way out, so nothing is lost by one press.
              event.preventDefault();
              event.stopPropagation();
              box.current?.parentElement
                ?.querySelector<HTMLElement>('.nx-daychip-more, .nx-dayname')
                ?.click();
            }
            if (!by) return;
            event.preventDefault();
            event.stopPropagation();
            const next = at + (locale === 'ar' ? -by : by);
            if (event.altKey) {
              if (next < 0 || next >= list.length) return;
              lab.edit((doc) => moveDay(doc, list[at]!.index, next), {
                label: 'move-day',
                day: next,
                still: true,
              });
            } else if (list[next]) openDay(lab, list, next);
            requestAnimationFrame(() =>
              box.current
                ?.querySelector<HTMLElement>('[data-on] button')
                ?.focus(),
            );
          }}
        >
          <span ref={thumb} className="nx-daythumb" aria-hidden />
          {list.map((day, i) => {
            const on = i === at;
            const name = names[i] || t(`يوم ${i + 1}`, `Day ${i + 1}`);
            const items = () => dayMenu(lab, list, i, () => rename(i));
            return (
              <RightClick
                key={dayKey(list, i)}
                under
                within="[data-col='meals']"
                label={t(`خيارات ${name}`, `Options for ${name}`)}
                items={items}
                onOpen={() => !on && openDay(lab, list, i)}
              >
                <span className="nx-daychip" data-on={on || undefined}>
                  {renaming === i && !many ? (
                    nameField
                  ) : (
                    <button
                      type="button"
                      data-tab=""
                      aria-current={on || undefined}
                      tabIndex={on ? 0 : -1}
                      title={name}
                      aria-label={
                        numbered
                          ? t(`${name}، يوم ${i + 1}`, `${name}, day ${i + 1}`)
                          : undefined
                      }
                      onClick={() => !on && openDay(lab, list, i)}
                      onDoubleClick={() => rename(i)}
                    >
                      <span dir="auto">
                        {numbered && <b>{i + 1}</b>}
                        {!many && (on || !numbered) && name}
                      </span>
                      <MacroBar macros={totals[i]?.all ?? NOTHING} />
                    </button>
                  )}
                  {on && !many && renaming === null && (
                    <Menu
                      align="start"
                      within="[data-col='meals']"
                      label={t(`خيارات ${name}`, `Options for ${name}`)}
                      items={items}
                      trigger={
                        <button
                          type="button"
                          className="nx-daychip-more"
                          aria-label={t(
                            `خيارات ${name}`,
                            `Options for ${name}`,
                          )}
                        >
                          <ChevronDown
                            size={14}
                            strokeWidth={2.4}
                            aria-hidden
                          />
                        </button>
                      }
                    />
                  )}
                </span>
              </RightClick>
            );
          })}
        </div>
      )}
      {list.length < MAX_DAYS && (
        <Menu
          align="end"
          label={t('يوم جديد', 'New day')}
          trigger={
            <button
              type="button"
              className="nx-icon"
              aria-label={t('يوم جديد', 'New day')}
              title={t('يوم جديد', 'New day')}
            >
              <Plus size={17} />
            </button>
          }
          items={[
            {
              id: 'same',
              icon: <Copy size={16} />,
              label: t('بنفس أكل اليوم ده', 'With this day’s food'),
              run: () => addDay(lab, list, list[at]!.index, true, true),
            },
            {
              id: 'blank',
              icon: <SquareDashed size={16} />,
              label: t('يوم فاضي', 'Empty day'),
              run: () => addDay(lab, list, list[at]!.index, false, true),
            },
          ]}
        />
      )}
      <FoldButton id="meals" />
    </div>
  );
}

/* ---- Where the day stands ---------------------------------------------------------------------------- */

export function useTargets() {
  const lab = useLabStore();
  const day = useDay();
  const target = day.targets;
  const write = (patch: Partial<Targets>) => {
    const base: Targets = target ?? {
      kcal: '0',
      protein: '0',
      carbs: '0',
      fat: '0',
    };
    const next = { ...base, ...patch };
    const empty = Object.values(next).every((value) => !(Number(value) > 0));
    lab.edit((doc) => setTargets(doc, day.index, empty ? null : next, newId), {
      label: 'target',
      key: `target:${day.index}:${Object.keys(patch).join()}`,
      still: true,
    });
  };
  return { target, write };
}

/** The words in the middle of the ring: the day, or the one thing being looked at. */
function Middle({
  kcal,
  goal,
  look,
}: {
  kcal: number;
  goal: number | null;
  look: { key: MacroKey; grams: number; share: number } | null;
}) {
  const t = useT();
  const left = goal === null ? 0 : shownKcalDifference(goal, kcal);
  const hit = goal !== null && onTarget('kcal', kcal, goal);
  const macro = look && MACROS.find((entry) => entry.key === look.key)!;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {macro ? (
        <motion.p
          key={macro.key}
          data-macro={macro.key}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.06 } }}
          transition={handover}
        >
          <small>{t(macro.ar, macro.en)}</small>
          <strong>
            <bdi dir="ltr">{Math.round(look.share * 100)}%</bdi>
          </strong>
          <small>{t('من السعرات', 'of calories')}</small>
        </motion.p>
      ) : (
        <motion.p
          key="day"
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.06 } }}
          transition={handover}
        >
          <strong>
            <Roll>{showKcal(kcal)}</Roll>
          </strong>
          {goal === null ? (
            <small>{t('سعرة', 'kcal')}</small>
          ) : hit ? (
            <small data-tone="good">
              <Check size={14} strokeWidth={3} aria-hidden />
              {t('على الهدف', 'On target')}
            </small>
          ) : (
            <small data-tone={left < 0 ? 'over' : undefined}>
              {left < 0 ? t('زيادة', 'Over') : t('فاضل', 'Left')}{' '}
              <Roll>{showKcal(Math.abs(left))}</Roll>
            </small>
          )}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export function Balance({
  peek,
  onCalc,
}: {
  peek?: string | null;
  onCalc?: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const day = useDay();
  const list = useDays();
  const totals = useLab((s) => s.totals.days[s.day]);
  const byMeal = useLab((s) => s.totals.meals);
  const rest = useLab((s) => s.rest);
  const missing = useLab((s) => s.totals.missing.size);
  const pinned = useLab((s) => s.lens);
  const was = useLab((s) =>
    s.proposal && s.proposal.day === s.day ? (s.proposal.was ?? null) : null,
  );
  const [over, setOver] = useState<MacroKey | null>(null);
  const { target, write } = useTargets();
  const template = useIsTemplate();
  /* Beside the open size its button would only say it again. The room stays, so the day does not move. */
  const sizing = useLab(
    (s) => s.open === 'calc' || (s.tool === 'calc' && !s.shape.plan),
  );
  const now = (rest ? totals?.rest : null) ?? totals?.all ?? NOTHING;
  const kcal = positive(target?.kcal);
  const lens = over ?? pinned;
  const shares = macroShares(now);
  const pin = (key: MacroKey) => lab.set({ lens: pinned === key ? null : key });
  const grams = MACROS.map((macro) => positive(target?.[macro.key]));
  /* The three macro targets should roughly add up to the calorie target. */
  const apart =
    kcal !== null &&
    grams.every((value) => value !== null) &&
    Math.abs(grams[0]! * 4 + grams[1]! * 4 + grams[2]! * 9 - kcal) >
      kcal * 0.07;
  const eaten = day.meals.filter((meal) => !(rest && meal.trainingOnly));
  const place = peek ? eaten.findIndex((meal) => meal.id === peek) : -1;
  const kcalOf = (meals: LabMeal[]) =>
    meals.reduce((sum, meal) => sum + Number(byMeal[meal.id]?.kcal ?? 0), 0);
  const along =
    place < 0
      ? null
      : {
          from: kcalOf(eaten.slice(0, place)),
          to: kcalOf(eaten.slice(0, place + 1)),
        };
  const at = lens ? MACROS.findIndex((macro) => macro.key === lens) : -1;
  return (
    <div className="nx-balance">
      <DayRing
        id={`${lab.get().planId ?? 'new'}:${dayKey(
          list,
          Math.max(
            0,
            list.findIndex((entry) => entry.index === day.index),
          ),
        )}`}
        macros={now}
        target={kcal}
        lens={lens}
        onLens={setOver}
        onPin={pin}
        meal={along}
        was={was}
      >
        <Middle
          kcal={now.kcal}
          goal={kcal}
          look={
            lens && now.kcal > 0
              ? { key: lens, grams: now[lens], share: shares[at]! }
              : null
          }
        />
      </DayRing>
      <div className="nx-aim">
        {template ? (
          now.kcal > 0 && (
            <button
              type="button"
              className="nx-btn nx-resize"
              data-kind="tint"
              data-there={(!onCalc && sizing) || undefined}
              onClick={() => (onCalc ? onCalc() : showCard(lab, 'calc'))}
            >
              <Scaling size={16} aria-hidden />
              {t('غيّر المقاس', 'Change the size')}
            </button>
          )
        ) : target ? (
          <>
            <span>{t('الهدف', 'Target')}</span>
            <Scrub
              grouped
              label={t('هدف السعرات', 'Calorie target')}
              value={kcal}
              step={10}
              pace={3}
              min={0}
              max={9000}
              allowEmpty
              onValue={(next) => write({ kcal: String(next ?? 0) })}
            />
            <span>{t('سعرة', 'kcal')}</span>
          </>
        ) : (
          <button
            type="button"
            className="nx-btn"
            data-kind="tint"
            onClick={() => (onCalc ? onCalc() : showCard(lab, 'calc'))}
          >
            <Calculator size={16} aria-hidden />
            {t('احسب الهدف', 'Work out the target')}
          </button>
        )}
      </div>
      <ul className="nx-goals">
        {MACROS.map((macro) => {
          const goal = target ? positive(target[macro.key]) : null;
          const value = now[macro.key];
          const ok = goal !== null && onTarget(macro.key, value, goal);
          const gap = goal === null ? 0 : goal - value;
          const end = Math.max(goal ?? 0, value, 0.001);
          return (
            <li
              key={macro.key}
              data-macro={macro.key}
              data-off={(lens && lens !== macro.key) || undefined}
              /* Four digits and a target do not fit on one line: the target goes under it. */
              data-long={value >= 999.5 || undefined}
              onPointerEnter={(event) =>
                event.pointerType === 'mouse' && setOver(macro.key)
              }
              onPointerLeave={() => setOver(null)}
            >
              <button
                type="button"
                aria-pressed={pinned === macro.key}
                title={t(
                  `ورّيني ال${macro.ar} جاي منين`,
                  `Show where the ${macro.en.toLowerCase()} comes from`,
                )}
                onClick={() => pin(macro.key)}
              >
                {t(macro.ar, macro.en)}
              </button>
              <p>
                <strong>
                  <Roll>{showGrams(value)}</Roll>
                </strong>
                {target && (
                  <>
                    <i aria-hidden>/</i>
                    <Scrub
                      label={t(
                        `هدف ال${macro.ar} بالجرام`,
                        `${macro.en} target in grams`,
                      )}
                      value={goal}
                      step={5}
                      fine={1}
                      pace={5}
                      min={0}
                      max={1200}
                      allowEmpty
                      onValue={(next) =>
                        write({ [macro.key]: String(next ?? 0) })
                      }
                    />
                  </>
                )}
              </p>
              <span
                className="nx-goalbar"
                data-goal={goal !== null || undefined}
                aria-hidden
              >
                <i
                  style={{
                    transform: `scaleX(${goal === null ? 0 : value / end})`,
                  }}
                />
                {goal !== null && value > goal && (
                  <b style={{ insetInlineStart: `${(goal / end) * 100}%` }} />
                )}
              </span>
              <small data-tone={ok ? 'good' : gap < 0 ? 'over' : undefined}>
                {goal === null ? (
                  t('جم', 'g')
                ) : ok ? (
                  t('مظبوط', 'On target')
                ) : gap > 0 ? (
                  <>
                    {t('فاضل', '')} <bdi dir="ltr">{showGrams(gap)}</bdi>{' '}
                    {t('', 'left')}
                  </>
                ) : (
                  <>
                    {t('زيادة', '')} <bdi dir="ltr">{showGrams(-gap)}</bdi>{' '}
                    {t('', 'over')}
                  </>
                )}
              </small>
            </li>
          );
        })}
      </ul>
      {apart && (
        <p className="nx-quiet">
          {t(
            'أهداف الماكروز مش راكبة على هدف السعرات.',
            'The macro targets do not add up to the calorie target.',
          )}
        </p>
      )}
      {missing > 0 && (
        <p className="nx-quiet" role="alert">
          {t(
            `فيه ${missing} أكلة مش متاحة، ومش محسوبة في الإجمالي.`,
            `${missing} foods are unavailable and not counted.`,
          )}
        </p>
      )}
    </div>
  );
}

/* ---- Meals ------------------------------------------------------------------------------------------- */

function MapMeal({
  meal,
  at,
  total,
  dayIndex,
  most,
  order,
  onPeek,
}: {
  meal: LabMeal;
  order: string;
  at: number;
  total: number;
  dayIndex: number;
  /** The heaviest meal of the day: every bar is drawn to its scale. */
  most: number;
  onPeek: (id: string | null) => void;
}) {
  const lab = useLabStore();
  const locale = lab.get().init.locale;
  const t = useT();
  const active = useLab((s) => s.mealId === meal.id);
  const set = useLab((s) => s.totals.meals[meal.id]);
  const dim = useLab((s) => s.rest && Boolean(meal.trainingOnly));
  const lens = useLab((s) => s.lens);
  const byKey = useLab((s) => s.index.byKey);
  const macros = toMacros(set);
  const name = nameOf(meal.name, locale);
  return (
    <RightClick
      label={t(`خيارات ${name}`, `Options for ${name}`)}
      items={() => mealMenu(lab, meal, dayIndex, at, at === total - 1)}
    >
      <motion.li
        layout="position"
        /* Places are read again only when the order changes, not with every number. */
        layoutDependency={order}
        transition={travel}
        data-meal={meal.id}
        data-label={name}
        data-drop={meal.id}
        data-active={active || undefined}
        data-dim={dim || undefined}
        onPointerEnter={(event) =>
          event.pointerType === 'mouse' && onPeek(meal.id)
        }
        onPointerLeave={() => onPeek(null)}
      >
        <button
          type="button"
          aria-current={active || undefined}
          onClick={() => goToMeal(lab, meal.id)}
        >
          <span
            className="nx-map-mark"
            onPointerDown={(event) =>
              startDrag(event, lab, { kind: 'meal', id: meal.id })
            }
          >
            <Sky name={meal.name} size={30} />
          </span>
          <span className="nx-map-name">
            <span dir="auto">{name}</span>
            {meal.trainingOnly && (
              <Dumbbell
                size={13}
                aria-label={t('أيام التمرين بس', 'Training days only')}
              />
            )}
          </span>
          <span className="nx-map-kcal">
            <Roll>{showKcal(macros.kcal)}</Roll>
          </span>
          <SplitBar macros={macros} most={most} lens={lens} />
          <small>
            {lens ? (
              <span data-macro={lens}>
                <bdi dir="ltr">{showGrams(macros[lens])}</bdi> {t('جم', 'g')}
              </span>
            ) : meal.items.length ? (
              <>
                <bdi dir="ltr">{showGrams(macros.protein)}</bdi>{' '}
                {t('بروتين', 'protein')}
              </>
            ) : (
              t('فاضية', 'empty')
            )}
          </small>
          {/* Read only when the editor is folded and the day has the desk to itself. */}
          {meal.items.length > 0 && (
            <span className="nx-map-foods">
              {meal.items
                .map((item) => {
                  const food = byKey.get(
                    foodKey(item.foodId, item.foodVersion),
                  );
                  return food
                    ? `${item.quantity.value} ${unitName(food, item.quantity, locale)} ${nameOf(food.names, locale)}`
                    : '';
                })
                .filter(Boolean)
                .join(t('، ', ', '))}
            </span>
          )}
        </button>
      </motion.li>
    </RightClick>
  );
}

export function DayPanel() {
  const lab = useLabStore();
  const t = useT();
  const day = useDay();
  const doc = useLab((s) => s.doc);
  const byMeal = useLab((s) => s.totals.meals);
  const hasRest = useLab(
    (s) =>
      s.totals.days[s.day]?.rest !== null &&
      s.totals.days[s.day]?.rest !== undefined,
  );
  const rest = useLab((s) => s.rest);
  const asking = useLab((s) => asks(s.proposal));
  const way = useLab((s) => Boolean(s.proposal?.coming?.way));
  const kinds = useLab(hasKinds);
  const noteOpen = useLab((s) => s.noteOpen === 'day');
  const [peek, setPeek] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const notable = doc.structure !== 'seven_day';
  const foods = day.meals.reduce((sum, meal) => sum + meal.items.length, 0);
  const most = Math.max(
    0,
    ...day.meals.map((meal) => Number(byMeal[meal.id]?.kcal ?? 0)),
  );
  const note = day.note ?? '';
  const order = day.meals.map((meal) => meal.id).join();
  const whole = doc.structure === 'single_day';
  return (
    <div className="nx-day">
      <DayTabs />
      <motion.div className="nx-day-scroll" layoutScroll>
        <section className="nx-daycard" aria-label={t('اليوم', 'The day')}>
          <Balance peek={peek} />
          {/* While meals wait to come in, their question takes this row's place, so the answers under it never move. */}
          {kinds && way ? (
            <ComingWay size="sm" />
          ) : (
            hasRest && (
              <Segmented
                size="sm"
                label={t('نوع اليوم', 'Kind of day')}
                value={rest ? 'rest' : 'training'}
                onChange={(value) => lab.set({ rest: value === 'rest' })}
                options={[
                  { value: 'training', label: t('يوم تمرين', 'Training day') },
                  { value: 'rest', label: t('يوم راحة', 'Rest day') },
                ]}
              />
            )
          )}
          {((day.targets !== null && foods > 1) || asking) && <BalanceGo />}
        </section>
        <section className="nx-meals" aria-label={t('الوجبات', 'Meals')}>
          <header>
            <h3>{t('الوجبات', 'Meals')}</h3>
            {notable && !note && !writing && (
              <IconButton
                label={
                  whole
                    ? t('ملاحظة على الخطة', 'Note on the plan')
                    : t('ملاحظة على اليوم', 'Note on the day')
                }
                onClick={() => {
                  setWriting(true);
                  lab.set({ noteOpen: 'day' });
                }}
              >
                <StickyNote size={16} />
              </IconButton>
            )}
            <IconButton
              label={t('وجبة جديدة', 'New meal')}
              combo="m"
              onClick={() => command('new-meal').run(lab)}
            >
              <Plus size={17} />
            </IconButton>
          </header>
          {notable && (note || writing || noteOpen) && (
            <div className="nx-day-note" data-open={noteOpen || undefined}>
              <StickyNote size={15} aria-hidden />
              <NoteField
                autoFocus={noteOpen}
                label={
                  whole
                    ? t('ملاحظة على الخطة', 'Note on the plan')
                    : t('ملاحظة على اليوم', 'Note on the day')
                }
                placeholder={t('ملاحظة للعميل', 'A note for the client')}
                value={note}
                onValue={(value) =>
                  lab.edit(
                    (current) =>
                      current.structure === 'single_day'
                        ? setPlanNote(current, value)
                        : setDayNote(current, day.index, value),
                    {
                      label: 'note',
                      key: `note:day:${day.index}`,
                      still: true,
                    },
                  )
                }
                onDone={() => {
                  setWriting(false);
                  if (lab.get().noteOpen) lab.set({ noteOpen: null });
                }}
              />
            </div>
          )}
          {day.meals.length ? (
            <ol className="nx-map">
              {day.meals.map((meal, i) => (
                <MapMeal
                  key={meal.id}
                  meal={meal}
                  at={i}
                  total={day.meals.length}
                  dayIndex={day.index}
                  most={most}
                  order={order}
                  onPeek={setPeek}
                />
              ))}
            </ol>
          ) : (
            <p className="nx-quiet">
              {t('اليوم لسه فاضي.', 'The day is still empty.')}
            </p>
          )}
        </section>
      </motion.div>
    </div>
  );
}

/** The folded Meals column: where the day stands, and every meal one press away. */
export function MealsRail() {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const day = useDay();
  const list = useDays();
  const at = useLab((s) => s.day);
  const mealId = useLab((s) => s.mealId);
  const byMeal = useLab((s) => s.totals.meals);
  const now = useLab((s) => s.totals.days[s.day]?.all) ?? NOTHING;
  const goal = positive(day.targets?.kcal);
  return (
    <>
      <div className="nx-rail-sum">
        <Ring macros={now} target={goal} size={44} width={7} label="">
          <span dir="ltr">
            {goal ? `${Math.round((now.kcal / goal) * 100)}` : ''}
          </span>
        </Ring>
        <strong>
          <Roll>{showKcal(now.kcal)}</Roll>
        </strong>
      </div>
      {list.length > 1 && (
        <Menu
          align="start"
          label={t('الأيام', 'Days')}
          items={list.map((entry, i) => ({
            id: String(i),
            label:
              nameOf(entry.name, locale) || t(`يوم ${i + 1}`, `Day ${i + 1}`),
            checked: i === at,
            icon: <CalendarDays size={16} />,
            run: () => openDay(lab, list, i),
          }))}
          trigger={
            <button
              type="button"
              className="nx-rail-day"
              aria-label={t(
                `يوم ${at + 1} من ${list.length}`,
                `Day ${at + 1} of ${list.length}`,
              )}
            >
              <bdi dir="ltr">
                {at + 1}/{list.length}
              </bdi>
              <ChevronDown size={12} aria-hidden />
            </button>
          }
        />
      )}
      <nav aria-label={t('الوجبات', 'Meals')}>
        {day.meals.map((meal, i) => {
          const same = (other: LabMeal) =>
            skyOf(other.name) === skyOf(meal.name);
          const turn = day.meals.slice(0, i).filter(same).length + 1;
          const twins = day.meals.filter(same).length > 1;
          return (
            <IconButton
              key={meal.id}
              label={t(
                `${nameOf(meal.name, locale)}، ${showKcal(byMeal[meal.id]?.kcal ?? 0)} سعرة`,
                `${nameOf(meal.name, locale)}, ${showKcal(byMeal[meal.id]?.kcal ?? 0)} kcal`,
              )}
              className="nx-railmeal"
              side={locale === 'ar' ? 'left' : 'right'}
              aria-current={meal.id === mealId || undefined}
              onClick={() => goToMeal(lab, meal.id)}
            >
              <Sky name={meal.name} size={30} />
              {twins && <b aria-hidden>{turn}</b>}
            </IconButton>
          );
        })}
        <IconButton
          label={t('وجبة جديدة', 'New meal')}
          combo="m"
          side={locale === 'ar' ? 'left' : 'right'}
          onClick={() => command('new-meal').run(lab)}
        >
          <Plus size={18} />
        </IconButton>
      </nav>
    </>
  );
}
