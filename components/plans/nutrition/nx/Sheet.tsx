'use client';

/*
 * The plan on paper. The whole day or one meal, the same rows in both: switching keeps every edit, the
 * chosen foods and the place.
 */
import {
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Dumbbell,
  Focus,
  MoreHorizontal,
  Plus,
  Redo2,
  Rows2,
  Rows4,
  Save,
  Send,
  StickyNote,
  Undo2,
  X,
  LayoutTemplate,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { mealKind } from '../../../../lib/nutrition-lab/meals';
import {
  days,
  findItem,
  moveItems,
  moveMeal,
  renameMeal,
  setMealNote,
  setTitle,
  setTrainingOnly,
  type LabMeal,
} from '../../../../lib/nutrition-lab/ops';
import {
  showGrams,
  showKcal,
  shownKcalDifference,
  toMacros,
} from '../../../../lib/nutrition-lab/totals';
import { AddLine, QuickFoods } from './AddLine';
import {
  addMeal,
  COMMANDS,
  command,
  copyMealHere,
  count,
  countMeals,
  deleteFoods,
  focusAdd,
  goToMeal,
  removeMealWithUndo,
  stepMeal,
  suggestScale,
  toggleFocus,
  toArabic,
  wayOut,
} from './commands';
import { startDrag } from './drag';
import { FoldButton } from './Panels';
import { MACROS, NoFoods, SplitBar } from './foods-ui';
import { readyPicker } from './load';
import {
  firstMeals,
  inTurn,
  isHeavy,
  nudge,
  playFlip,
  rowsStyle,
} from './motion';
import { BarAnswers } from './Decide';
import { Count, Roll } from './kit';
import { wordsOf } from './keys';
import { leave, travel } from './move';
import { Scroll } from './Scroll';
import { MealDonut } from './Ring';
import { FoodRow } from './Row';
import {
  nameOf,
  asks,
  isFresh,
  useIsTemplate,
  useLab,
  useLabStore,
  useT,
  type SaveState,
  type State,
} from './store';
import {
  RightClick,
  IconButton,
  Keys,
  Menu,
  NoteField,
  Segmented,
  Sky,
  Tip,
  skyOf,
  type MenuItem,
} from './ui';

const STARTERS: [string, string][] = [
  ['فطار', 'Breakfast'],
  ['سناك', 'Snack'],
  ['غدا', 'Lunch'],
  ['قبل التمرين', 'Pre-workout'],
  ['بعد التمرين', 'Post-workout'],
  ['عشا', 'Dinner'],
];

export function useDays() {
  const doc = useLab((s) => s.doc);
  return useMemo(() => days(doc), [doc]);
}
export function useDay() {
  const list = useDays();
  const day = useLab((s) => s.day);
  return list[day] ?? list[0]!;
}

export function SaveMark() {
  const t = useT();
  const save = useLab((s) => s.save);
  const lab = useLabStore();
  const template = useIsTemplate();
  const version = useLab((s) => s.revisions[0]?.number ?? 0);
  const kept = useLab((s) => s.kept);
  const barred = useLab((s) => s.barred !== null);
  const here = kept
    ? t('محفوظ على جهازك بس', 'Only on this device')
    : t('ما تقفلش الصفحة', 'Keep the page open');
  const text: Record<SaveState, string> = template
    ? {
        saved: version
          ? t(`نسخة ${version} محفوظة`, `Version ${version} saved`)
          : t('قالب جديد', 'New template'),
        dirty: t('تعديل لسه ما اتحفظش', 'Not saved yet'),
        saving: t('بيتحفظ…', 'Saving…'),
        offline: t(`مفيش نت. ${here}`, `Offline. ${here}`),
        failed: t(`ما اتحفظش. ${here}`, `Not saved. ${here}`),
        conflict: t(
          'فيه نسخة تانية محتاجة قرارك',
          'Another version needs your decision',
        ),
      }
    : {
        saved: t('محفوظة', 'Saved'),
        dirty: t('بتتحفظ…', 'Saving…'),
        saving: t('بتتحفظ…', 'Saving…'),
        offline: kept
          ? t('مفيش نت. محفوظة على الجهاز', 'Offline. Kept on this device')
          : t('مفيش نت. ما تقفلش الصفحة', 'Offline. Keep the page open'),
        failed: barred
          ? t('آخر تعديل ما اتحفظش', 'Your last change is not saved')
          : t('الحفظ اتأخر. بنجرب تاني', 'Saving is delayed. Trying again'),
        conflict: t(
          'فيه نسخة تانية محتاجة قرارك',
          'Another version needs your decision',
        ),
      };
  /* A copy or new amounts that nobody has said yes to: what is on the screen is not what is saved. */
  const trying = useLab((s) => asks(s.proposal));
  if (trying && save !== 'conflict')
    return (
      <span className="nx-save" data-state="unsaved" role="status">
        <i aria-hidden />
        {t('معروضة بس، مستنية «طبّق»', 'Only shown. Apply it to keep it')}
      </span>
    );
  return (
    <span
      className="nx-save"
      data-state={
        template && (save === 'dirty' || !version) && save !== 'saving'
          ? save === 'dirty'
            ? 'unsaved'
            : 'new'
          : save
      }
      role="status"
    >
      <i aria-hidden />
      {text[save]}
      {save === 'failed' && !template && (
        <button
          type="button"
          className="nx-link"
          onClick={() =>
            barred ? lab.set({ dialog: { kind: 'gone' } }) : void lab.flush()
          }
        >
          {barred ? t('اعرف ليه', 'See why') : t('احفظ دلوقتي', 'Save now')}
        </button>
      )}
    </span>
  );
}

function SheetBar() {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const title = useLab((s) => s.doc.title);
  const view = useLab((s) => s.view);
  const density = useLab((s) => s.density);
  const focus = useLab((s) => s.focus);
  const past = useLab((s) => s.history.past.length > 0 || s.proposal !== null);
  const future = useLab((s) => s.history.future.length > 0);
  const [naming, setNaming] = useState<string | null>(null);
  const template = useIsTemplate();
  const save = useLab((s) => s.save);
  /* Saving without a name asks for one, in its own place. */
  const wanted = useLab((s) => s.naming);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!wanted) return;
    field.current?.focus();
    nudge(field.current);
  }, [wanted]);
  const way = useLab(wayOut);
  const tool = (id: string, danger = false): MenuItem => {
    const c = command(id);
    const words = wordsOf(c, template);
    return {
      id,
      label: t(words.ar, words.en),
      icon: <c.icon size={15} />,
      combo: c.combo,
      danger,
      run: () => c.run(lab),
    };
  };
  const shown = naming ?? nameOf(title, locale);
  const asking = useLab((s) => asks(s.proposal) && !s.asking);
  const breath = useLab((s) => s.breath);
  const day = useDay();
  const meals = day.meals.length;
  const foods = day.meals.reduce((sum, meal) => sum + meal.items.length, 0);
  return (
    <div className="nx-bar" data-asking={asking || undefined}>
      <div className="nx-title">
        <input
          ref={field}
          type="text"
          dir={shown ? 'auto' : undefined}
          maxLength={120}
          aria-label={
            template
              ? t('اسم القالب', 'Template name')
              : t('اسم الخطة', 'Plan name')
          }
          placeholder={
            template
              ? t('سمّي القالب', 'Name the template')
              : t('خطة من غير اسم', 'Untitled plan')
          }
          value={shown}
          onFocus={() => setNaming(nameOf(title, locale))}
          onChange={(event) => setNaming(event.currentTarget.value)}
          onBlur={() => {
            const name = naming?.trim() ?? '';
            if (naming !== null && name !== nameOf(title, locale))
              lab.edit((doc) => setTitle(doc, name), {
                label: 'title',
                still: true,
              });
            setNaming(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              event.stopPropagation();
              setNaming(nameOf(title, locale));
              requestAnimationFrame(() => (event.target as HTMLElement).blur());
            }
          }}
        />
        <p>
          {/* With the whole screen the client's name above has gone. Whose plan it is has to stay. */}
          {focus && !template && (
            <bdi className="nx-whose">{lab.get().init.clientName}</bdi>
          )}
          <SaveMark />
          {meals > 0 && (
            <span>
              {t(
                `${countMeals(meals)}، ${count(foods)}`,
                `${meals} ${meals === 1 ? 'meal' : 'meals'}, ${foods} ${foods === 1 ? 'food' : 'foods'}`,
              )}
            </span>
          )}
        </p>
      </div>
      <Segmented
        label={t('طريقة العرض', 'View')}
        value={view}
        onChange={(value) => lab.remember({ view: value })}
        options={[
          { value: 'day', label: t('اليوم', 'Day') },
          { value: 'meal', label: t('وجبة', 'Meal') },
        ]}
      />
      <span className="nx-bar-tools">
        <IconButton
          label={t('رجّع', 'Undo')}
          combo="mod+z"
          disabled={!past}
          onClick={() => lab.undo()}
        >
          <Undo2 size={16} className="nx-mirror" />
        </IconButton>
        <IconButton
          label={t('عيدها', 'Redo')}
          combo="mod+shift+z"
          disabled={!future}
          onClick={() => lab.redo()}
        >
          <Redo2 size={16} className="nx-mirror" />
        </IconButton>
        <IconButton
          label={
            density === 'compact'
              ? t('عرض مفصّل', 'Detailed view')
              : t('عرض مضغوط', 'Compact view')
          }
          combo="d"
          onClick={() => command('density').run(lab)}
        >
          {density === 'compact' ? <Rows2 size={16} /> : <Rows4 size={16} />}
        </IconButton>
        <IconButton
          label={
            focus
              ? t('اخرج من التركيز', 'Leave focus')
              : t('وضع التركيز', 'Focus mode')
          }
          combo="z"
          aria-pressed={focus}
          onClick={() => toggleFocus(lab)}
        >
          <Focus size={16} />
        </IconButton>
        <Menu
          label={
            template
              ? t('أدوات القالب', 'Template tools')
              : t('أدوات الخطة', 'Plan tools')
          }
          trigger={
            <button
              type="button"
              className="nx-icon"
              aria-label={
                template
                  ? t('أدوات القالب', 'Template tools')
                  : t('أدوات الخطة', 'Plan tools')
              }
            >
              <MoreHorizontal size={17} />
            </button>
          }
          items={[
            tool('balance'),
            tool('scale'),
            { id: 'l1', line: true },
            tool('bring'),
            tool('paste'),
            tool('borrow'),
            { id: 'l2', line: true },
            tool('template'),
            tool('density'),
            tool('focus'),
            {
              id: 'actions',
              label: t('أزرار الأكلة السريعة', 'Quick actions on foods'),
              icon: <Rows2 size={15} />,
              run: () => lab.set({ dialog: { kind: 'actions' } }),
            },
            {
              id: 'breath',
              label: t('حركة الدايرة', 'Donut movement'),
              icon: <CircleDashed size={15} />,
              checked: breath,
              run: () => lab.remember({ breath: !breath }),
            },
            tool('shortcuts'),
            ...(way
              ? [
                  { id: 'l3', line: true } as const,
                  tool(way, way === 'discard'),
                ]
              : []),
          ]}
        />
      </span>
      <button
        type="button"
        className="nx-btn"
        /* Blue only while there is something to save. */
        data-kind={template && save === 'saved' ? undefined : 'primary'}
        data-testid={template ? 'save-template' : 'publish-plan'}
        aria-disabled={
          (template && (save === 'saved' || save === 'saving')) || undefined
        }
        onClick={() => command('publish').run(lab)}
      >
        {template ? t('احفظ', 'Save') : t('انشر', 'Publish')}
      </button>
      <FoldButton id="editor" />
      <BarAnswers />
    </div>
  );
}

/** The folded editor: whether the work is safe, and the way to send it. */
export function EditorRail() {
  const lab = useLabStore();
  const t = useT();
  const side = lab.get().init.locale === 'ar' ? 'right' : 'left';
  const save = useLab((s) => s.save);
  const past = useLab((s) => s.history.past.length > 0 || s.proposal !== null);
  const template = useIsTemplate();
  return (
    <>
      <span
        className="nx-rail-save"
        data-state={template && save === 'dirty' ? 'unsaved' : save}
      >
        <i aria-hidden />
        <span className="sr-only">
          {save === 'saved'
            ? t('محفوظة', 'Saved')
            : save === 'conflict'
              ? t(
                  'فيه نسخة تانية محتاجة قرارك',
                  'Another version needs your decision',
                )
              : save === 'offline' ||
                  save === 'failed' ||
                  (template && save === 'dirty')
                ? t('لسه ما اتحفظش', 'Not saved yet')
                : t('بتتحفظ', 'Saving')}
        </span>
      </span>
      {(
        [
          ['undo', 'رجّع', 'Undo', Undo2, !past],
          [
            'publish',
            template ? 'احفظ' : 'انشر',
            template ? 'Save' : 'Publish',
            template ? Save : Send,
            template && save === 'saved',
          ],
        ] as const
      ).map(([id, ar, en, Icon, off]) => (
        <IconButton
          key={id}
          className="nx-railtool"
          label={t(ar, en)}
          combo={command(id).combo}
          side={side}
          disabled={off}
          onClick={() => command(id).run(lab)}
        >
          <Icon size={19} className="nx-mirror" aria-hidden />
          <span>{t(ar, en)}</span>
        </IconButton>
      ))}
    </>
  );
}

function Columns() {
  const lab = useLabStore();
  const t = useT();
  const lens = useLab((s) => s.lens);
  return (
    <div className="nx-cols">
      <span className="nx-col-qty">{t('الكمية', 'Amount')}</span>
      <span className="nx-col-name">{t('الأكلة', 'Food')}</span>
      {MACROS.map((macro) => (
        <button
          key={macro.key}
          type="button"
          data-macro={macro.key}
          aria-pressed={lens === macro.key}
          title={t(
            `مين بيدي ${macro.ar} أكتر؟`,
            `Which foods give the ${macro.en.toLowerCase()}?`,
          )}
          onClick={() =>
            lab.set({ lens: lens === macro.key ? null : macro.key })
          }
        >
          {t(macro.ar, macro.en)}
        </button>
      ))}
      <span className="nx-col-kcal">{t('سعرات', 'kcal')}</span>
      <span className="nx-col-meta">
        {t('ملاحظات وبدايل', 'Notes and alternatives')}
      </span>
    </div>
  );
}

function MealName({ meal }: { meal: LabMeal }) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const [text, setText] = useState<string | null>(null);
  const name = nameOf(meal.name, locale);
  return (
    <input
      type="text"
      dir="auto"
      className="nx-meal-name"
      data-meal-name={meal.id}
      maxLength={80}
      aria-label={t('اسم الوجبة', 'Meal name')}
      value={text ?? name}
      size={Math.max(4, (text ?? name).length)}
      onFocus={(event) => {
        setText(name);
        event.currentTarget.select();
      }}
      onChange={(event) => setText(event.currentTarget.value)}
      onBlur={() => {
        const next = text?.trim();
        if (next && next !== name)
          lab.edit((doc) => renameMeal(doc, meal.id, next), {
            label: 'rename',
            still: true,
          });
        setText(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget
            .closest('[data-meal]')
            ?.querySelector<HTMLInputElement>('[data-add]')
            ?.focus();
        }
        if (event.key === 'Escape') {
          event.stopPropagation();
          setText(name);
          requestAnimationFrame(() => (event.target as HTMLElement).blur());
        }
      }}
    />
  );
}

export function mealMenu(
  lab: ReturnType<typeof useLabStore>,
  meal: LabMeal,
  dayIndex: number,
  at: number,
  last: boolean,
): MenuItem[] {
  const t = lab.t;
  const locale = lab.get().init.locale;
  const others = days(lab.get().doc).filter((day) => day.index !== dayIndex);
  return [
    {
      id: 'note',
      label: t('ملاحظة على الوجبة', 'Note on the meal'),
      icon: <StickyNote size={15} />,
      combo: 'n',
      run: () => lab.set({ noteOpen: meal.id, mealId: meal.id, cursor: null }),
    },
    {
      id: 'training',
      label: t('لأيام التمرين بس', 'Training days only'),
      icon: <Dumbbell size={15} />,
      combo: 't',
      checked: meal.trainingOnly,
      run: () => {
        lab.set({ mealId: meal.id });
        command('training').run(lab);
      },
    },
    { id: 'l1', line: true },
    {
      id: 'up',
      label: t('لفوق', 'Move up'),
      disabled: at === 0,
      run: () =>
        lab.edit((doc) => moveMeal(doc, meal.id, dayIndex, at - 1), {
          label: 'move-meal',
        }),
    },
    {
      id: 'down',
      label: t('لتحت', 'Move down'),
      disabled: last,
      run: () =>
        lab.edit((doc) => moveMeal(doc, meal.id, dayIndex, at + 2), {
          label: 'move-meal',
        }),
    },
    ...(others.length
      ? [
          {
            id: 'day',
            label: t('انقلها ليوم', 'Move to day'),
            items: others.map((day) => ({
              id: String(day.index),
              label: nameOf(day.name, locale) || String(day.index + 1),
              run: () =>
                lab.edit(
                  (doc) => moveMeal(doc, meal.id, day.index, day.meals.length),
                  {
                    label: 'move-meal',
                    say: t('الوجبة اتنقلت.', 'Meal moved.'),
                  },
                ),
            })),
          },
        ]
      : []),
    {
      id: 'copy',
      label: t('كرر الوجبة', 'Duplicate meal'),
      run: () => void copyMealHere(lab, meal.id),
    },
    {
      id: 'select',
      label: t('اختار أكلها كله', 'Select its foods'),
      disabled: !meal.items.length,
      run: () =>
        lab.set({ selected: new Set(meal.items.map((item) => item.id)) }),
    },
    { id: 'l2', line: true },
    {
      id: 'delete',
      label: t('شيل الوجبة', 'Remove meal'),
      danger: true,
      run: () => removeMealWithUndo(lab, meal.id),
    },
  ];
}

const MealBlock = memo(function MealBlock({
  meal,
  dayIndex,
  at,
  total,
  most,
  single,
  later,
}: {
  meal: LabMeal;
  dayIndex: number;
  at: number;
  total: number;
  /** The heaviest meal of the day: every split is drawn to its scale, here as in the Meals column. */
  most: number;
  single: boolean;
  /** Far down a very long day: its foods are drawn a moment after the ones on the screen. */
  later: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const detailed = useLab((s) => s.density === 'detailed');
  const kcal = useLab((s) => s.totals.meals[meal.id]?.kcal ?? '0');
  const set = useLab((s) => s.totals.meals[meal.id]);
  const current = useLab((s) => s.mealId === meal.id);
  const noteOpen = useLab((s) => s.noteOpen === meal.id);
  const dimmed = useLab((s) => s.rest && Boolean(meal.trainingOnly));
  const fresh = useLab((s) => isFresh(s.proposal, meal.id));
  const [folded, setFolded] = useState(false);
  const [drawn, setDrawn] = useState(!later);
  if (!drawn && !later) setDrawn(true);
  useEffect(() => (drawn ? undefined : inTurn(() => setDrawn(true))), [drawn]);
  const name = nameOf(meal.name, locale);
  const macros = toMacros(set);
  const lens = useLab((s) => s.lens);
  const share = useLab((s) => {
    const all = s.totals.days[s.day]?.all.kcal ?? 0;
    return all > 0
      ? Math.round((Number(s.totals.meals[meal.id]?.kcal ?? 0) / all) * 100)
      : 0;
  });
  const showNote = noteOpen || Boolean(meal.note) || single;
  const open = single || !folded;
  const byKey = useLab((s) => s.index.byKey);
  return (
    <section
      className="nx-meal"
      data-meal={meal.id}
      data-label={name}
      data-flip={`meal:${meal.id}`}
      data-sky={skyOf(meal.name)}
      data-current={current || undefined}
      data-dim={dimmed || undefined}
      data-fresh={fresh || undefined}
      data-single={single || undefined}
      data-empty={!meal.items.length || undefined}
      data-folded={!open || undefined}
      aria-label={name}
    >
      <RightClick
        items={() => mealMenu(lab, meal, dayIndex, at, at === total - 1)}
        label={t(`خيارات ${name}`, `Options for ${name}`)}
      >
        <header className="nx-meal-head">
          {single ? (
            <MealDonut macros={macros} name={meal.name} />
          ) : (
            <Tip
              label={
                open
                  ? t('دوس تطويها، اسحب تنقلها', 'Click to fold, drag to move')
                  : t('افتح الوجبة', 'Unfold meal')
              }
            >
              <button
                type="button"
                className="nx-meal-mark"
                aria-expanded={open}
                aria-label={
                  open
                    ? t(`اطوي ${name}`, `Fold ${name}`)
                    : t(`افتح ${name}`, `Unfold ${name}`)
                }
                onPointerDown={(event) =>
                  startDrag(event, lab, { kind: 'meal', id: meal.id })
                }
                onClick={() => setFolded(open)}
              >
                <Sky name={meal.name} size={34} />
              </button>
            </Tip>
          )}
          <div className="nx-meal-title">
            <span className="nx-meal-line">
              <MealName meal={meal} />
              {meal.trainingOnly && (
                <button
                  type="button"
                  className="nx-chip"
                  aria-label={t(
                    'أيام التمرين بس. دوس عشان ترجعها لكل الأيام',
                    'Training days only. Press to make it every day',
                  )}
                  onClick={() =>
                    lab.edit((doc) => setTrainingOnly(doc, meal.id, false), {
                      label: 'training',
                      still: true,
                      say: t('بقت لكل الأيام.', 'Now for every day.'),
                    })
                  }
                >
                  <i aria-hidden>
                    <Dumbbell size={13} />
                    <X size={13} strokeWidth={2.4} />
                  </i>
                  <span>{t('أيام التمرين', 'Training days')}</span>
                </button>
              )}
            </span>
            {single && share > 0 && (
              <small className="nx-ofday">
                {t(`${share}% من سعرات اليوم`, `${share}% of the day`)}
              </small>
            )}
            {!single && meal.items.length > 0 && (
              <SplitBar macros={macros} most={most} lens={lens} />
            )}
          </div>
          {MACROS.map((macro) => (
            <bdi
              key={macro.key}
              dir="ltr"
              className="nx-cell nx-meal-cell"
              data-macro={macro.key}
            >
              <span className="sr-only">{t(macro.ar, macro.en)} </span>
              {meal.items.length ? (
                <Count value={macros[macro.key]} show={showGrams} />
              ) : (
                ''
              )}
            </bdi>
          ))}
          <span className="nx-meal-kcal">
            <Roll>{showKcal(kcal)}</Roll>
          </span>
          {single && (
            <span className="nx-meal-steps">
              {([-1, 1] as const).map((by) => (
                <IconButton
                  key={by}
                  label={
                    by < 0
                      ? t('الوجبة اللي قبلها', 'Previous meal')
                      : t('الوجبة اللي بعدها', 'Next meal')
                  }
                  combo={by < 0 ? 'alt+up' : 'alt+down'}
                  disabled={by < 0 ? at === 0 : at === total - 1}
                  onClick={() => stepMeal(lab, by)}
                >
                  {by < 0 ? (
                    <ChevronLeft size={17} className="nx-mirror" />
                  ) : (
                    <ChevronRight size={17} className="nx-mirror" />
                  )}
                </IconButton>
              ))}
            </span>
          )}
          <Menu
            label={t(`خيارات ${name}`, `Options for ${name}`)}
            trigger={
              <button
                type="button"
                className="nx-icon nx-meal-more"
                aria-label={t(`خيارات ${name}`, `Options for ${name}`)}
              >
                <MoreHorizontal size={16} />
              </button>
            }
            items={() => mealMenu(lab, meal, dayIndex, at, at === total - 1)}
          />
        </header>
      </RightClick>
      {!open && (
        <p className="nx-folded">
          {meal.items.length
            ? meal.items
                .map((item) =>
                  nameOf(
                    byKey.get(`${item.foodId}@${item.foodVersion}`)?.names,
                    locale,
                  ),
                )
                .filter(Boolean)
                .map((food, i) => (
                  <Fragment key={i}>
                    {i > 0 && t('، ', ', ')}
                    <bdi>{food}</bdi>
                  </Fragment>
                ))
            : t('لسه فاضية', 'Still empty')}
        </p>
      )}
      <div className="nx-meal-body" data-open={open || undefined} inert={!open}>
        <div>
          {showNote && (
            <div className="nx-meal-note">
              <StickyNote size={13} aria-hidden />
              <NoteField
                autoFocus={noteOpen}
                label={t(`ملاحظة على ${name}`, `Note on ${name}`)}
                placeholder={t(
                  'ملاحظة للعميل على الوجبة',
                  'A note for the client on this meal',
                )}
                value={meal.note ?? ''}
                onValue={(value) =>
                  lab.edit((doc) => setMealNote(doc, meal.id, value), {
                    label: 'note',
                    key: `note:${meal.id}`,
                    still: true,
                  })
                }
                onDone={() => {
                  if (lab.get().noteOpen === meal.id)
                    lab.set({ noteOpen: null });
                }}
              />
            </div>
          )}
          <ul
            className="nx-items"
            data-drop={meal.id}
            data-drop-list
            data-waiting={!drawn || undefined}
            style={rowsStyle(meal.items.length)}
          >
            {(drawn ? meal.items : []).map((item) => (
              <FoodRow
                key={item.id}
                item={item}
                mealId={meal.id}
                detailed={detailed}
                openAlternatives={single}
              />
            ))}
          </ul>
          <AddLine
            mealId={meal.id}
            mealName={name}
            empty={!meal.items.length}
          />
          {!meal.items.length && <QuickFoods mealId={meal.id} />}
        </div>
      </div>
    </section>
  );
});

function Starter() {
  const lab = useLabStore();
  const t = useT();
  const wanted = useLab((s) => s.profile?.mealCount?.value ?? null);
  const catalogue = useLab((s) => s.catalogue);
  const go = (list: [string, string][]) => {
    for (const [ar, en] of list) addMeal(lab, t(ar, en));
    const first = days(lab.get().doc)[lab.get().day]?.meals[0];
    if (!first) return;
    goToMeal(lab, first.id);
    window.setTimeout(() => focusAdd(first.id), 60);
  };
  const days3: [string, string][] = [STARTERS[0]!, STARTERS[2]!, STARTERS[5]!];
  return (
    <div className="nx-start">
      <h3>{t('ابدأ اليوم بأول وجبة', 'Start the day with a meal')}</h3>
      <div className="nx-start-row">
        {STARTERS.map(([ar, en]) => (
          <button key={en} type="button" onClick={() => go([[ar, en]])}>
            <Sky name={{ ar, en }} size={40} />
            {t(ar, en)}
          </button>
        ))}
      </div>
      <p>
        <button type="button" className="nx-btn" onClick={() => go(days3)}>
          {t('فطار وغدا وعشا مرة واحدة', 'Breakfast, lunch and dinner at once')}
        </button>
        <button
          type="button"
          className="nx-btn"
          onPointerEnter={() => readyPicker(lab)}
          onFocus={() => readyPicker(lab)}
          onClick={() => command('bring').run(lab)}
        >
          {t('من قالب أو خطة عميل', 'From a template or a client’s plan')}
        </button>
        <button
          type="button"
          className="nx-btn"
          onClick={() => command('paste').run(lab)}
        >
          {t('الزق دايت مكتوب', 'Paste a written diet')}
        </button>
      </p>
      {wanted !== null && (
        <p className="nx-quiet">
          {t(
            `العميل طالب ${wanted} وجبات في اليوم.`,
            `The client asked for ${wanted} meals a day.`,
          )}
        </p>
      )}
      {catalogue === 'failed' && (
        <p className="nx-quiet" role="alert">
          <NoFoods />
        </p>
      )}
    </div>
  );
}

const SCALES = [-20, -10, 10, 20];

/** What a choice of foods offers. It rises when something is chosen and sinks when nothing is. */
function Strip() {
  const lab = useLabStore();
  const locale = lab.get().init.locale;
  const t = useT();
  const proposal = useLab((s) => s.proposal);
  const selected = useLab((s) => s.selected);
  const day = useDay();
  const before = useLab((s) => s.history.present);
  const kcal = useLab((s) => s.totals.days[s.day]?.all.kcal ?? 0);
  const [factor, setFactor] = useState(0);
  const meals = day.meals;
  /* A new choice of foods starts from no change. */
  const [about, setAbout] = useState({ selected, before });
  if (about.selected !== selected || about.before !== before) {
    setAbout({ selected, before });
    setFactor(0);
  }
  /* Amounts balanced to the target are asked about beside the donut, not here. */
  const on = selected.size > 0 && !asks(proposal);
  /* Name what is selected when it is a whole meal or the whole day. */
  const whole = meals.find(
    (meal) =>
      meal.items.length > 1 &&
      meal.items.length === selected.size &&
      meal.items.every((item) => selected.has(item.id)),
  );
  const scope = whole
    ? nameOf(whole.name, locale)
    : selected.size > 1 &&
        selected.size ===
          meals.reduce((sum, meal) => sum + meal.items.length, 0)
      ? 'day'
      : null;
  const gap = proposal ? shownKcalDifference(kcal, proposal.was ?? kcal) : 0;
  return (
    <AnimatePresence initial={false}>
      {on && (
        <motion.div
          key="strip"
          className="nx-strip"
          role="toolbar"
          aria-label={t('الأكل المختار', 'Selected foods')}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10, transition: leave }}
          transition={{ ...travel, opacity: { duration: 0.18 } }}
        >
          <StripBody
            selected={selected}
            factor={factor}
            asking={proposal !== null}
            gap={gap}
            title={t(
              scope === 'day'
                ? `اليوم كله، ${count(selected.size)}`
                : scope
                  ? `${scope}، ${count(selected.size)}`
                  : selected.size === 1
                    ? 'أكلة واحدة'
                    : count(selected.size),
              scope === 'day'
                ? `Whole day, ${selected.size} foods`
                : scope
                  ? `${scope}, ${selected.size} foods`
                  : `${selected.size} selected`,
            )}
            onScale={(next) => {
              setFactor(next);
              suggestScale(lab, [...selected], 1 + next / 100);
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* Only what it is given: while it leaves it keeps saying what it said. */
function StripBody({
  selected,
  factor,
  asking,
  gap,
  title,
  onScale,
}: {
  selected: ReadonlySet<string>;
  factor: number;
  asking: boolean;
  gap: number;
  title: string;
  onScale: (next: number) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const asked = useLab((s) => s.asked);
  const seen = useRef(asked);
  const answers = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (asked === seen.current) return;
    seen.current = asked;
    nudge(answers.current);
  }, [asked]);
  return (
    <>
      <p>
        <strong>{title}</strong>
        {asking && (
          <span>
            <bdi dir="ltr">
              {gap >= 0 ? '+' : '−'}
              <Count value={Math.abs(gap)} show={showKcal} />
            </bdi>{' '}
            {t('سعرة في اليوم', 'kcal a day')}
          </span>
        )}
      </p>
      <div
        className="nx-scale"
        role="group"
        aria-label={t('كبّر أو صغّر', 'Scale')}
      >
        {SCALES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={factor === value}
            {...(value === -10 ? { 'data-scale': '' } : {})}
            onClick={() => onScale(factor === value ? 0 : value)}
          >
            <bdi dir="ltr">
              {value > 0 ? '+' : '−'}
              {Math.abs(value)}%
            </bdi>
          </button>
        ))}
      </div>
      {asking ? (
        <span className="nx-strip-go" ref={answers}>
          <button
            type="button"
            className="nx-btn"
            data-on="ink"
            onClick={() => onScale(0)}
          >
            {t('سيبها زي ما كانت', 'Keep as it was')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            onClick={() => lab.acceptProposal()}
          >
            {t('طبّق', 'Apply')}
          </button>
        </span>
      ) : (
        <>
          <Menu
            align="center"
            trigger={
              <button type="button" className="nx-btn" data-on="ink">
                {t('انقل', 'Move')}
              </button>
            }
            items={(days(lab.get().doc)[lab.get().day]?.meals ?? []).map(
              (meal) => ({
                id: meal.id,
                label: nameOf(meal.name, locale),
                run: () =>
                  lab.edit((doc) => moveItems(doc, selected, meal.id), {
                    label: 'move',
                    mealId: meal.id,
                    selected: new Set(),
                    say: t(
                      `${count(selected.size)} اتنقلت ${toArabic(nameOf(meal.name, locale))}.`,
                      `${selected.size} moved to ${nameOf(meal.name, locale)}.`,
                    ),
                  }),
              }),
            )}
          />
          <button
            type="button"
            className="nx-btn"
            data-on="ink"
            onClick={() => command('swap').run(lab)}
          >
            {t('بدّل', 'Swap')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-on="ink"
            onClick={() => deleteFoods(lab, [...selected])}
          >
            {t('شيل', 'Remove')}
          </button>
          <IconButton
            label={t('الغي الاختيار', 'Clear selection')}
            combo="esc"
            data-on="ink"
            side="top"
            onClick={() => lab.set({ selected: new Set() })}
          >
            <X size={15} />
          </IconButton>
        </>
      )}
    </>
  );
}

/**
 * A press anywhere else lets the choice go, the way it does everywhere. Not on what belongs to it: the meals it is in,
 * the ticks of other meals, its own strip, a menu, a divider. And never while its new amounts wait for an answer.
 */
const KEEPS =
  '.nx-strip, .nx-pick, .nx-divide, .nx-scrollmark, [data-keep], [role="menu"], [role="dialog"], .nx-tip, .nx-notice, .nx-veil';
function useLetGo() {
  const lab = useLabStore();
  useEffect(() => {
    const away = (event: PointerEvent) => {
      const node = event.target as Element | null;
      const { proposal, selected, doc } = lab.get();
      if (!selected.size) return;
      if (event.button || event.shiftKey || event.ctrlKey || event.metaKey)
        return;
      if (proposal || !node?.closest || node.closest(KEEPS)) return;
      const card = node.closest<HTMLElement>('.nx-sheet [data-meal]');
      const id = card?.dataset.meal;
      if (id && [...selected].some((one) => findItem(doc, one)?.meal.id === id))
        return;
      lab.set({ selected: new Set() });
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [lab]);
}

const rowsOf = (state: State) => state.totals.days[state.day];

export function Sheet() {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const view = useLab((s) => s.view);
  const density = useLab((s) => s.density);
  const doc = useLab((s) => s.doc);
  const mealId = useLab((s) => s.mealId);
  const day = useDay();
  const proposing = useLab((s) => s.proposal !== null);
  const picking = useLab((s) => s.selected.size > 0);
  useLetGo();
  const totals = useLab(rowsOf);
  const alone = useLab((s) => s.shape.meals);
  const byMeal = useLab((s) => s.totals.meals);
  const most = Math.max(
    0,
    ...day.meals.map((meal) => Number(byMeal[meal.id]?.kcal ?? 0)),
  );
  const area = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => playFlip(area.current), [doc]);
  const at = Math.max(
    0,
    day.meals.findIndex((meal) => meal.id === mealId),
  );
  const single = view === 'meal' && day.meals.length > 0;
  const heavy = !single && isHeavy(day.meals);
  /* About one screen of foods comes at once (two on a very long day, whose far meals stay undrawn), and the meal that is
     being gone to. The rest follow one by one, so another day answers the press before all of it is there. */
  const soon = single ? Infinity : firstMeals(day.meals, heavy ? 24 : 11);
  const shown = single ? [day.meals[at]!] : day.meals;
  const [previous, next] = [day.meals[at - 1], day.meals[at + 1]];
  useLayoutEffect(() => {
    if (single) scroll.current?.scrollTo({ top: 0 });
  }, [single, mealId]);
  return (
    <section
      className="nx-sheet"
      aria-label={t('الخطة', 'Plan')}
      data-density={density}
      data-view={view}
      data-proposing={proposing || undefined}
      data-picking={picking || undefined}
      ref={area}
      data-nx-flip
    >
      <SheetBar />
      {day.meals.length > 0 && <Columns />}
      <Scroll
        className="nx-scroll"
        innerRef={scroll}
        fade={false}
        data-nx-scroll=""
        data-none={day.meals.length === 0 || undefined}
        data-heavy={heavy || undefined}
      >
        {day.meals.length === 0 && <Starter />}
        {shown.map((meal, i) => (
          <MealBlock
            key={meal.id}
            meal={meal}
            dayIndex={day.index}
            at={day.meals.indexOf(meal)}
            total={day.meals.length}
            most={most}
            single={single}
            later={i >= soon && meal.id !== mealId}
          />
        ))}
        {day.meals.length > 0 && !single && (
          <div className="nx-newmeal">
            <button type="button" onClick={() => addMeal(lab)}>
              <Plus size={15} aria-hidden /> {t('وجبة جديدة', 'New meal')}
              <Keys combo="m" />
            </button>
            {STARTERS.filter(
              ([ar, en]) =>
                !day.meals.some(
                  (meal) => mealKind(meal.name) === mealKind({ ar, en }),
                ),
            )
              .slice(0, 3)
              .map(([ar, en]) => (
                <button
                  key={en}
                  type="button"
                  onClick={() => addMeal(lab, t(ar, en))}
                >
                  {t(ar, en)}
                </button>
              ))}
            <i aria-hidden />
            <button
              type="button"
              onPointerEnter={() => readyPicker(lab)}
              onFocus={() => readyPicker(lab)}
              onClick={() => command('bring').run(lab)}
            >
              <LayoutTemplate size={15} aria-hidden />
              {t('من قالب أو خطة', 'From another plan')}
              <Keys combo="o" />
            </button>
          </div>
        )}
        {single && (
          <nav
            className="nx-turn"
            aria-label={t('تنقل بين الوجبات', 'Move between meals')}
          >
            {[previous, next].map((meal, i) => (
              <Fragment key={i}>
                {meal ? (
                  <button
                    type="button"
                    onClick={() => stepMeal(lab, i ? 1 : -1)}
                  >
                    {i === 0 && (
                      <ChevronLeft
                        size={15}
                        className="nx-mirror"
                        aria-hidden
                      />
                    )}
                    <Sky name={meal.name} size={20} />
                    {nameOf(meal.name, locale)}
                    {i === 1 && (
                      <ChevronRight
                        size={15}
                        className="nx-mirror"
                        aria-hidden
                      />
                    )}
                  </button>
                ) : i === 1 ? (
                  <button type="button" onClick={() => addMeal(lab)}>
                    <Plus size={15} aria-hidden /> {t('وجبة جديدة', 'New meal')}
                  </button>
                ) : (
                  <span />
                )}
              </Fragment>
            ))}
          </nav>
        )}
        {totals && alone && day.meals.length > 0 && !single && (
          <p className="nx-sum">
            <span className="nx-meal-title">{t('اليوم كله', 'Whole day')}</span>
            {MACROS.map((macro) => (
              <bdi
                key={macro.key}
                dir="ltr"
                className="nx-cell nx-meal-cell"
                data-macro={macro.key}
              >
                {showGrams(totals.all[macro.key])}
              </bdi>
            ))}
            <span className="nx-meal-kcal">
              <bdi dir="ltr">{showKcal(totals.all.kcal)}</bdi>
            </span>
          </p>
        )}
      </Scroll>
      <Strip />
    </section>
  );
}
export { COMMANDS };
