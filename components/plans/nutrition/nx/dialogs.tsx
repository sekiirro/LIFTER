'use client';

/* The windows over the lab: paste, borrow, templates, shortcuts, quick actions and conflicts. */
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Archive, ChevronDown, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  basisAmount,
  foodKey,
  foodsFromEntries,
} from '../../../../lib/nutrition-lab/foods';
import {
  copyMeal,
  days,
  insertItems,
  insertMeals,
  makeItem,
  makeMeal,
  type Doc,
  type LabMeal,
} from '../../../../lib/nutrition-lab/ops';
import {
  readPaste,
  resolveAmount,
  searchFoods,
  type PasteMeal,
  type PasteRow,
} from '../../../../lib/nutrition-lab/search';
import { normalizeName } from '../../../../lib/nutrition-lab/text';
import {
  copyForReuse,
  namesPerson,
} from '../../../../lib/plan-discovery/reuse';
import { computeTotals, showKcal } from '../../../../lib/nutrition-lab/totals';
import type { LabFood } from '../../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../../lib/plans/nutrition/types';
import { writeNutritionLab } from '../nutrition-lab-actions';
import { leaveAtOnce } from './leave';
import { loadDraft, type LoadedDoc } from './actions';
import {
  archiveNutritionTemplate,
  saveNutritionTemplateDetails,
} from '../../../../app/(app)/nutrition-template-actions';
import { ago } from './client-words';
import { command, count, countMeals, PINNABLE } from './commands';
import {
  Amount,
  EstimateMark,
  FoodFacts,
  stateText,
  unitName,
} from './foods-ui';
import { loadPicker } from './load';
import { PublishWindow } from './Publish';
import { ShortcutsWindow } from './Shortcuts';
import {
  nameOf,
  newId,
  useLab,
  useLabStore,
  useT,
  type PlanRow,
} from './store';
import { Menu, NumberField, Sky, Window } from './ui';

function useClose() {
  const lab = useLabStore();
  return () => lab.set({ dialog: null });
}

/* ---- Paste ------------------------------------------------------------------------------------ */

type Decision = {
  foodId: string | null;
  quantity: NutritionQuantity | null;
  skip: boolean;
};

export function PasteWindow({
  text: initial,
  mealId,
  sheet,
}: {
  text: string;
  mealId: string | null;
  sheet?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const search = useLab((s) => s.search);
  const context = useLab((s) => s.context);
  const index = useLab((s) => s.index);
  const [text, setText] = useState(initial);
  const [reading, setReading] = useState(initial.trim() !== '');
  const [decisions, setDecisions] = useState<Record<string, Partial<Decision>>>(
    {},
  );
  const meals = useMemo<PasteMeal[]>(
    () => (reading ? readPaste(search, text, context) : []),
    [reading, search, text, context],
  );
  const read = (row: PasteRow): Decision => {
    const own = decisions[row.key] ?? {};
    const sure = row.reason !== 'ambiguous' && row.reason !== 'missing-food';
    const foodId =
      own.foodId !== undefined
        ? own.foodId
        : sure
          ? (row.hits[0]?.id ?? null)
          : null;
    const food = foodId ? index.byId.get(foodId) : undefined;
    const amount = food ? resolveAmount(food, row.line, {}) : null;
    const written =
      row.line.amount !== null && amount?.ok ? amount.quantity : null;
    return {
      foodId,
      quantity: own.quantity !== undefined ? own.quantity : written,
      skip: own.skip ?? false,
    };
  };
  const change = (key: string, patch: Partial<Decision>) =>
    setDecisions((now) => ({ ...now, [key]: { ...now[key], ...patch } }));
  const rows = meals.flatMap((meal) => meal.rows);
  const ready = rows.filter((row) => {
    const d = read(row);
    return !d.skip && d.foodId && d.quantity;
  });
  const open = rows.filter((row) => {
    const d = read(row);
    return !d.skip && !(d.foodId && d.quantity);
  }).length;
  const add = () => {
    const make = (list: PasteRow[]) =>
      list.flatMap((row) => {
        const d = read(row);
        const food = d.foodId ? index.byId.get(d.foodId) : undefined;
        return !d.skip && food && d.quantity
          ? [makeItem(food, d.quantity, newId)]
          : [];
      });
    const { day, view } = lab.get();
    const dayIndex = days(lab.get().doc)[day]?.index ?? 0;
    lab.edit(
      (doc) => {
        let next = doc;
        for (const meal of meals) {
          const items = make(meal.rows);
          if (!items.length) continue;
          if (meal.name || !mealId)
            next = insertMeals(next, dayIndex, [
              {
                ...makeMeal(meal.name ?? t('وجبة جديدة', 'New meal'), newId),
                items,
              },
            ]);
          else next = insertItems(next, mealId, items);
        }
        return next;
      },
      {
        label: 'paste',
        say: t(
          `اتضافت ${count(ready.length)}.`,
          `${ready.length} foods added.`,
        ),
      },
    );
    void view;
    close();
  };
  return (
    <Window
      sheet={sheet}
      wide
      title={t('الزق وجبة أو دايت كامل', 'Paste a meal or a whole diet')}
      description={
        reading
          ? t(
              'راجع كل سطر. مفيش حاجة هتتضاف غير لما تدوس.',
              'Check each line. Nothing is added until you say so.',
            )
          : t(
              'كل أكلة في سطر، وعنوان الوجبة لوحده في سطر.',
              'One food per line, and each meal name on its own line.',
            )
      }
      onClose={close}
      footer={
        reading ? (
          <>
            <button
              type="button"
              className="nx-btn"
              data-kind="quiet"
              onClick={() => setReading(false)}
            >
              {t('عدّل النص', 'Edit the text')}
            </button>
            <span className="nx-quiet" role="status">
              {open > 0 &&
                t(
                  `${open} سطر محتاج قرارك ومش هيتضاف.`,
                  `${open} lines still need you and will be left out.`,
                )}
            </span>
            <button
              type="button"
              className="nx-btn"
              data-kind="primary"
              disabled={!ready.length}
              onClick={add}
            >
              {t(`زوّد ${count(ready.length)}`, `Add ${ready.length} foods`)}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            disabled={!text.trim()}
            onClick={() => setReading(true)}
          >
            {t('اقرا النص', 'Read it')}
          </button>
        )
      }
    >
      {!reading ? (
        <textarea
          autoFocus
          className="nx-pastebox"
          dir="auto"
          value={text}
          aria-label={t('النص', 'Text')}
          placeholder={t(
            'فطار\n3 بيضات\n100 جم جبنة قريش\nرغيف بلدي\n\nغدا\n200 جم فراخ\n250 رز',
            'Breakfast\n3 eggs\n100 g cottage cheese\n\nLunch\n200 g chicken\n250 rice',
          )}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.ctrlKey || event.metaKey) &&
              text.trim()
            )
              setReading(true);
          }}
        />
      ) : (
        <div className="nx-paste">
          {meals.map((meal) => (
            <section key={meal.key}>
              <h4>
                {meal.name ? (
                  <>
                    <Sky name={{ ar: meal.name, en: meal.name }} size={22} />
                    <bdi>{meal.name}</bdi>
                    <small>{t('وجبة جديدة', 'new meal')}</small>
                  </>
                ) : (
                  t('هتتضاف للوجبة المفتوحة', 'Goes into the open meal')
                )}
              </h4>
              <ul>
                {meal.rows.map((row) => (
                  <PasteLine
                    key={row.key}
                    row={row}
                    decision={read(row)}
                    onChange={(patch) => change(row.key, patch)}
                  />
                ))}
              </ul>
            </section>
          ))}
          {!rows.length && (
            <p className="nx-quiet">
              {t('مالقيناش أكل في النص ده.', 'No foods found in this text.')}
            </p>
          )}
        </div>
      )}
    </Window>
  );
}

function PasteLine({
  row,
  decision,
  onChange,
}: {
  row: PasteRow;
  decision: Decision;
  onChange: (patch: Partial<Decision>) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const index = useLab((s) => s.index);
  const search = useLab((s) => s.search);
  const [query, setQuery] = useState<string | null>(null);
  const food = decision.foodId ? index.byId.get(decision.foodId) : undefined;
  const list =
    query === null
      ? []
      : searchFoods(search, query, {}, 6).map((hit) => hit.food);
  const choose = (next: LabFood) => {
    const amount = resolveAmount(next, row.line, {});
    onChange({
      foodId: next.id,
      quantity: row.line.amount !== null && amount.ok ? amount.quantity : null,
    });
    setQuery(null);
  };
  const reason = decision.skip
    ? t('مش هتتضاف', 'Left out')
    : !food
      ? row.reason === 'missing-food'
        ? t('مش في المكتبة', 'Not in the library')
        : t('أكتر من أكلة ممكنة', 'More than one possible food')
      : !decision.quantity
        ? row.line.amount === null
          ? t('الكمية ناقصة', 'Amount missing')
          : t('الوحدة مالهاش وزن متسجل', 'That unit has no recorded weight')
        : row.reason === 'probable' && decision.foodId === row.hits[0]?.id
          ? t('غالبًا هي دي', 'Probably this one')
          : null;
  return (
    <li
      data-state={
        decision.skip ? 'skip' : food && decision.quantity ? 'ok' : 'ask'
      }
    >
      <p dir="auto">{row.text}</p>
      <div>
        <Menu
          align="start"
          label={t('الأكلة', 'Food')}
          trigger={
            <button
              type="button"
              className="nx-foodpick"
              disabled={decision.skip}
            >
              <bdi>
                {food
                  ? nameOf(food.names, locale)
                  : t('اختار الأكلة', 'Pick the food')}
              </bdi>
              <ChevronDown size={14} aria-hidden />
            </button>
          }
          items={[
            ...row.hits.map((hit) => ({
              id: hit.id,
              label: nameOf(hit.names, locale),
              checked: hit.id === decision.foodId,
              run: () => choose(hit),
            })),
            ...(row.hits.length ? [{ id: 'line', line: true as const }] : []),
            {
              id: 'search',
              icon: <Search size={15} />,
              label: t('دوّر باسم تاني', 'Search another name'),
              run: () => setQuery(row.line.query),
            },
          ]}
        />
        {food && (
          <span className="nx-qty">
            <NumberField
              label={t('الكمية', 'Amount')}
              value={decision.quantity?.value ?? ''}
              allowEmpty
              placeholder="—"
              readOnly={decision.skip}
              step={food.practical?.step ?? 5}
              onValue={(value) =>
                onChange({
                  quantity: value
                    ? {
                        value,
                        unit: decision.quantity?.unit ?? {
                          kind: 'basis',
                          value: food.basis,
                        },
                      }
                    : null,
                })
              }
            />
            <span className="nx-unit">
              {unitName(
                food,
                decision.quantity ?? {
                  value: '1',
                  unit: { kind: 'basis', value: food.basis },
                },
                locale,
              )}
            </span>
          </span>
        )}
        {reason && <small>{reason}</small>}
        <button
          type="button"
          className="nx-link"
          onClick={() => onChange({ skip: !decision.skip })}
        >
          {decision.skip ? t('رجّعها', 'Put back') : t('سيبها', 'Leave out')}
        </button>
      </div>
      {query !== null && (
        <div className="nx-findfood">
          <label className="nx-field-search">
            <Search size={15} aria-hidden />
            <input
              autoFocus
              type="text"
              dir="auto"
              value={query}
              aria-label={t('اسم الأكلة', 'Food name')}
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && list[0]) {
                  event.preventDefault();
                  choose(list[0]);
                }
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setQuery(null);
                }
              }}
            />
          </label>
          <ul>
            {list.map((hit) => (
              <li key={hit.id}>
                <button type="button" onClick={() => choose(hit)}>
                  <bdi>{nameOf(hit.names, locale)}</bdi>
                  <EstimateMark food={hit} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/* ---- This client's own versions, and the coach's recent meals ------------------------------------------------------------------------------ */

type From =
  | { type: 'plan' | 'revision'; id: string; label: string; hint: string }
  | { type: 'recent'; id: string; label: string; hint: string };

export function BorrowWindow({
  source,
  sheet,
}: {
  source?: { type: 'plan' | 'revision'; id: string };
  sheet?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const { locale, workspaceId } = lab.get().init;
  const close = useClose();
  const plans = useLab((s) => s.plans);
  const planId = useLab((s) => s.planId);
  const revisions = useLab((s) => s.revisions);
  const memory = useLab((s) => s.memory);
  const index = useLab((s) => s.index);
  const [active, setActive] = useState<string | null>(
    source ? `${source.type}:${source.id}` : null,
  );
  const [loaded, setLoaded] = useState<Record<string, LoadedDoc | null>>({});
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');

  const sources = useMemo<From[]>(
    () => [
      ...(memory?.meals.length
        ? [
            {
              type: 'recent' as const,
              id: 'mine',
              label: t('وجباتك الأخيرة', 'Your recent meals'),
              hint: t('من شغلك إنت', 'From your own work'),
            },
          ]
        : []),
      ...revisions
        .filter((row) => row.id)
        .map((row) => ({
          type: 'revision' as const,
          id: row.id,
          label: t(`نسخة ${row.number}`, `Version ${row.number}`),
          hint: ago(row.at, t, locale),
        })),
      ...plans
        .filter((plan) => plan.id !== planId)
        .map((plan) => ({
          type: 'plan' as const,
          id: plan.id,
          label:
            nameOf(plan.title, locale) || t('خطة من غير اسم', 'Untitled plan'),
          hint: ago(plan.editedAt, t, locale),
        })),
    ],
    [memory, revisions, plans, planId, t, locale],
  );
  const keyOf = (from: From) => `${from.type}:${from.id}`;
  const current =
    sources.find((from) => keyOf(from) === active) ?? sources[0] ?? null;
  const currentKey = current ? keyOf(current) : null;

  useEffect(() => {
    if (
      !current ||
      !currentKey ||
      current.type === 'recent' ||
      currentKey in loaded
    )
      return;
    let live = true;
    const request =
      current.type === 'plan'
        ? loadDraft(workspaceId, current.id)
        : lab.readRevision(current.id);
    request
      .catch(() => null)
      .then((doc) => {
        if (!live) return;
        if (doc) lab.learn(foodsFromEntries(doc.entries));
        setLoaded((now) => ({ ...now, [currentKey]: doc }));
      });
    return () => {
      live = false;
    };
  }, [current, currentKey, loaded, workspaceId, planId, lab]);

  const all: { key: string; day: string | null; meal: LabMeal }[] =
    useMemo(() => {
      if (!current || !currentKey) return [];
      if (current.type === 'recent')
        return (memory?.meals ?? []).map((entry, i) => ({
          key: `recent:${i}`,
          day: null,
          meal: {
            id: `recent:${i}`,
            name: entry.name,
            note: null,
            recipeUrl: null,
            items: entry.items.map((item, j) => ({
              id: `recent:${i}:${j}`,
              ...item,
              note: null,
              alternatives: [],
            })),
          },
        }));
      const doc = loaded[currentKey]?.doc;
      return doc
        ? days(doc).flatMap((day) =>
            day.meals.map((meal) => ({
              key: `${currentKey}:${meal.id}`,
              day: day.name ? nameOf(day.name, locale) : null,
              meal,
            })),
          )
        : [];
    }, [current, currentKey, loaded, memory, locale]);
  const wanted = normalizeName(query);
  const meals = wanted
    ? all.filter(({ meal }) =>
        [
          nameOf(meal.name, locale),
          ...meal.items.map((item) =>
            nameOf(
              index.byKey.get(foodKey(item.foodId, item.foodVersion))?.names,
              locale,
            ),
          ),
        ].some((text) => normalizeName(text).includes(wanted)),
      )
    : all;
  const waiting =
    current !== null && current.type !== 'recent' && !(currentKey! in loaded);
  const add = () => {
    const picked = meals.filter((entry) => chosen.has(entry.key));
    if (!picked.length) return;
    const dayIndex = days(lab.get().doc)[lab.get().day]?.index ?? 0;
    lab.edit(
      (doc) =>
        insertMeals(
          doc,
          dayIndex,
          picked.map((entry) => copyMeal(entry.meal, newId)),
        ),
      {
        label: 'borrow',
        say: t(
          `اتضافت ${countMeals(picked.length)}.`,
          `${picked.length} meals added.`,
        ),
      },
    );
    close();
  };
  return (
    <Window
      sheet={sheet}
      wide
      title={t('هات وجبة', 'Bring a meal')}
      description={t(
        'هتتضاف في آخر اليوم المفتوح. مفيش حاجة هتتمسح.',
        'Added at the end of the open day. Nothing is replaced.',
      )}
      onClose={close}
      footer={
        <>
          <button
            type="button"
            className="nx-btn"
            data-kind="quiet"
            disabled={!meals.length}
            onClick={() =>
              setChosen(
                chosen.size === meals.length
                  ? new Set()
                  : new Set(meals.map((entry) => entry.key)),
              )
            }
          >
            {chosen.size === meals.length && meals.length
              ? t('الغي الكل', 'Clear all')
              : t('اختار الكل', 'Select all')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            disabled={!chosen.size}
            onClick={add}
          >
            {chosen.size
              ? t(`زوّد ${countMeals(chosen.size)}`, `Add ${chosen.size} meals`)
              : t('زوّد', 'Add')}
          </button>
        </>
      }
    >
      <div className="nx-borrow" data-one={sources.length < 2 || undefined}>
        <ul role="listbox" aria-label={t('من فين', 'From where')}>
          {sources.map((from) => (
            <li
              key={keyOf(from)}
              role="option"
              tabIndex={0}
              aria-selected={keyOf(from) === currentKey}
              onClick={() => {
                setActive(keyOf(from));
                setChosen(new Set());
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                setActive(keyOf(from));
                setChosen(new Set());
              }}
            >
              <bdi>{from.label}</bdi>
              <small>{from.hint}</small>
            </li>
          ))}
        </ul>
        <div aria-busy={waiting}>
          {all.length > 4 && (
            <label className="nx-field-search">
              <Search size={15} aria-hidden />
              <input
                type="text"
                dir={query ? 'auto' : undefined}
                value={query}
                placeholder={t(
                  'دوّر باسم الوجبة أو الأكل',
                  'Search by meal or food',
                )}
                aria-label={t('دوّر في الوجبات', 'Search meals')}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            </label>
          )}
          {!sources.length && (
            <p className="nx-quiet">
              {t(
                'لسه مفيش خطط أو قوالب تاخد منها.',
                'There are no other plans or templates yet.',
              )}
            </p>
          )}
          {waiting && <p className="nx-quiet">{t('بنفتحها…', 'Opening…')}</p>}
          {!waiting && current && !meals.length && (
            <p className="nx-quiet">
              {loaded[currentKey!] === null
                ? t(
                    'معرفناش نفتحها. جرّب تاني.',
                    'It could not be opened. Try again.',
                  )
                : t('مفيهاش وجبات.', 'It has no meals.')}
            </p>
          )}
          {meals.map((entry) => {
            const on = chosen.has(entry.key);
            let kcal = 0;
            for (const item of entry.meal.items) {
              const food = index.byKey.get(
                foodKey(item.foodId, item.foodVersion),
              );
              const amount = food && basisAmount(food, item.quantity);
              if (food && amount) kcal += (food.per100.kcal * amount) / 100;
            }
            return (
              <button
                key={entry.key}
                type="button"
                role="checkbox"
                aria-checked={on}
                className="nx-borrow-meal"
                onClick={() => {
                  const next = new Set(chosen);
                  if (!next.delete(entry.key)) next.add(entry.key);
                  setChosen(next);
                }}
              >
                <Sky name={entry.meal.name} size={28} />
                <span>
                  <strong dir="auto">
                    {nameOf(entry.meal.name, locale)}
                    {entry.day && <small>{entry.day}</small>}
                  </strong>
                  <span>
                    {entry.meal.items.map((item, i) => {
                      const food = index.byKey.get(
                        foodKey(item.foodId, item.foodVersion),
                      );
                      return (
                        <span key={item.id}>
                          {i > 0 && t('، ', ', ')}
                          <Amount food={food} quantity={item.quantity} />{' '}
                          <bdi>
                            {food
                              ? nameOf(food.names, locale)
                              : t('أكلة مش متاحة', 'unavailable')}
                          </bdi>
                        </span>
                      );
                    })}
                  </span>
                </span>
                <bdi dir="ltr">{showKcal(kcal)}</bdi>
              </button>
            );
          })}
        </div>
      </div>
    </Window>
  );
}

/* ---- Template, shortcuts, quick actions, conflict ------------------------------------------------ */

/** A template is for everybody, so what belongs to this client stays behind: notes, targets and their name. */
export function TemplateWindow({
  size,
  sheet,
}: {
  size?: number;
  sheet?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const { locale, clientName } = lab.get().init;
  /* From another template there is nobody to protect: its notes were written for everybody. */
  const template = useLab((s) => s.template);
  const [name, setName] = useState(() => {
    const { title } = lab.get().doc;
    if (lab.get().template) {
      const own = nameOf(title, locale);
      return own
        ? `${own} ${size ? showKcal(size) : t('(نسخة)', '(copy)')}`.slice(
            0,
            120,
          )
        : '';
    }
    return title && !namesPerson(clientName)(title)
      ? nameOf(title, locale)
      : '';
  });
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const doc = useLab((s) => s.history.present);
  const key = useRef(newId());
  const personal =
    Boolean(doc.notes) ||
    days(doc).some(
      (day) =>
        Boolean(day.note) ||
        Boolean(day.targets) ||
        day.meals.some(
          (meal) => meal.note || meal.items.some((item) => item.note),
        ),
    );
  const save = async () => {
    setState('busy');
    const document: Doc = {
      ...copyForReuse(doc, {
        scope: { kind: 'plan' },
        fromClient: !template,
        clientName: template ? undefined : clientName,
      }),
      title: { ar: name.trim(), en: name.trim() },
    };
    const result = await writeNutritionLab({
      mode: 'template',
      workspaceId: lab.get().init.workspaceId,
      version: 0,
      published: 0,
      operationKey: key.current,
      title: name.trim(),
      document,
      ...(template ? {} : { fromClient: lab.get().init.clientId }),
    }).catch(() => null);
    if (result?.status === 'ok') {
      /* The new one starts with what this one is for. Without it the food is saved all the same. */
      if (template && 'id' in result && result.id)
        await saveNutritionTemplateDetails({
          workspaceId: lab.get().init.workspaceId,
          templateId: result.id,
          revision: 0,
          name: name.trim(),
          goal: template.goal,
          tags: template.tags,
        }).catch(() => null);
      close();
      lab.notify(
        t(`القالب «${name.trim()}» اتحفظ.`, `Template “${name.trim()}” saved.`),
      );
    } else setState('failed');
  };
  return (
    <Window
      sheet={sheet}
      title={
        template
          ? t('احفظه قالب جديد', 'Save as a new template')
          : t('احفظ الخطة قالب', 'Save this plan as a template')
      }
      description={
        template
          ? t(
              'بالكميات اللي قدامك دلوقتي. القالب المفتوح مش هيتحفظ عليه حاجة.',
              'With the amounts you see now. Nothing is saved on the open template.',
            )
          : t('الخطة نفسها مش هتتغير.', 'The plan itself does not change.')
      }
      onClose={close}
      footer={
        <>
          {state === 'failed' && (
            <span role="alert">
              {t('ما اتحفظش. جرّب تاني.', 'Not saved. Try again.')}
            </span>
          )}
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            disabled={!name.trim() || state === 'busy'}
            onClick={() => void save()}
          >
            {t('احفظ القالب', 'Save template')}
          </button>
        </>
      }
    >
      <label className="nx-textfield">
        <span>{t('اسم القالب', 'Template name')}</span>
        <input
          autoFocus
          type="text"
          dir="auto"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </label>
      {personal && !template && (
        <p className="nx-quiet">
          {t(
            'الأكل بس هو اللي بيروح مع القالب. الملاحظات والهدف بيفضلوا مع العميل ده.',
            'Only the food goes with the template. Notes and targets stay with this client.',
          )}
        </p>
      )}
    </Window>
  );
}

function KeysWindow() {
  return <ShortcutsWindow onClose={useClose()} />;
}

export function ActionsWindow({ sheet }: { sheet?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const pinned = useLab((s) => s.settings.quickActions);
  return (
    <Window
      sheet={sheet}
      title={t('أزرار الأكلة السريعة', 'Quick actions on foods')}
      description={t(
        'اختار لحد 3 تظهر على كل أكلة. الباقي بيفضل في القايمة.',
        'Choose up to 3 to show on every food. The rest stay in the menu.',
      )}
      onClose={close}
    >
      <ul className="nx-pins">
        {PINNABLE.map((id) => {
          const entry = command(id);
          const on = pinned.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={!on && pinned.length >= 3}
                onClick={() =>
                  lab.changeSettings((settings) => ({
                    ...settings,
                    quickActions: on
                      ? settings.quickActions.filter(
                          (entryId) => entryId !== id,
                        )
                      : [...settings.quickActions, id].slice(0, 3),
                  }))
                }
              >
                <entry.icon size={16} aria-hidden />
                {t(entry.ar, entry.en)}
              </button>
            </li>
          );
        })}
      </ul>
    </Window>
  );
}

/** Another page was asked for while the template has an edit that only this device knows. */
export function LeaveWindow({
  href,
  sheet,
}: {
  href: string;
  sheet?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const mine = useLab((s) => s.history.present);
  const index = useLab((s) => s.index);
  const kept = useLab((s) => s.kept);
  const kcal = (doc: Doc) =>
    showKcal(computeTotals(doc, index).days[0]?.all.kcal ?? 0);
  const { planId } = lab.get();
  const out = () => {
    lab.leave();
    if (sheet) leaveAtOnce();
    router.push(href);
  };
  return (
    <Window
      sheet={sheet}
      title={t('تسيب القالب من غير ما تحفظه؟', 'Leave without saving?')}
      description={
        kept
          ? t(
              'تعديلك هيفضل على الجهاز ده بس، وهيرجعلك لما تفتح القالب تاني.',
              'Your edit stays on this device only, and comes back when you open the template again.',
            )
          : t(
              'تعديلك هيضيع لو سبت القالب دلوقتي.',
              'Your edit will be lost if you leave the template now.',
            )
      }
      onClose={close}
      footer={
        <>
          <button type="button" className="nx-btn" onClick={close}>
            {t('خليني هنا', 'Stay')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-testid="nx-leave"
            onClick={() => {
              void lab.flush();
              close();
              out();
            }}
          >
            {t('سيبه', 'Leave')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            data-testid="nx-save-leave"
            autoFocus
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              /* When it cannot be saved the lab says why, and the coach is still here to see it. */
              close();
              if (await lab.saveTemplate()) out();
            }}
          >
            {t('احفظ واخرج', 'Save and leave')}
          </button>
        </>
      }
    >
      <dl className="nx-reads">
        {planId && (
          <div>
            <dt>{t('المحفوظ', 'Saved')}</dt>
            <dd>
              <bdi dir="ltr">{kcal(lab.saved())}</bdi> {t('سعرة', 'kcal')}
            </dd>
          </div>
        )}
        <div>
          <dt>{t('تعديلك', 'Your edit')}</dt>
          <dd>
            <bdi dir="ltr">{kcal(mine)}</bdi> {t('سعرة', 'kcal')}
          </dd>
        </div>
      </dl>
    </Window>
  );
}

/** A template leaves the library, and stays in its archive. The plans made from it do not change. */
export function ArchiveWindow({ sheet }: { sheet?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const router = useRouter();
  const { locale, base, workspaceId } = lab.get().init;
  const title = useLab((s) => s.doc.title);
  const uses = useLab((s) => s.template?.uses ?? 0);
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'stale'>(
    'idle',
  );
  const key = useRef(newId());
  const go = async () => {
    const { planId } = lab.get();
    if (!planId) return;
    setState('busy');
    const done = await archiveNutritionTemplate({
      workspaceId,
      templateId: planId,
      version: lab.draftVersion(),
      operationKey: key.current,
    }).catch(() => ({ status: 'failed' as const }));
    if (done.status !== 'ok')
      return setState(done.status === 'stale' ? 'stale' : 'failed');
    close();
    lab.leave();
    router.push(base);
  };
  return (
    <Window
      sheet={sheet}
      title={t('تأرشف القالب ده؟', 'Archive this template?')}
      description={t(
        'هيخرج من القوالب، وتقدر ترجّعه من الأرشيف في أي وقت.',
        'It leaves the templates. You can bring it back from the archive at any time.',
      )}
      onClose={close}
      footer={
        <>
          {(state === 'failed' || state === 'stale') && (
            <span role="alert">
              {state === 'stale'
                ? t(
                    'حد حفظ نسخة جديدة منه دلوقتي. افتحه وشوفها الأول.',
                    'Someone just saved a new version. Open it and look first.',
                  )
                : t('ما اتأرشفش. جرّب تاني.', 'Not archived. Try again.')}
            </span>
          )}
          <button type="button" className="nx-btn" onClick={close} autoFocus>
            {t('خليه', 'Keep it')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            data-testid="nx-archive-yes"
            disabled={state === 'busy'}
            onClick={() => void go()}
          >
            <Archive size={16} aria-hidden />
            {t('أرشفه', 'Archive')}
          </button>
        </>
      }
    >
      <dl className="nx-reads">
        <div>
          <dt>{t('القالب', 'Template')}</dt>
          <dd>
            <bdi>{nameOf(title, locale)}</bdi>
          </dd>
        </div>
        {uses > 0 && (
          <div>
            <dt>{t('خطط العملاء اللي منه', 'Plans made from it')}</dt>
            <dd>{t('زي ما هي', 'Stay as they are')}</dd>
          </div>
        )}
      </dl>
    </Window>
  );
}

/** A plan the client never got is put away, after one question. It can be brought back from the message that follows. */
export function DiscardWindow({
  plan,
  sheet,
}: {
  plan: PlanRow;
  sheet?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const close = useClose();
  const router = useRouter();
  const { locale } = lab.get().init;
  const here = useLab((s) => s.planId === plan.id);
  const doc = useLab((s) => s.history.present);
  const [busy, setBusy] = useState(false);
  const list = here ? days(doc) : null;
  const foods = list?.reduce(
    (sum, day) => sum + day.meals.reduce((n, meal) => n + meal.items.length, 0),
    0,
  );
  const name =
    nameOf(here ? doc.title : plan.title, locale) ||
    t('خطة من غير اسم', 'Untitled plan');
  const go = async () => {
    setBusy(true);
    const next = await lab.discard(plan);
    close();
    if (typeof next !== 'string') return;
    router.replace(next, { scroll: false });
    /* When it was the only plan the address stays the same, and only its content is new. */
    router.refresh();
  };
  return (
    <Window
      sheet={sheet}
      title={t('ترمي المسودة دي؟', 'Discard this draft?')}
      description={t(
        'العميل ما شافهاش قبل كده. لو غيّرت رأيك تقدر ترجّعها من الرسالة اللي هتظهر بعدها.',
        'The client never saw it. If you change your mind, bring it back from the message that follows.',
      )}
      onClose={close}
      footer={
        <>
          <button type="button" className="nx-btn" onClick={close} autoFocus>
            {t('خليها', 'Keep it')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="danger"
            data-testid="nx-discard-yes"
            disabled={busy}
            onClick={() => void go()}
          >
            <Trash2 size={16} aria-hidden />
            {busy ? t('ثانية…', 'One moment…') : t('ارميها', 'Discard')}
          </button>
        </>
      }
    >
      <dl className="nx-reads">
        <div>
          <dt>{t('الخطة', 'Plan')}</dt>
          <dd>
            <bdi>{name}</bdi>
          </dd>
        </div>
        {list && (
          <div>
            <dt>{t('فيها', 'It holds')}</dt>
            <dd>
              {t(
                `${list.length > 1 ? `${list.length} أيام، ` : ''}${foods} أكلة`,
                `${list.length > 1 ? `${list.length} days, ` : ''}${foods} foods`,
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>{t('آخر تعديل', 'Last edit')}</dt>
          <dd>{ago(plan.editedAt, t, locale)}</dd>
        </div>
      </dl>
    </Window>
  );
}

/**
 * The server takes no more changes of the open plan: it was put away somewhere else, or it is no longer this coach's to
 * change. Closing the window leaves the work on the screen, and the state beside the name leads back here.
 */
export function GoneWindow({ sheet }: { sheet?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const router = useRouter();
  const seen = useLab((s) => s.revisions.length > 0);
  const why = useLab((s) => s.barred) ?? 'either';
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const away = why === 'access';
  return (
    <Window
      sheet={sheet}
      title={
        away
          ? t(
              'مابقاش مسموحلك تعدّل الخطة دي',
              'You can no longer change this plan',
            )
          : t('الخطة دي مابقتش مفتوحة للتعديل', 'This plan is no longer open')
      }
      description={
        away
          ? t(
              'صلاحيتك في المساحة دي اتغيرت، فآخر تعديل ما اتحفظش. كلّم صاحب المساحة، ولو رجعت احفظ من هنا.',
              'Your access to this workspace changed, so your last change was not saved. Ask its owner. If it comes back, save from here.',
            )
          : why === 'gone'
            ? t(
                'اترمت من مكان تاني. شغلك لسه هنا.',
                'It was discarded somewhere else. Your work is still here.',
              )
            : t(
                'يا إما اترمت من مكان تاني، يا إما صلاحيتك على العميل اتغيرت. شغلك لسه هنا.',
                'It was discarded somewhere else, or your access to this client changed. Your work is still here.',
              )
      }
      onClose={() => lab.set({ dialog: null })}
      footer={
        <>
          <button
            type="button"
            className="nx-btn"
            onClick={() => {
              lab.set({ dialog: null });
              if (away) return router.push('/clients');
              router.replace(lab.get().init.base, { scroll: false });
              router.refresh();
            }}
          >
            {away
              ? t('ارجع للعملاء', 'Back to clients')
              : t('سيبها وافتح خطة تانية', 'Leave it, open another plan')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            disabled={state === 'busy'}
            onClick={async () => {
              setState('busy');
              if (away) {
                lab.set({ dialog: null });
                return void lab.flush();
              }
              if (!(await lab.comeBack())) setState('failed');
            }}
          >
            {away
              ? t('جرّب تحفظ تاني', 'Try saving again')
              : t('رجّعها واحفظ شغلي', 'Bring it back with my work')}
          </button>
        </>
      }
    >
      <p className="nx-quiet" role={state === 'failed' ? 'alert' : undefined}>
        {state === 'failed'
          ? t(
              'ما رجعتش. ممكن تكون صلاحيتك على العميل ده اتغيرت.',
              'It did not come back. Your access to this client may have changed.',
            )
          : seen
            ? t(
                'العميل لسه عنده آخر نسخة اتنشرت.',
                'The client still has the last published version.',
              )
            : t('العميل ما شافهاش.', 'The client has not seen it.')}
      </p>
    </Window>
  );
}

export function ConflictWindow() {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const dialog = useLab((s) => s.dialog);
  const mine = useLab((s) => s.history.present);
  const index = useLab((s) => s.index);
  if (dialog?.kind !== 'conflict') return null;
  const total = (doc: Doc) => computeTotals(doc, index).days[0]?.all.kcal ?? 0;
  const foods = dialog.conflicts
    .filter((conflict) => conflict.kind === 'food')
    .map((conflict) => {
      const item = [mine, dialog.theirs]
        .flatMap((doc) =>
          days(doc).flatMap((day) => day.meals.flatMap((meal) => meal.items)),
        )
        .find((entry) => entry.id === conflict.id);
      return item
        ? nameOf(
            index.byKey.get(foodKey(item.foodId, item.foodVersion))?.names,
            locale,
          )
        : '';
    })
    .filter(Boolean);
  return (
    <Window
      title={t('الخطة اتعدلت من مكان تاني', 'This plan was edited elsewhere')}
      description={
        foods.length
          ? t(
              `نفس الأكل اتغير في المكانين: ${[...new Set(foods)].join('، ')}. باقي التعديلات اتجمعت.`,
              `The same foods changed in both places: ${[...new Set(foods)].join(', ')}. Everything else is combined.`,
            )
          : t(
              'التعديلين مختلفين ومينفعش يتجمعوا لوحدهم.',
              'The two edits are too different to combine.',
            )
      }
      onClose={() => undefined}
      footer={
        <>
          <button
            type="button"
            className="nx-btn"
            onClick={() => lab.resolveConflict('theirs')}
          >
            {t('خد النسخة التانية', 'Use the other version')}
          </button>
          <button
            type="button"
            className="nx-btn"
            data-kind="primary"
            onClick={() => lab.resolveConflict('mine')}
          >
            {t('خلي تعديلاتي', 'Keep my edits')}
          </button>
        </>
      }
    >
      <dl className="nx-reads">
        <div>
          <dt>{t('نسختك', 'Yours')}</dt>
          <dd>
            <bdi dir="ltr">{showKcal(total(mine))}</bdi> {t('سعرة', 'kcal')}
          </dd>
        </div>
        <div>
          <dt>{t('النسخة التانية', 'The other one')}</dt>
          <dd>
            <bdi dir="ltr">{showKcal(total(dialog.theirs))}</bdi>{' '}
            {t('سعرة', 'kcal')}
          </dd>
        </div>
      </dl>
    </Window>
  );
}

/** One food's numbers and where they come from. */
function FoodWindow({ food, sheet }: { food: LabFood; sheet?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  return (
    <Window
      title={nameOf(food.names, lab.get().init.locale)}
      description={stateText(food, t) ?? undefined}
      sheet={sheet}
      onClose={() => lab.set({ dialog: null })}
    >
      <FoodFacts food={food} />
    </Window>
  );
}

/** Loaded when it is first reached for, so opening a client does not wait for it. */
const PickerDialog = dynamic(loadPicker, { ssr: false });
const GiveWindow = dynamic(() => import('./Give').then((it) => it.GiveWindow), {
  ssr: false,
});
export function Dialogs({ sheet }: { sheet?: boolean }) {
  const dialog = useLab((s) => s.dialog);
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'publish':
      return <PublishWindow sheet={sheet} />;
    case 'paste':
      return (
        <PasteWindow text={dialog.text} mealId={dialog.mealId} sheet={sheet} />
      );
    case 'borrow':
      return <BorrowWindow source={dialog.source} sheet={sheet} />;
    case 'picker':
      return <PickerDialog to={dialog.to} />;
    case 'leave':
      return <LeaveWindow href={dialog.href} sheet={sheet} />;
    case 'template':
      return <TemplateWindow size={dialog.size} sheet={sheet} />;
    case 'archive':
      return <ArchiveWindow sheet={sheet} />;
    case 'assign':
      return <GiveWindow from={dialog.from} />;
    case 'shortcuts':
      return <KeysWindow />;
    case 'actions':
      return <ActionsWindow sheet={sheet} />;
    case 'food':
      return <FoodWindow food={dialog.food} sheet={sheet} />;
    case 'discard':
      return <DiscardWindow plan={dialog.plan} sheet={sheet} />;
    case 'gone':
      return <GoneWindow sheet={sheet} />;
    case 'conflict':
      return <ConflictWindow />;
  }
}
