'use client';

/* One food. A row reads as a sentence and edits in place. */
import {
  Check,
  ChevronDown,
  GripVertical,
  Info,
  MoreHorizontal,
  StickyNote,
} from 'lucide-react';
import { memo, useMemo, useRef, useState } from 'react';
import { foodKey } from '../../../../lib/nutrition-lab/foods';
import {
  convertUnit,
  days,
  MAX_ALTERNATIVES,
  moveItems,
  setItemNote,
  setQuantity,
} from '../../../../lib/nutrition-lab/ops';
import { toQuantityString } from '../../../../lib/nutrition-lab/text';
import { showGrams, showKcal } from '../../../../lib/nutrition-lab/totals';
import type { NutritionItem } from '../../../../lib/plans/nutrition/types';
import { command, focusAdd, focusAmount, focusRow, toArabic } from './commands';
import { startDrag } from './drag';
import { Count, Scrub } from './kit';
import {
  Estimate,
  mainMacro,
  MACROS,
  unitAlone,
  unitName,
  unitsOf,
  useFacts,
} from './foods-ui';
import { nameOf, useLab, useLabStore, useT } from './store';
import {
  AlternativeRow,
  alternativeGap,
  Ideas,
  STALE,
  SwapPanel,
} from './Swap';
import {
  RightClick,
  IconButton,
  To,
  Menu,
  NoteField,
  type MenuItem,
} from './ui';

/** Parts of a line that have something of their own to do. */
const BUSY = 'button, input, textarea, a, [role="menu"], .nx-qty';

/** The quick actions lie over the end of the name's cell. They stay away when words are already there. */
function fitQuick(row: HTMLElement) {
  const quick = row.querySelector<HTMLElement>('.nx-quick');
  const words = row.querySelector('.nx-name');
  if (!quick || !words) return;
  const at = quick.getBoundingClientRect();
  if (!at.width) return;
  const range = document.createRange();
  const texts = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  let crowded = false;
  while (!crowded && texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    crowded = [...range.getClientRects()].some(
      (box) =>
        box.width > 1 &&
        box.right > at.left - 4 &&
        box.left < at.right + 4 &&
        box.bottom > at.top &&
        box.top < at.bottom,
    );
  }
  quick.toggleAttribute('data-crowded', crowded);
}

export const FoodRow = memo(function FoodRow({
  item,
  mealId,
  detailed,
  openAlternatives,
}: {
  item: NutritionItem;
  mealId: string;
  detailed: boolean;
  /** Meal view shows alternatives in full; day view only counts them. */
  openAlternatives: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const food = useLab((s) =>
    s.index.byKey.get(foodKey(item.foodId, item.foodVersion)),
  );
  const facts = useFacts(item.foodId);
  const byKey = useLab((s) => s.index.byKey);
  const kcal = useLab((s) => s.totals.items[item.id]?.kcal);
  const protein = useLab((s) => s.totals.items[item.id]?.protein);
  const carbs = useLab((s) => s.totals.items[item.id]?.carbs);
  const fat = useLab((s) => s.totals.items[item.id]?.fat);
  const share = useLab((s) => {
    if (!s.lens) return 0;
    const all = s.totals.days[s.day]?.all[s.lens] ?? 0;
    const own = Number(s.totals.items[item.id]?.[s.lens] ?? 0);
    return all > 0 ? Math.round((own / all) * 1000) / 10 : 0;
  });
  const lens = useLab((s) => s.lens);
  const cursor = useLab((s) => s.cursor === item.id);
  const selected = useLab((s) => s.selected.has(item.id));
  const swap = useLab((s) => (s.swap?.itemId === item.id ? s.swap.mode : null));
  const noteOpen = useLab((s) => s.noteOpen === item.id);
  const disliked = useLab((s) => s.context.disliked?.has(item.foodId) ?? false);
  const change = useLab((s) =>
    s.proposal?.changes.find((entry) => entry.id === item.id),
  );
  /* Those that change answer one after the other, from the top of the day down. */
  const order = useLab((s) =>
    s.proposal
      ? Math.max(
          0,
          s.proposal.changes.findIndex((entry) => entry.id === item.id),
        )
      : 0,
  );
  /* The old amount leaves as it came, so it is still known while it goes. */
  const [before, setBefore] = useState<string | null>(null);
  if (change && change.from !== before) setBefore(change.from);
  const proposing = useLab((s) => s.proposal !== null);
  const pinned = useLab((s) => s.settings.quickActions);
  const name = food
    ? nameOf(food.names, locale)
    : t('أكلة مش متاحة', 'Unavailable food');
  const values = { protein, carbs, fat };
  const grabbed = useRef<{ x: number; y: number } | null>(null);
  /* Only the macro this food is really for has a colour. */
  const main = mainMacro({
    kcal: Number(kcal ?? 0),
    protein: Number(protein ?? 0),
    carbs: Number(carbs ?? 0),
    fat: Number(fat ?? 0),
  });

  const stale = useMemo(
    () =>
      item.alternatives.some((alt) => {
        const gap = alternativeGap(item, alt, byKey);
        return gap !== null && Math.abs(gap.off) > STALE;
      }),
    [item, byKey],
  );

  const act = (id: string) => {
    lab.set({ cursor: item.id });
    command(id).run(lab);
  };
  const items = (): MenuItem[] => {
    const state = lab.get();
    const many = state.selected.has(item.id) && state.selected.size > 1;
    const ids = many ? state.selected : new Set([item.id]);
    return [
      ...['swap', 'alternative', 'note'].map((id) => entry(id)),
      { id: 'l1', line: true },
      {
        id: 'move',
        label: t('انقلها لـ', 'Move to'),
        icon: <GripVertical size={15} />,
        items: days(state.doc).flatMap((day) =>
          day.meals
            .filter((meal) => meal.id !== mealId)
            .map((meal) => ({
              id: meal.id,
              label: day.name
                ? `${nameOf(meal.name, locale)}، ${nameOf(day.name, locale)}`
                : nameOf(meal.name, locale),
              run: () =>
                lab.edit((doc) => moveItems(doc, ids, meal.id), {
                  label: 'move',
                  say: t(
                    `اتنقلت ${toArabic(nameOf(meal.name, locale))}.`,
                    `Moved to ${nameOf(meal.name, locale)}.`,
                  ),
                }),
            })),
        ),
      },
      entry('duplicate'),
      entry('copy'),
      entry('favourite'),
      ...(facts?.origin
        ? [
            {
              id: 'about',
              label: t('عن الأكلة', 'About this food'),
              icon: <Info size={15} />,
              run: () => lab.set({ dialog: { kind: 'food', food: facts } }),
            },
          ]
        : []),
      { id: 'l2', line: true },
      entry('delete'),
    ];
  };
  const entry = (id: string): MenuItem => {
    const c = command(id);
    return {
      id,
      label: t(c.ar, c.en),
      icon: <c.icon size={15} />,
      combo: c.combo,
      danger: id === 'delete',
      run: () => act(id),
    };
  };

  const next = (back: boolean) => {
    const rows = [
      ...document.querySelectorAll<HTMLElement>('.nx-sheet [data-row]'),
    ];
    const at = rows.findIndex((row) => row.dataset.row === item.id);
    const other = rows[at + (back ? -1 : 1)];
    if (
      other &&
      other.closest('[data-meal]') === rows[at]?.closest('[data-meal]')
    )
      focusAmount(other.dataset.row!);
    else if (!back) focusAdd(mealId);
  };

  const alternatives = item.alternatives.length;
  const units = food ? unitsOf(food, item.quantity) : [];
  const unit = unitName(food, item.quantity, locale);

  return (
    <li
      className="nx-item"
      data-flip={item.id}
      data-swapping={swap ? '' : undefined}
      data-selected={selected || undefined}
    >
      <RightClick
        items={items}
        label={t(`خيارات ${name}`, `Options for ${name}`)}
        onOpen={() => lab.set({ cursor: item.id, mealId })}
      >
        <div
          className="nx-row"
          data-row={item.id}
          data-label={`${item.quantity.value} ${unit} ${name}`}
          data-selected={selected || undefined}
          data-cursor={cursor || undefined}
          data-changed={change ? '' : undefined}
          data-lens={lens ?? undefined}
          style={
            lens || change
              ? ({
                  '--share': `${share}%`,
                  '--o': Math.min(order, 9),
                } as React.CSSProperties)
              : undefined
          }
          tabIndex={0}
          aria-label={`${name}، ${item.quantity.value} ${unit}، ${showKcal(kcal ?? 0)} ${t('سعرة', 'kcal')}`}
          role="group"
          onPointerEnter={(event) => fitQuick(event.currentTarget)}
          onFocus={(event) => {
            fitQuick(event.currentTarget);
            if (event.target === event.currentTarget)
              lab.set({ cursor: item.id, mealId });
          }}
          onClick={(event) => {
            if (
              event.target !== event.currentTarget &&
              (event.target as Element).closest(
                'button, input, textarea, [role="menu"]',
              )
            )
              return;
            if (event.shiftKey || event.ctrlKey || event.metaKey) {
              const chosen = new Set(lab.get().selected);
              if (!chosen.delete(item.id)) chosen.add(item.id);
              lab.set({ selected: chosen });
            }
            focusRow(item.id);
          }}
          /* Twice on the empty part of the line is the same as its tick. It never marks the words instead. */
          onMouseDown={(event) => {
            if (event.detail > 1 && !(event.target as Element).closest(BUSY))
              event.preventDefault();
          }}
          onDoubleClick={(event) => {
            if (
              (event.target as Element).closest(BUSY) ||
              event.shiftKey ||
              event.ctrlKey ||
              event.metaKey
            )
              return;
            const chosen = new Set(lab.get().selected);
            if (!chosen.delete(item.id)) chosen.add(item.id);
            lab.set({ selected: chosen });
          }}
        >
          {/* One handle: a press chooses the row, a pull carries it. */}
          <button
            type="button"
            className="nx-pick"
            role="checkbox"
            aria-checked={selected}
            aria-label={t(`اختار ${name}`, `Select ${name}`)}
            tabIndex={-1}
            onPointerDown={(event) => {
              grabbed.current = { x: event.clientX, y: event.clientY };
              const chosen = lab.get().selected;
              startDrag(event, lab, {
                kind: 'food',
                ids: chosen.has(item.id) ? [...chosen] : [item.id],
              });
            }}
            onClick={(event) => {
              const from = grabbed.current;
              grabbed.current = null;
              if (
                from &&
                Math.hypot(event.clientX - from.x, event.clientY - from.y) > 4
              )
                return;
              const chosen = new Set(lab.get().selected);
              if (!chosen.delete(item.id)) chosen.add(item.id);
              lab.set({ selected: chosen });
            }}
          >
            <GripVertical size={16} aria-hidden />
            <i aria-hidden>
              <Check size={12} strokeWidth={3.2} />
            </i>
          </button>
          {/* The same field all along: a suggestion fills it with the new amount and keeps the old one beside it. */}
          <span
            className="nx-qty"
            data-changed={change ? '' : undefined}
            data-tight={unit.length > 4 || undefined}
          >
            {before !== null && (
              <s className="nx-before" data-on={change ? '' : undefined}>
                <span className="sr-only">{t('كانت', 'was')} </span>
                <bdi dir="ltr">{before}</bdi>
                <To />
              </s>
            )}
            <Scrub
              size="row"
              label={t(`كمية ${name}`, `Amount of ${name}`)}
              value={Number(item.quantity.value)}
              step={
                item.quantity.unit.kind === 'serving'
                  ? 0.5
                  : Math.min(10, food?.practical?.step ?? 5)
              }
              fine={item.quantity.unit.kind === 'serving' ? 0.25 : 1}
              digits={2}
              min={item.quantity.unit.kind === 'serving' ? 0.25 : 1}
              max={9999}
              pace={item.quantity.unit.kind === 'serving' ? 12 : 5}
              readOnly={proposing}
              order={order}
              onNext={next}
              onValue={(value) =>
                value !== null &&
                lab.edit(
                  (doc) =>
                    setQuantity(doc, item.id, {
                      ...item.quantity,
                      value: toQuantityString(value),
                    }),
                  { label: 'amount', key: `qty:${item.id}`, still: true },
                )
              }
            />
            {units.length > 1 && food ? (
              <Menu
                align="start"
                label={t('الوحدة', 'Unit')}
                trigger={
                  <button
                    type="button"
                    className="nx-unit"
                    data-long={unit.length > 7 || undefined}
                    title={unit}
                    tabIndex={-1}
                    aria-label={t(
                      `وحدة ${name}: ${unit}`,
                      `Unit of ${name}: ${unit}`,
                    )}
                  >
                    <span>{unit}</span>
                    <ChevronDown size={11} aria-hidden />
                  </button>
                }
                items={units.map((option) => {
                  const same =
                    option.kind === item.quantity.unit.kind &&
                    (option.kind === 'basis' ||
                      (item.quantity.unit.kind === 'serving' &&
                        option.unitKey === item.quantity.unit.unitKey));
                  const converted = convertUnit(food, item.quantity, option);
                  const serving =
                    option.kind === 'serving'
                      ? food.servings.find((s) => s.unitKey === option.unitKey)
                      : null;
                  return {
                    id: option.kind === 'basis' ? 'basis' : option.unitKey,
                    checked: same,
                    label: unitAlone(food, option, locale),
                    hint: serving
                      ? t(
                          `${serving.quantity} ${food.basis === 'g' ? 'جم' : 'مل'}`,
                          `${serving.quantity} ${food.basis}`,
                        )
                      : undefined,
                    run: () => {
                      if (!same)
                        lab.edit(
                          (doc) => setQuantity(doc, item.id, converted),
                          {
                            label: 'unit',
                            still: true,
                          },
                        );
                      focusAmount(item.id);
                    },
                  };
                })}
              />
            ) : (
              <span className="nx-unit">{unit}</span>
            )}
          </span>
          <div className="nx-name">
            <span dir="auto" title={name} data-missing={!food || undefined}>
              {name}
            </span>
            <Estimate food={facts} />
            {detailed ? (
              <small className="nx-meta">
                {disliked && (
                  <em>{t('مش مفضّلة للعميل', 'Client dislikes it')}</em>
                )}
                {!openAlternatives && alternatives > 0 && (
                  <button
                    type="button"
                    className="nx-link"
                    tabIndex={-1}
                    data-stale={stale || undefined}
                    onClick={() => act('alternative')}
                  >
                    {stale
                      ? t('بديل محتاج مراجعة', 'Alternative needs a look')
                      : locale === 'ar'
                        ? alternatives === 1
                          ? 'بديل واحد'
                          : alternatives === 2
                            ? 'بديلين'
                            : `${alternatives} بدايل`
                        : `${alternatives} alternative${alternatives > 1 ? 's' : ''}`}
                  </button>
                )}
                {item.note && !noteOpen && !openAlternatives && (
                  <button
                    type="button"
                    className="nx-link nx-row-note"
                    tabIndex={-1}
                    onClick={() => lab.set({ noteOpen: item.id })}
                  >
                    <bdi>{item.note}</bdi>
                  </button>
                )}
              </small>
            ) : (
              (alternatives > 0 || item.note || disliked) && (
                <span
                  className="nx-dots"
                  title={[
                    disliked && t('العميل مابيحبهاش', 'The client dislikes it'),
                    item.note,
                    alternatives > 0 &&
                      (stale
                        ? t(
                            'بديلها محتاج مراجعة',
                            'Its alternative needs a look',
                          )
                        : t('ليها بديل', 'Has an alternative')),
                  ]
                    .filter(Boolean)
                    .join(t('، ', ', '))}
                >
                  {disliked && <i data-kind="warn" />}
                  {item.note && <i data-kind="note" />}
                  {alternatives > 0 && <i data-kind={stale ? 'warn' : 'alt'} />}
                </span>
              )
            )}
          </div>
          {MACROS.map((macro) => (
            <bdi
              key={macro.key}
              dir="ltr"
              className="nx-cell"
              data-macro={macro.key}
              data-lit={lens === macro.key || undefined}
              data-main={(!lens && main === macro.key) || undefined}
              data-none={!Number(values[macro.key] ?? 0) || undefined}
            >
              {values[macro.key] === undefined ? (
                '–'
              ) : (
                <Count
                  value={Number(values[macro.key])}
                  show={showGrams}
                  order={order}
                />
              )}
            </bdi>
          ))}
          <bdi dir="ltr" className="nx-cell" data-kcal>
            {kcal === undefined ? (
              '–'
            ) : (
              <Count value={Number(kcal)} show={showKcal} order={order} />
            )}
          </bdi>
          {/* Words keep their room: without space for these the actions stay in the menu and on the keyboard. */}
          <span className="nx-quick">
            {pinned.slice(0, 3).map((id) => {
              const c = command(id);
              return c ? (
                <IconButton
                  key={id}
                  label={t(c.ar, c.en)}
                  combo={c.combo}
                  tabIndex={-1}
                  onClick={() => act(id)}
                >
                  <c.icon size={15} />
                </IconButton>
              ) : null;
            })}
          </span>
          <Menu
            trigger={
              <button
                type="button"
                className="nx-icon nx-more"
                tabIndex={-1}
                aria-label={t(`خيارات ${name}`, `Options for ${name}`)}
              >
                <MoreHorizontal size={16} />
              </button>
            }
            items={items}
          />
        </div>
      </RightClick>
      {noteOpen && (
        <div className="nx-under">
          <NoteField
            autoFocus
            label={t(`ملاحظة على ${name}`, `Note on ${name}`)}
            placeholder={t(
              'ملاحظة هتظهر للعميل تحت الأكلة',
              'A note the client sees under this food',
            )}
            value={item.note ?? ''}
            onValue={(value) =>
              lab.edit((doc) => setItemNote(doc, item.id, value), {
                label: 'note',
                key: `note:${item.id}`,
                still: true,
              })
            }
            onDone={() => {
              if (lab.get().noteOpen === item.id) lab.set({ noteOpen: null });
            }}
          />
        </div>
      )}
      {openAlternatives && swap !== 'add' && (
        <div className="nx-more-of">
          {alternatives > 0 && (
            <ul className="nx-alts">
              {item.alternatives.map((alt) => (
                <AlternativeRow key={alt.id} item={item} alt={alt} />
              ))}
            </ul>
          )}
          <p className="nx-ideas">
            {alternatives < MAX_ALTERNATIVES && (
              <Ideas item={item} onMore={() => act('alternative')} />
            )}
            {!noteOpen && (
              <button
                type="button"
                data-plain=""
                className={item.note ? 'nx-row-note' : undefined}
                onClick={() => lab.set({ noteOpen: item.id })}
              >
                <StickyNote size={14} aria-hidden />
                {item.note ? <bdi>{item.note}</bdi> : t('ملاحظة', 'Note')}
              </button>
            )}
          </p>
        </div>
      )}
      {swap && (
        <div className="nx-unfold">
          <div>
            <SwapPanel
              key={`${item.foodId}:${swap}`}
              itemId={item.id}
              mode={swap}
            />
          </div>
        </div>
      )}
    </li>
  );
});
