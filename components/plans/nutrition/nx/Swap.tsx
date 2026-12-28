'use client';

/*
 * Swap and alternatives, opened under the food itself. The match basis is always written, every difference is
 * shown, and nothing changes before the coach confirms.
 */
import { toQuantityString } from '../../../../lib/nutrition-lab/text';
import { Scrub } from './kit';
import {
  ArrowUp,
  Layers,
  Bookmark,
  Check,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  basisAmount,
  foodKey,
  macrosAt,
} from '../../../../lib/nutrition-lab/foods';
import {
  mainCriterion,
  matchFood,
  sayAmount,
  statesDiffer,
  suggestFoods,
  type Match,
  type MatchBy,
} from '../../../../lib/nutrition-lab/equivalents';
import {
  addAlternative,
  findItem,
  MAX_ALTERNATIVES,
  raiseAlternative,
  removeAlternative,
  replaceItem,
  setAlternativeQuantity,
  type Doc,
  type Id,
} from '../../../../lib/nutrition-lab/ops';
import { searchFoods } from '../../../../lib/nutrition-lab/search';
import type { LabFood } from '../../../../lib/nutrition-lab/types';
import type { NutritionItem } from '../../../../lib/plans/nutrition/types';
import { count, focusRow } from './commands';
import {
  Amount,
  Delta,
  Estimate,
  EstimateMark,
  FoodName,
  MACROS,
  stateText,
  unitName,
  useFacts,
} from './foods-ui';
import { nameOf, newId, useLab, useLabStore, useT } from './store';
import { To, cx, IconButton, Segmented, Switch } from './ui';

const BASES: { value: MatchBy; ar: string; en: string }[] = [
  { value: 'protein', ar: 'بروتين', en: 'Protein' },
  { value: 'carbs', ar: 'كارب', en: 'Carbs' },
  { value: 'fat', ar: 'دهون', en: 'Fat' },
  { value: 'kcal', ar: 'سعرات', en: 'Calories' },
  { value: 'mix', ar: 'أقرب تركيبة', en: 'Closest mix' },
];

export function matchProblem(
  match: Match,
  t: (ar: string, en: string) => string,
): string | null {
  switch (match.status) {
    case 'ok':
      return null;
    case 'not-close':
      return t('التركيبة بعيدة عن الأصل', 'Not close to the original mix');
    case 'zero-in-source':
      return t('الأصل مفيهوش القيمة دي', 'The original has none of this');
    case 'zero-in-target':
      return t('مفيهاش القيمة دي', 'It has none of this');
    case 'too-small':
      return t('الكمية هتطلع أقل من اللي يتوزن', 'Too little to weigh');
    case 'too-large':
      return t('هتحتاج كمية مش عملية', 'It would take too much');
    case 'state-mismatch':
      return t('واحدة ني والتانية مطبوخة', 'One is raw, the other cooked');
  }
}

/** An alternative that no longer gives what the food gives. Shown, never fixed silently. */
export function alternativeGap(
  item: NutritionItem,
  alt: NutritionItem['alternatives'][number],
  byKey: ReadonlyMap<string, LabFood>,
) {
  const food = byKey.get(foodKey(item.foodId, item.foodVersion));
  const other = byKey.get(foodKey(alt.foodId, alt.foodVersion));
  const a = food && basisAmount(food, item.quantity);
  const b = other && basisAmount(other, alt.quantity);
  if (!food || !other || !a || !b) return null;
  const [own, its] = [macrosAt(food, a), macrosAt(other, b)];
  const by = mainCriterion(food);
  const lead = by === 'mix' ? 'kcal' : by;
  return {
    food: other,
    kcal: its.kcal - own.kcal,
    by: lead,
    off: own[lead] > 0 ? (its[lead] - own[lead]) / own[lead] : 0,
  };
}
export const STALE = 0.2;

export function SwapPanel({
  itemId,
  mode,
  onDone,
}: {
  itemId: Id;
  mode: 'replace' | 'add';
  onDone?: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const doc = useLab((s) => s.doc);
  const index = useLab((s) => s.index);
  const search = useLab((s) => s.search);
  const context = useLab((s) => s.context);
  const savedSwaps = useLab((s) => s.settings.swaps);
  const selected = useLab((s) => s.selected);
  const found = useMemo(() => findItem(doc, itemId), [doc, itemId]);
  const item = found?.item;
  const food = item && index.byKey.get(foodKey(item.foodId, item.foodVersion));
  const amount = (food && item && basisAmount(food, item.quantity)) || 0;
  const [by, setBy] = useState<MatchBy>(() =>
    food ? mainCriterion(food) : 'kcal',
  );
  const [query, setQuery] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [keepNote, setKeepNote] = useState(false);
  const [everywhere, setEverywhere] = useState(true);
  const list = useRef<HTMLUListElement>(null);

  const rows = useMemo(() => {
    if (!food || !amount) return [];
    if (query.trim())
      return searchFoods(search, query, context, 9)
        .filter((hit) => hit.food.id !== food.id)
        .slice(0, 8)
        .map((hit) => ({
          food: hit.food,
          // Asked for by name: both weights are recorded as they are, so a dry food may answer a cooked one.
          match: matchFood(food, amount, hit.food, by, {
            allowStateChange: true,
          }),
          from: 'search' as const,
        }));
    return suggestFoods(food, amount, index.list, by, {
      saved: savedSwaps[food.id],
      exclude: context.disliked,
      take: 6,
    });
  }, [food, amount, query, search, context, by, index, savedSwaps]);

  useEffect(() => {
    if (pick)
      list.current
        ?.closest('[data-swap]')
        ?.querySelector('.nx-swap-go')
        ?.scrollIntoView({ block: 'nearest' });
  }, [pick]);

  if (!item || !food) return null;
  const many = mode === 'replace' && selected.size > 1 && selected.has(itemId);
  const chosen = rows.find((row) => row.food.id === pick) ?? null;
  const target = chosen?.food ?? null;
  const quantity =
    target && custom !== null
      ? { value: custom, unit: { kind: 'basis' as const, value: target.basis } }
      : (chosen?.match.quantity ?? null);
  const chosenAmount =
    target && quantity ? (basisAmount(target, quantity) ?? 0) : 0;
  const own = macrosAt(food, amount);
  const next = target ? macrosAt(target, chosenAmount) : null;
  const locked = item.alternatives.length;

  const close = () => {
    lab.set({ swap: null });
    onDone?.();
    if (!onDone) focusRow(itemId);
  };
  const replace = () => {
    if (!target || !quantity) return;
    const ids = many && everywhere ? [...selected] : [itemId];
    let skipped = 0;
    lab.edit(
      (current) =>
        ids.reduce<Doc>((next, id) => {
          const one = findItem(next, id)?.item;
          const its =
            one && index.byKey.get(foodKey(one.foodId, one.foodVersion));
          const size = its && one ? basisAmount(its, one.quantity) : null;
          if (!one || !its || !size) return next;
          const match =
            id === itemId
              ? { quantity }
              : matchFood(its, size, target, mainCriterion(its));
          if (!match.quantity) {
            skipped += 1;
            return next;
          }
          return replaceItem(next, id, target, match.quantity, { keepNote });
        }, current),
      {
        label: 'swap',
        swap: null,
        selected: new Set(),
        cursor: itemId,
        still: true,
        say:
          ids.length > 1
            ? skipped
              ? t(
                  `اتبدلت ${count(ids.length - skipped)}، و${count(skipped)} مالهاش كمية مناسبة.`,
                  `Swapped ${ids.length - skipped}. ${skipped} had no suitable amount.`,
                )
              : t(
                  `اتبدلت ${count(ids.length)}.`,
                  `Swapped ${ids.length} foods.`,
                )
            : t(
                `بقت «${nameOf(target.names, locale)}».`,
                `Now “${nameOf(target.names, locale)}”.`,
              ),
      },
    );
    onDone?.();
    if (!onDone) focusRow(itemId);
  };
  const add = () => {
    if (!target || !quantity) return;
    const done = lab.edit(
      (current) => addAlternative(current, itemId, target, quantity, newId),
      { label: 'alternative', still: true },
    );
    if (done) {
      setPick(null);
      setCustom(null);
      lab.notify(
        t(
          `«${nameOf(target.names, locale)}» بقت بديل.`,
          `“${nameOf(target.names, locale)}” is now an alternative.`,
        ),
        { undo: true },
      );
    }
  };
  const isSaved = target
    ? (savedSwaps[food.id]?.includes(target.id) ?? false)
    : false;
  const save = () => {
    if (!target) return;
    lab.changeSettings((settings) => {
      const now = settings.swaps[food.id] ?? [];
      const swaps = { ...settings.swaps };
      const nextList = now.includes(target.id)
        ? now.filter((id) => id !== target.id)
        : [target.id, ...now].slice(0, 20);
      if (nextList.length) swaps[food.id] = nextList;
      else delete swaps[food.id];
      return { ...settings, swaps };
    });
  };

  return (
    <div
      className="nx-swap"
      data-swap
      role="group"
      aria-label={
        mode === 'add'
          ? t('بدايل الأكلة', 'Alternatives')
          : t('بدّل الأكلة', 'Swap food')
      }
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <div className="nx-swap-top">
        <strong>
          {many
            ? t(`بدّل ${count(selected.size)}`, `Swap ${selected.size} foods`)
            : mode === 'add'
              ? t('بدايل للعميل', 'Alternatives for the client')
              : t('بدّلها بـ', 'Swap with')}
        </strong>
        <span className="nx-swap-by">
          <span>{t('بنفس الـ', 'Matching')}</span>
          <Segmented
            size="sm"
            label={t('الأساس اللي بنطابق عليه', 'What to match')}
            value={by}
            onChange={(value) => {
              setBy(value);
              setCustom(null);
            }}
            options={BASES.map((base) => ({
              value: base.value,
              label: t(base.ar, base.en),
              disabled: base.value !== 'mix' && !(food.per100[base.value] > 0),
            }))}
          />
        </span>
        <IconButton label={t('اقفل', 'Close')} combo="esc" onClick={close}>
          <X size={16} />
        </IconButton>
      </div>

      {mode === 'add' && locked > 0 && (
        <ul className="nx-alts" data-in="swap">
          {item.alternatives.map((alt) => (
            <AlternativeRow key={alt.id} item={item} alt={alt} editable />
          ))}
        </ul>
      )}

      {mode === 'add' && locked >= MAX_ALTERNATIVES ? (
        <p className="nx-quiet">
          {t(
            `وصلت لأقصى عدد (${MAX_ALTERNATIVES}). شيل واحد عشان تضيف غيره.`,
            `That is the limit (${MAX_ALTERNATIVES}). Remove one to add another.`,
          )}
        </p>
      ) : (
        <>
          <label className="nx-field-search">
            <Search size={15} aria-hidden />
            <input
              data-first
              type="text"
              dir="auto"
              value={query}
              placeholder={t('دوّر على أكلة تانية', 'Search another food')}
              aria-label={t('دوّر على أكلة', 'Search foods')}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
                setPick(null);
                setCustom(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  if (!rows.length) return;
                  const at = rows.findIndex((row) => row.food.id === pick);
                  const by = event.key === 'ArrowDown' ? 1 : -1;
                  setPick(
                    rows[
                      (at + by + rows.length + (at < 0 && by < 0 ? 1 : 0)) %
                        rows.length
                    ]!.food.id,
                  );
                  setCustom(null);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  if (!chosen && rows[0]) setPick(rows[0].food.id);
                  else if (!quantity)
                    // Nothing to match on: the coach writes the amount.
                    event.currentTarget
                      .closest('[data-swap]')
                      ?.querySelector<HTMLInputElement>('.nx-swap-new .nx-num')
                      ?.focus();
                  else if (mode === 'add') add();
                  else replace();
                }
              }}
            />
          </label>
          {rows.length === 0 ? (
            <p className="nx-quiet">
              {query.trim()
                ? t('مفيش أكلة بالاسم ده.', 'No food by that name.')
                : t(
                    'مفيش اقتراح قريب كفاية. دوّر بالاسم.',
                    'Nothing is close enough. Search by name.',
                  )}
            </p>
          ) : (
            <>
              <p className="nx-swap-cols" aria-hidden>
                <span>{t('الفرق عن الأصلية', 'Difference')}</span>
                <span />
                {MACROS.map((macro) => (
                  <span key={macro.key} data-macro={macro.key}>
                    {t(macro.shortAr, macro.shortEn)}
                  </span>
                ))}
                <span>{t('سعرات', 'kcal')}</span>
              </p>
              <ul
                ref={list}
                className="nx-swap-list"
                role="listbox"
                aria-label={t('الاقتراحات', 'Suggestions')}
              >
                {rows.map((row) => {
                  const problem = matchProblem(row.match, t);
                  const state = stateText(row.food, t);
                  return (
                    <li
                      key={row.food.id}
                      role="option"
                      aria-selected={row.food.id === pick}
                      data-off={row.match.amount === null || undefined}
                      onClick={() => {
                        setPick(row.food.id === pick ? null : row.food.id);
                        setCustom(null);
                      }}
                    >
                      <span className="nx-offer-name">
                        <FoodName food={row.food} />
                        {row.from === 'saved' && (
                          <Bookmark size={12} className="nx-star" aria-hidden />
                        )}
                        <small>{problem ? <em>{problem}</em> : state}</small>
                      </span>
                      {row.match.quantity ? (
                        <Amount food={row.food} quantity={row.match.quantity} />
                      ) : (
                        <span />
                      )}
                      {row.match.delta ? (
                        <>
                          {MACROS.map((macro) => (
                            <Delta
                              key={macro.key}
                              macro={macro.key}
                              value={row.match.delta![macro.key]}
                            />
                          ))}
                          <Delta value={row.match.delta.kcal} />
                        </>
                      ) : (
                        <span />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      {chosen && target && (
        <div className="nx-swap-pick">
          <p>
            <span>
              <Amount food={food} quantity={item.quantity} />{' '}
              <bdi>{nameOf(food.names, locale)}</bdi>
            </span>
            <To />
            <span className="nx-swap-new">
              <Scrub
                size="cell"
                label={t('الكمية الجديدة', 'New amount')}
                value={
                  custom !== null
                    ? custom === ''
                      ? null
                      : Number(custom)
                    : chosen.match.amount
                }
                allowEmpty
                step={Math.min(10, target.practical?.step ?? 5)}
                fine={1}
                digits={1}
                min={1}
                max={9999}
                onValue={(value) =>
                  setCustom(value === null ? '' : toQuantityString(value))
                }
                onNext={() => {
                  if (quantity) (mode === 'add' ? add : replace)();
                }}
              />
              {unitName(
                target,
                { value: '1', unit: { kind: 'basis', value: target.basis } },
                locale,
              )}{' '}
              <bdi>{nameOf(target.names, locale)}</bdi>
              {quantity?.unit.kind === 'serving' && (
                <small>
                  (<Amount food={target} quantity={quantity} />)
                </small>
              )}
            </span>
          </p>
          {next && chosenAmount > 0 && (
            <p className="nx-swap-diff">
              <span>{t('الفرق', 'Difference')}</span>
              {MACROS.map((macro) => (
                <span key={macro.key}>
                  {t(macro.ar, macro.en)}{' '}
                  <Delta
                    macro={macro.key}
                    value={next[macro.key] - own[macro.key]}
                  />
                </span>
              ))}
              <span>
                {t('سعرات', 'Calories')} <Delta value={next.kcal - own.kcal} />
              </span>
            </p>
          )}
          {target.trust === 'estimated' && target.note && (
            <p className="nx-quiet">{nameOf(target.note, locale)}</p>
          )}
          {statesDiffer(food, target) && (
            <p className="nx-quiet">
              {t(
                'واحدة وزنها قبل الطبخ والتانية بعده. الكمية محسوبة على كده.',
                'One is weighed before cooking, the other after. The amount accounts for it.',
              )}
            </p>
          )}
          {mode === 'replace' && locked > 0 && (
            <p className="nx-quiet">
              {t(
                `البدايل القديمة (${locked}) كانت محسوبة للأكلة دي، وهتتشال معاها.`,
                `The old alternatives (${locked}) were made for this food and will go with it.`,
              )}
            </p>
          )}
          {mode === 'replace' && item.note && (
            <Switch checked={keepNote} onChange={setKeepNote}>
              {t('سيب الملاحظة:', 'Keep the note:')}{' '}
              <bdi className="nx-quote">{item.note}</bdi>
            </Switch>
          )}
          {many && (
            <Switch checked={everywhere} onChange={setEverywhere}>
              {t(
                `طبّقها على الـ${selected.size} المختارين، كل واحدة بكميتها`,
                `Apply to all ${selected.size}, each with its own amount`,
              )}
            </Switch>
          )}
          <div className="nx-swap-go">
            <button
              type="button"
              className="nx-btn"
              data-kind="primary"
              disabled={!quantity || chosenAmount <= 0}
              onClick={mode === 'add' ? add : replace}
            >
              {mode === 'add'
                ? t('ضيفه بديل', 'Add alternative')
                : t('بدّل', 'Swap')}
            </button>
            {!many && (mode === 'add' || locked < MAX_ALTERNATIVES) && (
              <button
                type="button"
                className="nx-btn"
                disabled={!quantity || chosenAmount <= 0}
                onClick={mode === 'add' ? replace : add}
              >
                {mode === 'add'
                  ? t('بدّل الأساسية', 'Swap the main food')
                  : t('سيبها وضيف ده بديل', 'Keep it, add as alternative')}
              </button>
            )}
            <button
              type="button"
              className={cx('nx-btn', 'nx-btn-end')}
              data-kind="quiet"
              aria-pressed={isSaved}
              onClick={save}
            >
              {isSaved ? <Check size={15} /> : <Bookmark size={15} />}
              {isSaved
                ? t('في بدايلك المحفوظة', 'In your saved swaps')
                : t('احفظه في بدايلي', 'Save to my swaps')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Three alternatives already worked out, one press each. The meal view is where a coach prepares them. */
export function Ideas({
  item,
  onMore,
}: {
  item: NutritionItem;
  onMore: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const index = useLab((s) => s.index);
  const disliked = useLab((s) => s.context.disliked);
  const saved = useLab((s) => s.settings.swaps);
  const food = index.byKey.get(foodKey(item.foodId, item.foodVersion));
  const ideas = useMemo(() => {
    const amount = food && basisAmount(food, item.quantity);
    if (!food || !amount) return [];
    const taken = new Set(item.alternatives.map((alt) => alt.foodId));
    return suggestFoods(food, amount, index.list, mainCriterion(food), {
      saved: saved[food.id],
      exclude: disliked,
      take: 6,
    })
      .filter((idea) => idea.match.quantity && !taken.has(idea.food.id))
      .slice(0, 3);
  }, [food, item, index, disliked, saved]);
  return (
    <>
      {ideas.map((idea) => (
        <button
          key={idea.food.id}
          type="button"
          onClick={() =>
            lab.edit(
              (doc) =>
                addAlternative(
                  doc,
                  item.id,
                  idea.food,
                  idea.match.quantity!,
                  newId,
                ),
              {
                label: 'alternative',
                still: true,
                say: t(
                  `«${nameOf(idea.food.names, locale)}» بقت بديل.`,
                  `“${nameOf(idea.food.names, locale)}” is now an alternative.`,
                ),
              },
            )
          }
        >
          <Plus size={13} aria-hidden />
          <Amount food={idea.food} quantity={idea.match.quantity!} />{' '}
          <bdi>{nameOf(idea.food.names, locale)}</bdi>
          <EstimateMark food={idea.food} />
        </button>
      ))}
      <button type="button" data-plain="" onClick={onMore}>
        <Layers size={14} aria-hidden />
        {ideas.length ? t('غيرهم', 'Others') : t('بديل', 'Alternative')}
      </button>
    </>
  );
}

export function AlternativeRow({
  item,
  alt,
  editable,
}: {
  item: NutritionItem;
  alt: NutritionItem['alternatives'][number];
  editable?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const index = useLab((s) => s.index);
  const gap = alternativeGap(item, alt, index.byKey);
  const source = index.byKey.get(foodKey(item.foodId, item.foodVersion));
  const food = index.byKey.get(foodKey(alt.foodId, alt.foodVersion));
  const facts = useFacts(alt.foodId);
  const stale = gap !== null && Math.abs(gap.off) > STALE;
  const fix = () => {
    if (!source || !food) return;
    const amount = basisAmount(source, item.quantity);
    const match = amount
      ? matchFood(source, amount, food, mainCriterion(source))
      : null;
    const now = match?.amount ? sayAmount(food, match.amount) : null;
    if (now)
      lab.edit((doc) => setAlternativeQuantity(doc, item.id, alt.id, now), {
        label: 'alternative',
        still: true,
      });
    else
      lab.notify(
        match
          ? (matchProblem(match, t) ?? '')
          : t('معرفناش نحسبها.', 'Could not work it out.'),
      );
  };
  const by = MACROS.find((macro) => macro.key === gap?.by);
  return (
    <li className="nx-alt" data-stale={stale || undefined}>
      <span>{t('أو', 'or')}</span>
      {food ? (
        <>
          {editable && alt.quantity.unit.kind === 'basis' ? (
            <>
              <Scrub
                size="cell"
                label={t('كمية البديل', 'Alternative amount')}
                value={Number(alt.quantity.value)}
                step={Math.min(10, food.practical?.step ?? 5)}
                fine={1}
                digits={1}
                min={1}
                max={9999}
                onValue={(value) =>
                  value !== null &&
                  lab.edit(
                    (doc) =>
                      setAlternativeQuantity(doc, item.id, alt.id, {
                        ...alt.quantity,
                        value: toQuantityString(value),
                      }),
                    { label: 'alternative', key: `alt:${alt.id}`, still: true },
                  )
                }
              />
              <span>{unitName(food, alt.quantity, locale)}</span>
            </>
          ) : (
            <Amount food={food} quantity={alt.quantity} />
          )}
          <bdi>{nameOf(food.names, locale)}</bdi>
          <Estimate food={facts} />
        </>
      ) : (
        <span>{t('أكلة مش متاحة', 'Unavailable food')}</span>
      )}
      {gap && !stale && Math.abs(gap.kcal) >= 10 && (
        <small>
          <Delta value={gap.kcal} unit={t('سعرة', 'kcal')} />
        </small>
      )}
      {stale && (
        <button type="button" className="nx-link" onClick={fix}>
          {t(
            `${gap.off > 0 ? 'أكتر' : 'أقل'} في ${by ? by.ar : 'السعرات'}. اظبطه`,
            `${gap.off > 0 ? 'More' : 'Less'} ${by ? by.en.toLowerCase() : 'calories'}. Fix it`,
          )}
        </button>
      )}
      {editable && item.alternatives[0]?.id !== alt.id && (
        <IconButton
          label={t('قدّم البديل', 'Move alternative up')}
          onClick={(event) => {
            const list = event.currentTarget.closest('ul');
            const at = item.alternatives.findIndex(({ id }) => id === alt.id);
            lab.edit((doc) => raiseAlternative(doc, item.id, alt.id), {
              label: 'alternative',
              still: true,
            });
            /* The keyboard goes with it. The first one has no way up, only its own way out. */
            requestAnimationFrame(() =>
              list?.children[at - 1]
                ?.querySelector<HTMLElement>('.nx-icon')
                ?.focus(),
            );
          }}
        >
          <ArrowUp size={13} />
        </IconButton>
      )}
      <IconButton
        label={t('شيل البديل', 'Remove alternative')}
        onClick={() =>
          lab.edit((doc) => removeAlternative(doc, item.id, alt.id), {
            label: 'alternative',
            still: true,
          })
        }
      >
        <X size={13} />
      </IconButton>
    </li>
  );
}
