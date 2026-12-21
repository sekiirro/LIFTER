'use client';

import { DropdownMenu } from 'radix-ui';
import {
  ChevronRight,
  ClipboardList,
  Ellipsis,
  Pencil,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { fmtNumber, templatesHref } from '../../lib/food-library/model';
import type { NutritionTemplatePreview } from '../../lib/food-library/template-preview';
import { buttonVariants } from '../ds/Button';
import { EnergyBar, macroKeys, macroShares } from './LibraryPanels';
import { formatNutritionCount, nutritionCopy } from './nutrition-copy';

export type TemplateRowView = {
  id: string;
  name: string;
  version: number;
  edited?: string | null;
  preview?: NutritionTemplatePreview;
};

export function templateNumber(
  value: number | null | undefined,
  locale: Locale,
) {
  return value == null ? '—' : fmtNumber(value, locale);
}

export function TemplateRibbon({
  meals,
  max,
}: {
  meals: NutritionTemplatePreview['days'][number]['meals'];
  max: number;
}) {
  return (
    <span className="fl-ribbon" aria-hidden>
      {meals.map((meal) => (
        <span
          key={meal.id}
          data-empty={!meal.totals.kcal}
          style={{
            blockSize:
              meal.totals.kcal && max
                ? `${(meal.totals.kcal / max) * 100}%`
                : 5,
          }}
        />
      ))}
    </span>
  );
}

export function TemplateInspector({
  template,
  locale,
  workspaceId,
  archived,
  onArchive,
  onAssign,
}: {
  template?: TemplateRowView;
  locale: Locale;
  workspaceId: string;
  archived: boolean;
  onArchive: () => void;
  onAssign: () => void;
}) {
  const c = nutritionCopy(locale);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  if (!template)
    return (
      <div className="fl-empty">
        <ClipboardList size={22} />
        <strong>{c.pickTemplate}</strong>
        <span>{c.pickTemplateBody}</span>
      </div>
    );
  const days = template.preview?.days ?? [];
  const day = days[index] ?? days[0];
  const totals = day?.totals;
  const shares = totals ? macroShares(totals) : null;
  const max = Math.max(
    0,
    ...(day?.meals.map((meal) => meal.totals.kcal ?? 0) ?? []),
  );
  const unit = locale === 'ar' ? 'جم' : 'g';
  const kcal = locale === 'ar' ? 'سعرة' : 'kcal';
  const wholeCalories = (value: number | null) =>
    value === null ? '—' : fmtNumber(Math.round(value), locale);
  const edit = templatesHref(workspaceId, template.id);
  const num = (n: number | null | undefined) => templateNumber(n, locale);

  return (
    <>
      <div className="fl-inspector-scroll">
        <div>
          <h2 dir="auto">{template.name}</h2>
          <p className="fl-caption">
            {c.version} {num(template.version)} ·{' '}
            {days.length > 1 ? c.cycle : c.single}
            {archived && ` · ${c.archived}`}
          </p>
        </div>
        {days.length > 1 && (
          <section className="fl-section">
            <div className="fl-section-head">
              <h3>{c.planDays}</h3>
              <span className="fl-caption">
                {days.length} {c.day}
              </span>
            </div>
            <div className="fl-chips" role="group" aria-label={c.planDays}>
              {days.map((entry, i) => (
                <button
                  className="fl-chip fl-day"
                  key={entry.index}
                  type="button"
                  aria-pressed={index === i}
                  aria-label={`${c.day} ${i + 1} · ${entry.type?.trainingDay ? c.training : c.rest}`}
                  data-rest={entry.type?.trainingDay === false}
                  onClick={() => setIndex(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <p className="fl-caption">
              {c.day} {index + 1} ·{' '}
              {day?.type?.name[locale] ||
                (day?.type?.trainingDay ? c.training : c.rest)}
            </p>
          </section>
        )}
        {totals ? (
          <>
            <div className="fl-section">
              <div className="fl-macros fl-template-figures">
                <span>
                  <b>{wholeCalories(totals.kcal)}</b>
                  <small className="fl-caption">{kcal}</small>
                </span>
                {macroKeys.map((key) => (
                  <span key={key}>
                    <b>
                      <bdi>
                        {num(totals[key])} <small>{unit}</small>
                      </bdi>
                    </b>
                    <small className="fl-caption fl-macro-caption">
                      <i data-macro={key} />
                      {c[key]}
                    </small>
                  </span>
                ))}
              </div>
              <EnergyBar values={totals} large />
              <p className="fl-caption">
                {shares
                  ? macroKeys
                      .map(
                        (key, i) =>
                          `${c[key]} ${Math.round((shares[i] ?? 0) * 100)}%`,
                      )
                      .join(' · ')
                  : c.estimated}
              </p>
            </div>
            <section className="fl-section">
              <div className="fl-section-head">
                <h3>{c.meals}</h3>
                <span className="fl-caption">
                  {formatNutritionCount(day.meals.length, locale, 'meal')}
                </span>
              </div>
              {day.meals.length === 0 && (
                <div className="fl-empty">{c.noMeals}</div>
              )}
              <div key={day.index} className="fl-meals">
                {day.meals.map((meal) => {
                  const open = expanded.has(meal.id);
                  return (
                    <div className="fl-meal" key={meal.id} data-open={open}>
                      <button
                        type="button"
                        aria-expanded={open}
                        className="fl-meal-toggle"
                        onClick={() =>
                          setExpanded((current) => {
                            const next = new Set(current);
                            if (next.has(meal.id)) next.delete(meal.id);
                            else next.add(meal.id);
                            return next;
                          })
                        }
                      >
                        <span>
                          <strong>
                            <bdi>{meal.name}</bdi>
                          </strong>
                          <small>
                            {formatNutritionCount(
                              meal.items.length,
                              locale,
                              'item',
                            )}
                          </small>
                        </span>
                        <span className="fl-meal-track" aria-hidden>
                          <i
                            style={{
                              inlineSize: `${max && meal.totals.kcal ? (meal.totals.kcal / max) * 100 : 0}%`,
                            }}
                          />
                        </span>
                        <bdi>
                          {wholeCalories(meal.totals.kcal)} {kcal}
                        </bdi>
                        <ChevronRight size={14} aria-hidden />
                      </button>
                      <div className="fl-meal-body">
                        <div inert={!open}>
                          <ul>
                            {meal.items.map((item) => (
                              <li key={item.id}>
                                <bdi>{item.name}</bdi>
                                <bdi>
                                  {item.quantity}{' '}
                                  {item.unit === 'g'
                                    ? unit
                                    : item.unit === 'ml' && locale === 'ar'
                                      ? 'مل'
                                      : item.unit}
                                </bdi>
                                {item.alternatives > 0 && (
                                  <span>
                                    {item.alternatives} {c.alternatives}
                                  </span>
                                )}
                                <bdi>
                                  {wholeCalories(item.kcal)} {kcal}
                                </bdi>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <p className="fl-caption">{c.missing}</p>
        )}
      </div>
      <div className="fl-inspector-foot">
        {archived ? (
          <button
            type="button"
            className={buttonVariants({ variant: 'filled', size: 'md' })}
            disabled
            title={c.unavailable}
          >
            {c.restore}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={buttonVariants({ variant: 'filled', size: 'md' })}
              onClick={onAssign}
            >
              <UserPlus size={15} />
              {c.assign}
            </button>
            <Link
              href={edit}
              className={buttonVariants({ variant: 'gray', size: 'md' })}
            >
              <Pencil size={15} />
              {c.editLab}
            </Link>
          </>
        )}
        <TemplateActionsMenu
          locale={locale}
          archived={archived}
          onArchive={onArchive}
        />
      </div>
    </>
  );
}

export function TemplateActionsMenu({
  locale,
  archived,
  onArchive,
}: {
  locale: Locale;
  archived: boolean;
  onArchive: () => void;
}) {
  const c = nutritionCopy(locale);
  return (
    <DropdownMenu.Root dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <DropdownMenu.Trigger className="fl-icon" aria-label={c.more}>
        <Ellipsis size={16} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="nutrition-library fl-menu"
          align="end"
          sideOffset={5}
        >
          <DropdownMenu.Item disabled>{c.duplicate}</DropdownMenu.Item>
          <DropdownMenu.Item disabled>{c.rename}</DropdownMenu.Item>
          <DropdownMenu.Item disabled={archived} onSelect={onArchive}>
            {c.archive}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
