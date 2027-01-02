'use client';

/*
 * P04b toolbar: C08 search tokens + C05 Filter (nested multi-select menu) + C07 Columns control, with removable filter chips.
 * Layout is inspiration-level (Twenty People view bar: search start, controls end, chips under) on Apple tokens.
 */
import { useMemo, type ReactNode } from 'react';
import { ListFilter, X } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import {
  EXPIRY_FILTERS,
  STATUS_FILTERS,
  TRAINER_UNASSIGNED,
  URGENCY_FILTERS,
  activeFilterCount,
  filterChips,
  type FilterCategory,
  type FilterState,
} from '../../lib/client-directory/table-filters';
import {
  countUnit,
  fill,
  type ClientsTableCopy,
} from '../../lib/client-directory/table-copy';
import { durationParts } from '../../lib/client-directory/table-model';
import { COLUMN_IDS } from '../../lib/client-directory/table-layout';
import type {
  PackageFilterGroup,
  TrainerFilterOption,
} from '../../lib/client-directory/filter-options';
import { numberingLocale } from '../../lib/i18n/format';
import NestedMenu, { type NestedMenuItem } from './NestedMenu';
import { SearchTokens } from './SearchTokens';
import { ColumnsControl } from './ColumnsControl';
import type { useColumnLayout } from './use-column-layout';

const FSI = '⁨';
const PDI = '⁩';
const isolate = (text: string, locale: Locale) =>
  locale === 'ar' ? `${FSI}${text}${PDI}` : text;

const NONE: readonly FilterCategory[] = [];
export function ClientsToolbar({
  copy,
  locale,
  dir,
  tokens,
  onTokensChange,
  filters,
  onToggleFilter,
  onRemoveFilter,
  onClearFilters,
  packages,
  trainers,
  trainerUnassignedCount = 0,
  trainerStatus = 'ok',
  workspaces,
  columnIds,
  layout,
  actionsExtra,
  search,
  soonDays,
  phone,
  words,
  scope,
  without = NONE,
}: {
  copy: ClientsTableCopy;
  locale: Locale;
  dir: 'ltr' | 'rtl';
  tokens: string[];
  onTokensChange: (tokens: string[]) => void;
  filters: FilterState;
  onToggleFilter: (category: FilterCategory, value: string) => void;
  onRemoveFilter: (category: FilterCategory, value: string) => void;
  onClearFilters: () => void;
  packages: PackageFilterGroup[];
  trainers: TrainerFilterOption[];
  trainerUnassignedCount?: number;
  trainerStatus?: 'loading' | 'ok' | 'unavailable';
  workspaces?: { id: string; name: string }[];
  columnIds?: readonly import('@/lib/client-directory/table-columns').ClientsColumnId[];
  layout: ReturnType<typeof useColumnLayout>;
  /** P04c: extra toolbar control (CSV Import). */
  actionsExtra?: ReactNode;
  /** Another search field in the place of the usual one. */
  search?: ReactNode;
  /** How many days "expiring" means here, when it isn't the list's own three. */
  soonDays?: number;
  /** What stands in the place of the columns and the extra controls on a phone. */
  phone?: ReactNode;
  /** Names that say the same as this list's columns. */
  words?: {
    column: Partial<ClientsTableCopy['columns']>;
    category: Partial<Record<FilterCategory, string>>;
    urgency: Record<(typeof URGENCY_FILTERS)[number], string>;
  };
  /** Whose clients these are, for a reader who has some of their own. A choice of its own, where owners bring clients in. */
  scope?: ReactNode;
  /** Filters this list does not offer. */
  without?: readonly FilterCategory[];
}) {
  const count = activeFilterCount(filters);
  const categoryName = (category: FilterCategory) =>
    words?.category[category] ?? copy.toolbar.filterCategory[category];
  const urgencyName = words?.urgency ?? copy.urgencyLevel;
  const packageLabel = useMemo(
    () => (group: PackageFilterGroup) => {
      const duration = durationParts(group.durationDays);
      const length = duration
        ? countUnit(
            duration.value,
            duration.unit === 'month' ? copy.units.month : copy.units.day,
            locale,
          )
        : '';
      return `${isolate(group.name, locale)}${length ? ` · ${length}` : ''}`;
    },
    [copy.units.day, copy.units.month, locale],
  );

  const items = useMemo<NestedMenuItem[]>(() => {
    const leaf = (
      category: FilterCategory,
      value: string,
      label: string,
    ): NestedMenuItem => ({
      id: `${category}:${value}`,
      label,
      checked: (filters[category] as string[]).includes(value),
      keepOpen: true,
    });
    const empty = (label: string): NestedMenuItem[] => [
      { id: 'empty', label, disabled: true },
    ];
    const every: NestedMenuItem[] = [
      ...(workspaces && workspaces.length > 0
        ? [
            {
              id: 'workspaceIds',
              label: copy.toolbar.filterCategory.workspaceIds,
              items: workspaces.map((ws) =>
                leaf('workspaceIds', ws.id, isolate(ws.name, locale)),
              ),
            },
          ]
        : []),
      {
        id: 'status',
        label: copy.toolbar.filterCategory.status,
        items: STATUS_FILTERS.map((value) =>
          leaf('status', value, copy.status[value]),
        ),
      },
      {
        id: 'packageIds',
        label: copy.toolbar.filterCategory.packageIds,
        items: packages.length
          ? packages.map((group) =>
              leaf('packageIds', group.key, packageLabel(group)),
            )
          : empty(copy.toolbar.noPackages),
      },
      {
        id: 'trainerIds',
        label: copy.toolbar.filterCategory.trainerIds,
        items:
          trainerStatus === 'loading'
            ? empty(copy.toolbar.loadingTrainers)
            : trainerStatus === 'unavailable'
              ? empty(copy.toolbar.trainersUnavailable)
              : trainers.length > 0 || trainerUnassignedCount > 0
                ? [
                    ...trainers.map((trainer) =>
                      leaf(
                        'trainerIds',
                        trainer.id,
                        isolate(trainer.name, locale),
                      ),
                    ),
                    ...(trainerUnassignedCount > 0
                      ? [
                          leaf(
                            'trainerIds',
                            TRAINER_UNASSIGNED,
                            copy.unassigned,
                          ),
                        ]
                      : []),
                  ]
                : empty(copy.toolbar.noTrainers),
      },
      {
        id: 'expiry',
        label: words?.category.expiry ?? copy.toolbar.filterCategory.expiry,
        items: EXPIRY_FILTERS.map((value) =>
          leaf('expiry', value, copy.toolbar.expiryOption[value]),
        ),
      },
      {
        id: 'urgency',
        label: words?.category.urgency ?? copy.toolbar.filterCategory.urgency,
        items: URGENCY_FILTERS.map((value) =>
          leaf('urgency', value, urgencyName[value]),
        ),
      },
    ];
    const root = every.filter(
      (item) => !without.includes(item.id as FilterCategory),
    );
    if (count > 0)
      root.push({
        id: 'clear',
        label: copy.toolbar.clearFilters,
        danger: true,
      });
    return root;
  }, [
    copy,
    count,
    filters,
    locale,
    packageLabel,
    packages,
    trainerStatus,
    trainerUnassignedCount,
    trainers,
    urgencyName,
    without,
    words,
    workspaces,
  ]);

  const chipLabel = (category: FilterCategory, value: string): string => {
    switch (category) {
      case 'workspaceIds': {
        const ws = workspaces?.find((item) => item.id === value);
        return ws ? isolate(ws.name, locale) : value;
      }
      case 'status': {
        const name = copy.status[value as keyof typeof copy.status];
        return value === 'expiring' && soonDays
          ? `${name}${locale === 'ar' ? '، خلال ' : ', within '}${countUnit(soonDays, copy.units.day, locale)}`
          : name;
      }
      case 'packageIds': {
        const group = packages.find((item) => item.key === value);
        return group ? packageLabel(group) : value;
      }
      case 'trainerIds': {
        if (value === TRAINER_UNASSIGNED) return copy.unassigned;
        const trainer = trainers.find((item) => item.id === value);
        return trainer ? isolate(trainer.name, locale) : value;
      }
      case 'expiry':
        return copy.toolbar.expiryOption[
          value as keyof typeof copy.toolbar.expiryOption
        ];
      case 'urgency':
        return urgencyName[value as keyof typeof urgencyName];
    }
  };

  const countText = new Intl.NumberFormat(numberingLocale(locale), {
    useGrouping: false,
  }).format(count);

  return (
    <div
      className="ct-toolbar"
      role="group"
      aria-label={copy.toolbar.label}
      data-tour="wo-clients-search"
    >
      <div className="ct-toolbar-row">
        <div className="ct-toolbar-search">
          {search ?? (
            <SearchTokens
              tokens={tokens}
              onTokensChange={onTokensChange}
              copy={copy}
              dir={dir}
            />
          )}
        </div>
        <div className="ct-toolbar-actions">
          <NestedMenu
            items={items}
            rootTitle={copy.toolbar.filterTitle}
            triggerLabel={copy.toolbar.filter}
            triggerIcon={<ListFilter size={16} aria-hidden="true" />}
            triggerBadge={
              count > 0 ? (
                <span
                  className="ct-count"
                  data-testid="filter-count"
                  aria-label={fill(copy.toolbar.filterActive, { n: countText })}
                >
                  {countText}
                </span>
              ) : null
            }
            align="start"
            dir={dir}
            className="ct-filter"
            backLabel={copy.toolbar.back}
            emptyLabel={copy.toolbar.nothingHere}
            onSelect={(item) => {
              if (item.id === 'clear') return onClearFilters();
              const [category, ...rest] = String(item.id).split(':');
              if (rest.length)
                onToggleFilter(category as FilterCategory, rest.join(':'));
            }}
          />
          {phone ? <span className="ct-narrow">{phone}</span> : null}
          <span className={phone ? 'ct-wide' : 'contents'}>
            <ColumnsControl
              columns={
                columnIds ?? COLUMN_IDS.filter((id) => id !== 'workspace')
              }
              isVisible={layout.isVisible}
              onToggle={layout.toggleVisible}
              onReset={() => void layout.reset()}
              resetDisabled={layout.isDefault}
              copy={copy}
              dir={dir}
              columnLabels={words && { ...copy.columns, ...words.column }}
            />
            {actionsExtra}
          </span>
        </div>
        {scope}
      </div>
      {count > 0 ? (
        <div
          className="ct-chips"
          role="group"
          aria-label={copy.toolbar.filterChips}
        >
          {filterChips(filters).map((chip) => {
            const label = chipLabel(chip.category, chip.value);
            return (
              <span
                className="ct-chip"
                key={`${chip.category}:${chip.value}`}
                data-category={chip.category}
              >
                <span className="ct-chip-cat">
                  {categoryName(chip.category)}
                </span>
                <span className="ct-chip-value">{label}</span>
                <button
                  type="button"
                  className="ct-chip-x"
                  aria-label={fill(copy.toolbar.removeFilter, { label })}
                  onClick={() => onRemoveFilter(chip.category, chip.value)}
                >
                  <X aria-hidden="true" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            className="ct-chip-clear"
            onClick={onClearFilters}
          >
            {copy.toolbar.clearFilters}
          </button>
        </div>
      ) : null}
    </div>
  );
}
