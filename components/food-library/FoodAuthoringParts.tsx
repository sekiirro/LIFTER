'use client';

import { Check, ChevronDown, Circle, Plus, TriangleAlert } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import type { FoodEditorDraft } from '../../lib/catalog/food-editor';
import { estimatedFoodEnergy } from '../../lib/catalog/schemas';
import type { Locale } from '../../lib/design/preferences';
import {
  fmtNumber,
  macroTotal,
  scaleFoodValue,
} from '../../lib/food-library/model';
import { TextField } from '../ds/TextField';
import { EnergyBar, macroKeys } from './LibraryPanels';
import { nutritionCopy } from './nutrition-copy';

const prepOptions = [
  ['as is', 'As is', 'بدون تحضير'],
  ['grilled', 'Grilled', 'مشوي'],
  ['boiled', 'Boiled', 'مسلوق'],
  ['baked', 'Baked', 'في الفرن'],
  ['fried', 'Fried', 'مقلي'],
  ['air fried', 'Air-fried', 'إير فراير'],
  ['steamed', 'Steamed', 'على البخار'],
  ['roasted', 'Roasted', 'محمّر'],
  ['stewed', 'Stewed', 'مطبوخ في صوص'],
  ['poached', 'Poached', 'مسلوق على نار هادية'],
] as const;

export function PreparationOptions({
  locale,
  value,
  onChange,
}: {
  locale: Locale;
  value: string;
  onChange: (value: string) => void;
}) {
  const [more, setMore] = useState(false);
  const ar = locale === 'ar';
  return (
    <div
      className="fl-chips"
      role="group"
      aria-label={nutritionCopy(locale).preparation}
    >
      {prepOptions
        .slice(0, more ? prepOptions.length : 8)
        .map(([key, en, arabic]) => (
          <button
            type="button"
            className="fl-chip"
            key={key}
            aria-pressed={value === key}
            onClick={() => onChange(key)}
          >
            {ar ? arabic : en}
          </button>
        ))}
      <button
        type="button"
        className="fl-chip"
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        {ar ? 'أكتر' : 'More'} <ChevronDown size={13} />
      </button>
    </div>
  );
}

export function FoodIdentitySuggestions({
  locale,
  draft,
  onProduct,
  onPrep,
  onState,
}: {
  locale: Locale;
  draft: FoodEditorDraft;
  onProduct: (value: string) => void;
  onPrep: (value: string) => void;
  onState: (value: FoodEditorDraft['weighingState']) => void;
}) {
  const c = nutritionCopy(locale);
  const text = `${draft.nameEn} ${draft.nameAr}`.toLocaleLowerCase(locale);
  const preparation = prepOptions.find(
    ([key, english, ar]) =>
      key !== 'as is' &&
      [key, english.toLowerCase(), ar].some((term) => text.includes(term)),
  );
  const state = /\b(raw|uncooked)\b|نيّ|نيء/.test(text)
    ? 'raw'
    : /\bcooked\b|مطبوخ/.test(text)
      ? 'cooked'
      : null;
  const name = (
    locale === 'ar'
      ? draft.nameAr || draft.nameEn
      : draft.nameEn || draft.nameAr
  ).trim();
  return (
    <>
      <div className="fl-chips">
        {name && !draft.productIdentity && (
          <button
            className="fl-chip"
            type="button"
            onClick={() => onProduct(name)}
          >
            {c.product} <bdi>{name}</bdi>
          </button>
        )}
        {preparation && !draft.preparationIdentity && (
          <button
            className="fl-chip"
            type="button"
            onClick={() => onPrep(preparation[0])}
          >
            {locale === 'ar' ? preparation[2] : preparation[1]}
          </button>
        )}
        {state && draft.weighingState !== state && (
          <button
            className="fl-chip"
            type="button"
            onClick={() => onState(state)}
          >
            {c[state]}
          </button>
        )}
      </div>
      {(draft.productIdentity || draft.preparationIdentity) && (
        <p className="fl-identity-summary">
          <bdi>{name || '—'}</bdi> · <bdi>{draft.productIdentity || '—'}</bdi> ·{' '}
          <bdi>{draft.preparationIdentity || '—'}</bdi> ·{' '}
          {c[draft.weighingState]} · <bdi>100 {draft.basis}</bdi>
        </p>
      )}
    </>
  );
}

export function ProductCombobox({
  locale,
  id,
  label,
  value,
  error,
  onChange,
  options,
}: {
  locale: Locale;
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  options: readonly string[];
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const trimmed = value.trim();
  const normalized = trimmed.toLocaleLowerCase(locale);
  const matches = options
    .filter((option) => option.toLocaleLowerCase(locale).includes(normalized))
    .slice(0, 8);
  const create = Boolean(
    trimmed &&
    !matches.some((item) => item.toLocaleLowerCase(locale) === normalized),
  );
  const choices = create ? [...matches, trimmed] : matches;
  const list = `${id}-options`;
  function choose(option: string) {
    onChange(option);
    setOpen(false);
    setIndex(-1);
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setIndex(-1);
    }
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      choices.length
    ) {
      event.preventDefault();
      setOpen(true);
      setIndex(
        index < 0
          ? event.key === 'ArrowDown'
            ? 0
            : choices.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) %
              choices.length,
      );
    }
    const selected = choices[index];
    if (event.key === 'Enter' && open && selected) {
      event.preventDefault();
      choose(selected);
    }
  }
  return (
    <div className="fl-combobox">
      <TextField
        id={id}
        label={label}
        value={value}
        error={error}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        aria-activedescendant={
          open && index >= 0 ? `${list}-${index}` : undefined
        }
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={keyDown}
        autoComplete="off"
        end={<ChevronDown size={15} aria-hidden />}
        onChange={(event) => {
          onChange(event.currentTarget.value);
          setOpen(true);
          setIndex(-1);
        }}
      />
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="fl-combo-options"
          id={list}
        >
          {!choices.length && (
            <p className="fl-caption">
              {locale === 'ar' ? 'اكتب اسم المنتج' : 'Enter a product name'}
            </p>
          )}
          {choices.map((option, i) => (
            <div
              className="fl-combo-option"
              role="option"
              aria-selected={index === i}
              id={`${list}-${i}`}
              key={option}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {create && i === choices.length - 1 && (
                <>
                  <Plus size={14} aria-hidden />
                  {locale === 'ar' ? 'استخدم اسم جديد' : 'Use new name'}
                </>
              )}
              <bdi>{option}</bdi>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function numeric(raw: string) {
  const value = Number(raw);
  return raw.trim() && Number.isFinite(value) && value >= 0 ? value : null;
}

export function FoodLivePreview({
  locale,
  draft,
  warn,
  duplicate,
}: {
  locale: Locale;
  draft: FoodEditorDraft;
  warn: boolean;
  duplicate?:
    | 'none'
    | 'near'
    | 'exact'
    | 'unavailable'
    | 'not_permitted'
    | 'invalid'
    | 'checking';
}) {
  const c = nutritionCopy(locale);
  const ar = locale === 'ar';
  const name = (
    ar ? draft.nameAr || draft.nameEn : draft.nameEn || draft.nameAr
  ).trim();
  const other = (ar ? draft.nameEn : draft.nameAr).trim();
  const kcal = numeric(draft.kcal);
  const values = {
    protein: numeric(draft.protein),
    carbs: numeric(draft.carbs),
    fat: numeric(draft.fat),
  };
  const valid =
    kcal != null &&
    macroKeys.every((key) => values[key] !== null) &&
    macroTotal(draft) <= 100;
  const estimated = valid
    ? estimatedFoodEnergy(values.protein!, values.carbs!, values.fat!)
    : null;
  const checks = [
    { label: ar ? 'اسم الأكلة' : 'Food name', ok: Boolean(name) },
    {
      label: ar ? 'هوية الأكلة' : 'Food identity',
      ok: Boolean(
        draft.productIdentity.trim() && draft.preparationIdentity.trim(),
      ),
    },
    { label: ar ? 'القيم الغذائية' : 'Nutrition values', ok: valid },
    {
      label: warn ? c.mismatch : ar ? 'الطاقة التقديرية' : 'Estimated energy',
      ok: valid && !warn,
      warning: warn,
    },
    {
      label:
        duplicate === 'checking'
          ? ar
            ? 'جاري فحص التكرار…'
            : 'Checking for duplicates…'
          : duplicate === 'exact' || duplicate === 'near'
            ? ar
              ? 'فيه أكلة مشابهة'
              : 'Similar food found'
            : duplicate && duplicate !== 'none'
              ? ar
                ? 'فحص التكرار مش متاح'
                : 'Duplicate check unavailable'
              : ar
                ? 'فحص التكرار'
                : 'Duplicate check',
      ok: duplicate === 'none',
      warning: Boolean(
        duplicate && duplicate !== 'none' && duplicate !== 'checking',
      ),
    },
  ];
  const unit = draft.basis === 'g' ? (ar ? 'جم' : 'g') : ar ? 'مل' : 'ml';
  const kcalLabel = ar ? 'سعرة' : 'kcal';
  return (
    <aside
      className="fl-card fl-live-preview"
      aria-label={ar ? 'معاينة مباشرة' : 'Live preview'}
    >
      <div className="fl-section-head fl-caption">
        <b>{ar ? 'معاينة مباشرة' : 'Live preview'}</b>
        <bdi>100 {unit}</bdi>
      </div>
      <div>
        <strong className="fl-preview-name">
          <bdi>{name || (ar ? 'اسم الأكلة' : 'Food name')}</bdi>
        </strong>
        {other && other !== name && (
          <p className="fl-caption">
            <bdi>{other}</bdi>
          </p>
        )}
      </div>
      <div className="fl-kcal">
        <bdi>{kcal == null ? '—' : fmtNumber(kcal, locale)}</bdi>{' '}
        <small>{kcalLabel}</small>
      </div>
      <EnergyBar values={values} large />
      <div className="fl-macros">
        {macroKeys.map((key) => (
          <span key={key}>
            <span className="fl-macro-caption fl-caption">
              <i data-macro={key} />
              {c[key]}
            </span>
            <b>
              <bdi>
                {values[key] == null ? '—' : fmtNumber(values[key], locale)}{' '}
                <small>{ar ? 'جم' : 'g'}</small>
              </bdi>
            </b>
          </span>
        ))}
      </div>
      {draft.servings.some((serving) => serving.labelAr || serving.labelEn) && (
        <div className="fl-section">
          <h3>{c.servingUnits}</h3>
          {draft.servings.map((serving, i) => {
            const qty = numeric(serving.basisQuantity);
            const label = ar
              ? serving.labelAr || serving.labelEn
              : serving.labelEn || serving.labelAr;
            return (
              label && (
                <div key={i} className="fl-section-head fl-caption">
                  <bdi>{label}</bdi>
                  <bdi>
                    {qty == null ? '—' : `${fmtNumber(qty, locale)} ${unit}`}
                  </bdi>
                  <bdi>
                    {qty == null || kcal == null
                      ? '—'
                      : `${fmtNumber(scaleFoodValue(kcal, qty) ?? 0, locale)} ${kcalLabel}`}
                  </bdi>
                </div>
              )
            );
          })}
        </div>
      )}
      <div className="fl-section fl-live-checks" aria-live="polite">
        {checks.map(({ label, ok, warning }) => (
          <p key={label} className={warning ? 'fl-warning' : 'fl-caption'}>
            {ok ? (
              <Check aria-hidden size={15} />
            ) : warning ? (
              <TriangleAlert aria-hidden size={15} />
            ) : (
              <Circle aria-hidden size={15} />
            )}
            {label}
            {estimated != null &&
              label === (ar ? 'الطاقة التقديرية' : 'Estimated energy') && (
                <>
                  {' '}
                  ·{' '}
                  <bdi>
                    {fmtNumber(estimated, locale)} {kcalLabel}
                  </bdi>
                </>
              )}
          </p>
        ))}
      </div>
    </aside>
  );
}
