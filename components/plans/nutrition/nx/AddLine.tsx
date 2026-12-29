'use client';

/*
 * The writing line at the end of every meal. Type "150 فراخ", press Enter, keep typing. It also answers
 * "40 بروتين" with foods that give it, and hands a pasted list to the review window.
 */
import { CornerDownLeft, Heart, Info, Plus, Star } from 'lucide-react';
import { Popper } from 'radix-ui/internal';
import { createPortal } from 'react-dom';
import { useId, useMemo, useRef, useState } from 'react';
import { macrosAt } from '../../../../lib/nutrition-lab/foods';
import {
  insertItems,
  makeItem,
  type Id,
} from '../../../../lib/nutrition-lab/ops';
import { parseLine } from '../../../../lib/nutrition-lab/parse';
import {
  looksLikeList,
  resolveAmount,
  searchByNumbers,
  searchFoods,
  type NutrientQuery,
} from '../../../../lib/nutrition-lab/search';
import { sayAmount } from '../../../../lib/nutrition-lab/equivalents';
import {
  normalizeName,
  toWesternDigits,
} from '../../../../lib/nutrition-lab/text';
import { showKcal } from '../../../../lib/nutrition-lab/totals';
import type { LabFood } from '../../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../../lib/plans/nutrition/types';
import { focusAmount, focusRow, toArabic } from './commands';
import { Amount, FoodName, MacroLine, NoFoods, stateText } from './foods-ui';
import { nameOf, newId, useLab, useLabStore, useT, type State } from './store';
import { Keys } from './ui';
import { useLate } from '../../../../lib/nutrition-lab/use-late';

export type Offer = {
  food: LabFood;
  quantity: NutritionQuantity | null;
  basis: number;
  /** The written unit has no recorded weight for this food. */
  unknownUnit: boolean;
  personal: boolean;
  /** Not every written word was found: the coach picks, Enter does not. */
  near?: true;
  /** Other flavours of the product, or other foods of the brand, behind this row. */
  more?: number;
};

const NUMBERS: [RegExp, keyof NutrientQuery][] = [
  [/(\d+(?:\.\d+)?)\s*(?:جم|جرام|g)?\s*(?:بروتين|protein)/, 'protein'],
  [/(\d+(?:\.\d+)?)\s*(?:جم|جرام|g)?\s*(?:كارب|كربوهيدرات|carbs?)/, 'carbs'],
  [/(\d+(?:\.\d+)?)\s*(?:جم|جرام|g)?\s*(?:دهون|fat)/, 'fat'],
  [/(\d+(?:\.\d+)?)\s*(?:سعره|سعرات|كالوري|kcal|cal)/, 'maxKcal'],
];
/** "40 بروتين 200 سعرة" asks for foods by what they give. */
export function readNumbers(text: string): NutrientQuery | null {
  const line = normalizeName(toWesternDigits(text));
  const query: NutrientQuery = {};
  let rest = line;
  for (const [pattern, key] of NUMBERS) {
    const hit = pattern.exec(line);
    if (!hit) continue;
    query[key] = Number(hit[1]);
    rest = rest.replace(hit[0], '');
  }
  return Object.keys(query).length && !/[a-z\u0621-\u064a]{3,}/.test(rest)
    ? query
    : null;
}

export function offersFor(
  text: string,
  state: Pick<State, 'search' | 'context' | 'index'>,
  limit = 8,
): { offers: Offer[]; numbers: NutrientQuery | null } {
  const numbers = readNumbers(text);
  if (numbers)
    return {
      numbers,
      offers: searchByNumbers(
        state.index.list,
        numbers,
        state.context,
        limit,
      ).map(({ food, amount }) => ({
        food,
        quantity: sayAmount(food, amount),
        basis: amount,
        unknownUnit: false,
        personal: state.context.memory?.has(food.id) ?? false,
      })),
    };
  const read = parseLine(text);
  // "0" is a number on its way to being typed, not an amount.
  const line = read.amount === 0 ? { ...read, amount: null, unit: null } : read;
  if (!line.query && line.amount === null && text.trim())
    return { numbers, offers: [] };
  return {
    numbers,
    offers: searchFoods(state.search, line.query, state.context, limit).map(
      ({ food, near, more }) => {
        const amount = resolveAmount(food, line, state.context);
        const fallback = amount.ok
          ? amount
          : resolveAmount(food, { amount: null, unit: null }, state.context);
        return {
          food,
          quantity: fallback.ok ? fallback.quantity : null,
          basis: fallback.ok ? fallback.basis : 0,
          unknownUnit: !amount.ok,
          personal:
            (state.context.memory?.has(food.id) ||
              state.context.favourites?.has(food.id)) ??
            false,
          near,
          more,
        };
      },
    ),
  };
}

export function AddLine({
  mealId,
  mealName,
  autoFocus,
  empty,
}: {
  mealId: Id;
  mealName: string;
  autoFocus?: boolean;
  /** An empty meal says what to do; a full one stays quiet until it is asked. */
  empty?: boolean;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const search = useLab((s) => s.search);
  const context = useLab((s) => s.context);
  const index = useLab((s) => s.index);
  const catalogue = useLab((s) => s.catalogue);
  /* The meal the coach is on: here the key works, and here it says so. */
  const current = useLab((s) => s.mealId === mealId);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [moved, setMoved] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const list = useId();
  const slow = useLate(text);
  const { offers, numbers } = useMemo(
    () =>
      open
        ? offersFor(slow, { search, context, index })
        : { offers: [], numbers: null },
    [open, slow, search, context, index],
  );
  // A near match is never chosen for the coach: nothing is marked until they mark it.
  const near = offers[0]?.near === true;
  const at =
    near && !moved ? -1 : Math.min(active, Math.max(0, offers.length - 1));
  const marked = offers[at]?.food;

  const choose = (offer: Offer | undefined, stay = true) => {
    if (!offer?.quantity) return;
    const item = makeItem(offer.food, offer.quantity, newId);
    /* A suggestion that waits holds the plan still. What was written stays written. */
    if (
      !lab.edit((doc) => insertItems(doc, mealId, [item]), {
        label: 'add',
        mealId,
      })
    )
      return;
    setText('');
    setActive(0);
    if (offer.unknownUnit) {
      lab.notify(
        t(
          'الوحدة دي مالهاش وزن متسجل للأكلة. راجع الكمية.',
          'That unit has no recorded weight for this food. Check the amount.',
        ),
      );
      lab.set({ cursor: item.id });
      focusAmount(item.id);
    } else if (stay) field.current?.focus();
  };

  const written = parseLine(text);
  return (
    <Popper.Root>
      <Popper.Anchor asChild>
        <div
          className="nx-add"
          data-busy={text ? '' : undefined}
          data-empty={empty || undefined}
          data-current={current || undefined}
          onPointerDown={(event) => {
            if (event.target !== field.current) {
              event.preventDefault();
              field.current?.focus();
            }
          }}
        >
          {/* It reads as a button until it is pressed. Then the same line is the field, and only the plus stays. */}
          <span className="nx-add-call" aria-hidden>
            <i>
              <Plus size={14} strokeWidth={2.8} />
            </i>
            <b>{t('زوّد أكلة', 'Add food')}</b>
            <Keys combo="f" />
          </span>
          <input
            ref={field}
            data-add={mealId}
            type="text"
            dir={/\p{L}/u.test(text) ? 'auto' : undefined}
            role="combobox"
            aria-expanded={open}
            aria-controls={list}
            aria-autocomplete="list"
            aria-activedescendant={
              open && at >= 0 && offers.length ? `${list}-${at}` : undefined
            }
            aria-label={t(
              `زوّد أكلة ${toArabic(mealName)}`,
              `Add food to ${mealName}`,
            )}
            placeholder={t('زي: 150 فراخ', 'Like: 150 chicken')}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            autoFocus={autoFocus}
            value={text}
            onFocus={() => {
              lab.set({ mealId, cursor: null });
              setOpen(true);
              setActive(0);
            }}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setActive(0);
              setMoved(false);
              setOpen(true);
            }}
            onPaste={(event) => {
              const value = event.clipboardData.getData('text');
              if (!looksLikeList(value)) return;
              event.preventDefault();
              lab.set({ dialog: { kind: 'paste', text: value, mealId } });
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (event.altKey) return;
                event.preventDefault();
                if (event.key === 'ArrowUp' && at === 0 && !text) {
                  const rows = [
                    ...(field.current
                      ?.closest('[data-meal]')
                      ?.querySelectorAll<HTMLElement>('[data-row]') ?? []),
                  ];
                  const last = rows.at(-1)?.dataset.row;
                  if (last) {
                    lab.set({ cursor: last });
                    focusRow(last);
                  }
                  return;
                }
                const by = event.key === 'ArrowDown' ? 1 : -1;
                if (offers.length) {
                  setActive(
                    at < 0 && by < 0
                      ? offers.length - 1
                      : (at + by + offers.length) % offers.length,
                  );
                  setMoved(true);
                }
              } else if (event.key === 'Enter') {
                event.preventDefault();
                if (event.ctrlKey || event.metaKey || !(text.trim() || active))
                  return;
                if (slow === text) return choose(offers[at]);
                // The list is still catching up with fast typing: answer what is written, not what is drawn.
                const [first] = offersFor(text, {
                  search,
                  context,
                  index,
                }).offers;
                if (!first?.near) choose(first);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (text) setText('');
                else event.currentTarget.blur();
              }
            }}
          />
        </div>
      </Popper.Anchor>
      {/* The field keeps the focus and closes the list itself. A popover would put its focus guards round the page each
          time, and with them the browser works out the style of every element again before the first letter. */}
      {open &&
        createPortal(
          <Popper.Content
            className="nx nx-offers"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            align="start"
            sideOffset={4}
            collisionPadding={12}
            onPointerDown={(event) => event.preventDefault()}
          >
            <p className="nx-offers-head">
              {marked?.trust === 'estimated' && marked.note ? (
                <>
                  <Info size={14} strokeWidth={1.75} aria-hidden />
                  <span>{nameOf(marked.note, locale)}</span>
                </>
              ) : catalogue === 'loading' ? (
                t('بنجهز مكتبة الأكل…', 'Getting the food library ready…')
              ) : catalogue === 'failed' ? (
                <NoFoods />
              ) : numbers ? (
                t('أكلات بتدي الرقم ده', 'Foods that give this')
              ) : !text.trim() ? (
                t('الأقرب ليك', 'Closest to you')
              ) : near ? (
                t(
                  'مفيش أكلة بالاسم ده بالظبط. دي الأقرب، اختار منها.',
                  'No exact match. These are the closest, pick one.',
                )
              ) : offers.length ? (
                written.amount !== null && !written.query ? (
                  t(
                    'اكتب اسم الأكلة بعد الكمية',
                    'Write the food after the amount',
                  )
                ) : (
                  t('نتايج البحث', 'Results')
                )
              ) : (
                t(
                  'مفيش أكلة بالاسم ده. جرّب كلمة أقصر.',
                  'No food by that name. Try a shorter word.',
                )
              )}
            </p>
            <ul
              id={list}
              role="listbox"
              aria-label={t('نتايج البحث', 'Results')}
            >
              {offers.map((offer, i) => (
                <OfferRow
                  key={offer.food.id}
                  id={`${list}-${i}`}
                  offer={offer}
                  active={i === at}
                  enter={Boolean(text) && i === at}
                  onHover={() => {
                    setActive(i);
                    setMoved(true);
                  }}
                  onChoose={() => choose(offer)}
                />
              ))}
            </ul>
          </Popper.Content>,
          document.body,
        )}
    </Popper.Root>
  );
}

/** An empty meal starts from what this client likes, then from what the coach uses most. */
export function QuickFoods({ mealId }: { mealId: Id }) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const liked = useLab((s) => s.profile?.liked);
  const mine = useLab((s) => s.settings.favourites);
  const context = useLab((s) => s.context);
  const byId = useLab((s) => s.index.byId);
  const list = useMemo(() => {
    const seen = new Set<string>();
    const out: { food: LabFood; likes: boolean }[] = [];
    const take = (id: string | null, likes: boolean) => {
      const food = id ? byId.get(id) : undefined;
      if (!food || seen.has(food.id) || context.disliked?.has(food.id)) return;
      seen.add(food.id);
      out.push({ food, likes });
    };
    for (const tag of liked ?? []) take(tag.foodId, true);
    for (const id of mine) take(id, false);
    for (const id of context.memory?.keys() ?? []) take(id, false);
    return out.slice(0, 6);
  }, [liked, mine, context, byId]);
  if (!list.length) return null;
  return (
    <ul className="nx-quickfoods" aria-label={t('أكلات سريعة', 'Quick foods')}>
      {list.map(({ food, likes }) => (
        <li key={food.id}>
          <button
            type="button"
            title={
              likes ? t('العميل بيحبها', 'The client likes it') : undefined
            }
            onClick={() => {
              const amount = resolveAmount(
                food,
                { amount: null, unit: null },
                context,
              );
              if (!amount.ok) return;
              const item = makeItem(food, amount.quantity, newId);
              lab.edit((doc) => insertItems(doc, mealId, [item]), {
                label: 'add',
                mealId,
                cursor: item.id,
              });
              focusRow(item.id);
            }}
          >
            {likes && <Heart size={13} aria-hidden />}
            <bdi>{nameOf(food.names, locale)}</bdi>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OfferRow({
  id,
  offer,
  active,
  enter,
  onHover,
  onChoose,
}: {
  id: string;
  offer: Offer;
  active: boolean;
  /** Enter adds this one. */
  enter?: boolean;
  onHover?: () => void;
  onChoose: () => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const favourite = useLab((s) =>
    s.settings.favourites.includes(offer.food.id),
  );
  const disliked = useLab(
    (s) => s.context.disliked?.has(offer.food.id) ?? false,
  );
  const got = macrosAt(offer.food, offer.basis);
  const state = stateText(offer.food, t);
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      className="nx-offer"
      onPointerMove={onHover}
      onClick={onChoose}
    >
      <span className="nx-offer-name">
        <FoodName food={offer.food} />
        {favourite && <Star size={12} aria-hidden className="nx-star" />}
        <small>
          {[offer.food.brand && nameOf(offer.food.brand, locale), state]
            .filter(Boolean)
            .join(t('، ', ', '))}
          {offer.more ? (
            <span>
              {t(
                offer.more === 1
                  ? 'ونوع تاني'
                  : offer.more === 2
                    ? 'ونوعين تانيين'
                    : `و${offer.more} أنواع تانية`,
                `+${offer.more} more`,
              )}
            </span>
          ) : null}
          {disliked && <em>{t('مش مفضّلة للعميل', 'Client dislikes it')}</em>}
          {offer.unknownUnit && (
            <em>{t('الوحدة مالهاش وزن', 'unit has no weight')}</em>
          )}
        </small>
      </span>
      {offer.quantity && <Amount food={offer.food} quantity={offer.quantity} />}
      <MacroLine macros={got} t={t} />
      <span className="nx-offer-k">
        <bdi dir="ltr">{showKcal(got.kcal)}</bdi>{' '}
        <small>{t('سعرة', 'kcal')}</small>
      </span>
      <span className="nx-offer-key" data-on={enter || undefined} aria-hidden>
        <CornerDownLeft size={13} strokeWidth={2.4} />
      </span>
    </li>
  );
}
