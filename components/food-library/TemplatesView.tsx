'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { retireNutritionTemplate } from '../../app/(app)/food-library/actions';
import type { Locale } from '../../lib/design/preferences';
import { templatesHref } from '../../lib/food-library/model';
import { getMessages } from '../../lib/i18n';
import { AlertDialog } from '../ui/AlertDialog';
import {
  EnergyBar,
  LibraryPanels,
  macroKeys,
  navigateLibraryRows,
  useNarrowLibrary,
} from './LibraryPanels';
import { formatNutritionCount, nutritionCopy } from './nutrition-copy';
import {
  TemplateInspector,
  TemplateActionsMenu,
  TemplateRibbon,
  templateNumber,
  type TemplateRowView,
} from './TemplateInspector';
import { AssignNutritionDialog } from './AssignNutritionDialog';
import { SortMenu } from './SortMenu';

export type { TemplateRowView } from './TemplateInspector';

export function TemplatesView({
  locale,
  workspaceId,
  templates,
  archived = false,
}: {
  locale: Locale;
  workspaceId: string;
  templates: readonly TemplateRowView[];
  archived?: boolean;
}) {
  const c = nutritionCopy(locale);
  const m = getMessages(locale);
  const router = useRouter();
  const narrow = useNarrowLibrary();
  const [query, setQuery] = useState('');
  const [structure, setStructure] = useState('all');
  const [calories, setCalories] = useState('all');
  const [sort, setSort] = useState('edited');
  const [selectedId, setSelectedId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState<TemplateRowView | null>(null);
  const [target, setTarget] = useState<{
    row: TemplateRowView;
    key: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const normalized = query.trim().toLocaleLowerCase(locale);
  const filtered = templates
    .filter((template) => {
      const days = template.preview?.days;
      const kcal = template.preview?.average.kcal;
      return (
        (!normalized ||
          [
            template.name,
            ...(days ?? []).flatMap((day) =>
              day.meals.flatMap((meal) => [
                meal.name,
                ...meal.items.map((item) => item.name),
              ]),
            ),
          ].some((value) =>
            value.toLocaleLowerCase(locale).includes(normalized),
          )) &&
        (structure === 'all' ||
          (days &&
            (structure === 'single' ? days.length === 1 : days.length > 1))) &&
        (calories === 'all' ||
          (kcal != null &&
            (calories === 'low'
              ? kcal < 2000
              : calories === 'high'
                ? kcal > 2800
                : kcal >= 2000 && kcal <= 2800)))
      );
    })
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, locale);
      if (sort === 'kcal' || sort === 'protein')
        return (
          (b.preview?.average[sort] ?? -1) - (a.preview?.average[sort] ?? -1)
        );
      return (b.edited ?? '').localeCompare(a.edited ?? '');
    });
  const selected =
    filtered.find((row) => row.id === selectedId) ??
    (!narrow ? filtered[0] : undefined);
  const maximum = Math.max(
    0,
    ...templates.flatMap(
      (row) =>
        row.preview?.days[0]?.meals.map((meal) => meal.totals.kcal ?? 0) ?? [],
    ),
  );
  const num = (value: number | null | undefined) =>
    templateNumber(value, locale);

  async function archive() {
    if (!target || busy) return;
    setBusy(true);
    const result = await retireNutritionTemplate({
      workspaceId,
      templateId: target.row.id,
      expectedVersion: target.row.version,
      operationKey: target.key,
    }).catch(() => ({ status: 'unavailable' }));
    setBusy(false);
    if (result.status === 'ok') {
      setTarget(null);
      setOpen(false);
      setNotice(m['s93.food.retired']);
      router.refresh();
    } else
      setNotice(
        result.status === 'stale_version'
          ? m['s93.food.retireStale']
          : m['s93.food.retireFailed'],
      );
  }

  return (
    <>
      <LibraryPanels
        locale={locale}
        title={selected?.name ?? c.pickTemplate}
        open={open && !assigning && !target}
        onClose={() => setOpen(false)}
        detail={
          <TemplateInspector
            key={selected?.id}
            template={selected}
            locale={locale}
            workspaceId={workspaceId}
            archived={archived}
            onArchive={() =>
              selected && setTarget({ row: selected, key: crypto.randomUUID() })
            }
            onAssign={() => selected && setAssigning(selected)}
          />
        }
      >
        <div className="fl-toolbar">
          <label className="fl-search">
            <Search size={16} aria-hidden />
            <input
              type="search"
              aria-label={c.searchTemplates}
              placeholder={c.searchTemplates}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <div className="fl-chips">
            <Link
              className="fl-chip"
              href={templatesHref(workspaceId)}
              aria-current={!archived ? 'page' : undefined}
            >
              {c.saved}
            </Link>
            <Link
              className="fl-chip"
              href={templatesHref(workspaceId, null, true)}
              aria-current={archived ? 'page' : undefined}
            >
              {c.archived}
            </Link>
          </div>
          <SortMenu
            label={c.sort}
            value={sort}
            onChange={setSort}
            options={[
              { value: 'edited', label: c.lastEdited },
              { value: 'name', label: c.nameSort },
              { value: 'kcal', label: c.kcalSort },
              { value: 'protein', label: c.proteinSort },
            ]}
          />
        </div>
        <div className="fl-filters">
          {['all', 'single', 'cycle'].map((value) => (
            <button
              key={value}
              className="fl-chip"
              type="button"
              aria-pressed={structure === value}
              onClick={() => setStructure(value)}
            >
              {c[value as 'all' | 'single' | 'cycle']}
            </button>
          ))}
          <span className="fl-caption">{c.calories}</span>
          {(
            [
              ['low', '< 2,000', (kcal: number) => kcal < 2000],
              [
                'middle',
                '2,000–2,800',
                (kcal: number) => kcal >= 2000 && kcal <= 2800,
              ],
              ['high', '> 2,800', (kcal: number) => kcal > 2800],
            ] as const
          ).map(([key, label, includes]) => {
            const count = templates.filter(
              ({ preview }) =>
                preview?.average.kcal != null && includes(preview.average.kcal),
            ).length;
            return (
              <button
                type="button"
                className="fl-chip"
                key={key}
                aria-pressed={calories === key}
                onClick={() => setCalories(calories === key ? 'all' : key)}
              >
                <bdi>{label}</bdi>
                <small>{count}</small>
              </button>
            );
          })}
          <span role="status">
            {num(filtered.length)} {locale === 'ar' ? 'قالب' : 'templates'}
          </span>
        </div>

        <div
          className="fl-columns fl-template-columns fl-column-head"
          aria-hidden
        >
          <span>{c.templates}</span>
          <span>{c.meals}</span>
          <span>{c.calories}</span>
          <span>{locale === 'ar' ? 'ب' : 'P'}</span>
          <span>{locale === 'ar' ? 'ك' : 'C'}</span>
          <span>{locale === 'ar' ? 'د' : 'F'}</span>
          <span>{c.lastEdited}</span>
        </div>
        {notice && (
          <p className="fl-warning p-3" role="status">
            {notice}
          </p>
        )}
        <div
          className="fl-scroll"
          data-templates-view
          onKeyDown={navigateLibraryRows}
        >
          {!filtered.length && (
            <div className="fl-empty">
              <strong>
                {templates.length
                  ? m['states.noResults.title']
                  : m['templates.empty.title']}
              </strong>
              {!templates.length && (
                <span>{m['templates.empty.description']}</span>
              )}
              {!templates.length && !archived && (
                <Link
                  className="fl-chip"
                  href={templatesHref(workspaceId, 'new')}
                >
                  {locale === 'ar' ? 'قالب جديد' : 'New template'}
                </Link>
              )}
            </div>
          )}
          {filtered.map((template) => {
            const preview = template.preview;
            const initial = preview?.days[0];
            const average = preview?.average ?? {
              kcal: null,
              protein: null,
              carbs: null,
              fat: null,
            };
            const range = preview?.range;
            const energy =
              range && range[0] !== range[1]
                ? `${num(Math.round(range[0]))}–${num(Math.round(range[1]))}`
                : num(range ? Math.round(range[0]) : null);
            const active = template.id === selected?.id;
            return (
              <div className="fl-template-row-wrap" key={template.id}>
                <button
                  className="fl-columns fl-template-columns fl-row"
                  type="button"
                  key={template.id}
                  data-template-id={template.id}
                  data-fl-selected={active}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedId(template.id);
                    setOpen(true);
                  }}
                >
                  <span className="fl-row-name">
                    <strong>
                      <bdi>{template.name}</bdi>{' '}
                      <small>v{template.version}</small>
                    </strong>
                    <small>
                      {preview
                        ? preview.days.length > 1
                          ? c.cycle
                          : c.single
                        : c.missing}
                    </small>
                  </span>
                  <span className="fl-row-split fl-detail-column">
                    <TemplateRibbon
                      meals={initial?.meals ?? []}
                      max={maximum}
                    />
                    <small>
                      {formatNutritionCount(
                        initial?.meals.length ?? null,
                        locale,
                        'meal',
                        c.meals,
                      )}{' '}
                      · {c.firstDay}
                    </small>
                  </span>
                  <span className="fl-row-split">
                    <bdi>
                      <b>{energy}</b>{' '}
                      <small>{locale === 'ar' ? 'سعرة' : 'kcal'}</small>
                    </bdi>
                    <EnergyBar values={average} />
                  </span>
                  {macroKeys.map((key) => (
                    <span className="fl-num fl-detail-column" key={key}>
                      <b>{num(average[key])}</b>
                      <small>{locale === 'ar' ? 'جم' : 'g'}</small>
                    </span>
                  ))}
                  <span className="fl-caption fl-detail-column fl-template-edited">
                    {template.edited
                      ? new Intl.DateTimeFormat(
                          locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
                          { month: 'short', day: 'numeric', timeZone: 'UTC' },
                        ).format(new Date(template.edited))
                      : '—'}
                  </span>
                  <span className="fl-compact-row">
                    <bdi>
                      {macroKeys.map((key) => num(average[key])).join(' · ')}{' '}
                      {locale === 'ar' ? 'جم' : 'g'}
                    </bdi>
                  </span>
                </button>
                <div className="fl-template-row-actions">
                  {archived ? (
                    <button
                      className="fl-chip"
                      type="button"
                      disabled
                      title={c.unavailable}
                    >
                      {c.restore}
                    </button>
                  ) : (
                    <button
                      className="fl-chip"
                      type="button"
                      onClick={() => setAssigning(template)}
                    >
                      {c.assign}
                    </button>
                  )}
                  <TemplateActionsMenu
                    locale={locale}
                    archived={archived}
                    onArchive={() =>
                      setTarget({ row: template, key: crypto.randomUUID() })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </LibraryPanels>
      {assigning && (
        <AssignNutritionDialog
          locale={locale}
          workspaceId={workspaceId}
          template={assigning}
          onClose={() => setAssigning(null)}
        />
      )}
      <AlertDialog
        open={target !== null}
        busy={busy}
        onOpenChange={(next) => {
          if (!next && !busy) setTarget(null);
        }}
        title={m['s93.food.retireTitle']}
        description={m['s93.food.retireBody'].replace(
          '{name}',
          target?.row.name ?? '',
        )}
        confirmLabel={busy ? m['s93.food.saving'] : m['s93.food.retireConfirm']}
        cancelLabel={m['s93.food.retireCancel']}
        onConfirm={() => void archive()}
      />
    </>
  );
}
