'use client';

import { Search, TriangleAlert, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  fill,
  fmtNumber,
  foodsHref,
  type BasisFilter,
  type FoodRowView,
} from '../../lib/food-library/model';
import { buttonVariants } from '../ds/Button';
import { SegmentedControl } from '../ds/SegmentedControl';
import { FoodInspector, warningForFood } from './FoodInspector';
import {
  EnergyBar,
  LibraryPanels,
  MacroLegend,
  macroKeys,
  navigateLibraryRows,
  useNarrowLibrary,
} from './LibraryPanels';
import { nutritionCopy } from './nutrition-copy';
import { loadFoodPage } from '../../app/(app)/food-library/actions';

export function FoodsView({
  locale,
  workspaceId,
  q,
  basis,
  cursor,
  rows,
  hasMore,
  nextCursor,
}: {
  locale: Locale;
  workspaceId: string | null;
  q: string;
  basis: BasisFilter;
  cursor: string | null;
  rows: readonly FoodRowView[];
  hasMore: boolean;
  nextCursor: string | null;
}) {
  const m = getMessages(locale);
  const c = nutritionCopy(locale);
  const router = useRouter();
  const isNarrow = useNarrowLibrary();
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typed, setTyped] = useState(q);
  const [searchFocused, setSearchFocused] = useState(false);
  const [queryFromRoute, setQueryFromRoute] = useState(q);
  const [selectedId, setSelectedId] = useState<string>();
  const [open, setOpen] = useState(false);
  const routeKey = JSON.stringify([q, basis, workspaceId, cursor]);
  const [loadedPage, setPages] = useState<{
    key: string;
    rows: FoodRowView[];
    next: string | null;
  }>({ key: routeKey, rows: [], next: nextCursor });
  const pages =
    loadedPage.key === routeKey
      ? loadedPage
      : { key: routeKey, rows: [], next: nextCursor };
  if (q !== queryFromRoute) {
    setQueryFromRoute(q);
    if (!searchFocused) setTyped(q);
  }
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const statusId = useId();

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  function search(value: string, nextBasis: BasisFilter) {
    if (timer.current) clearTimeout(timer.current);
    startTransition(() =>
      router.replace(
        foodsHref({ workspaceId, q: value.trim(), basis: nextBasis }),
        { scroll: false },
      ),
    );
  }

  const displayed = [...rows, ...pages.rows];
  const selected =
    displayed.find((row) => row.id === selectedId) ??
    (!isNarrow ? displayed[0] : undefined);
  const unit = (row: FoodRowView) =>
    m[row.basis === 'ml' ? 's93.food.unitMl' : 's93.food.unitG'];
  const per = (row: FoodRowView) =>
    m[
      row.basis === 'ml' ? 'catalog.foodPer100ml' : 'catalog.foodPer100g'
    ].replace('{amount}', '100');
  const number = (value: number | null | undefined) =>
    value == null ? '—' : fmtNumber(value, locale);
  const count =
    pages.next || (hasMore && !pages.rows.length)
      ? fill(m['s93.food.shownMore'], { count: number(displayed.length) })
      : displayed.length === 1
        ? m['s93.food.shownOne']
        : fill(m['s93.food.shown'], { count: number(displayed.length) });

  async function loadMore() {
    if (!pages.next || loadingMore) return;
    setLoadingMore(true);
    setLoadError(false);
    try {
      const result = await loadFoodPage({
        q,
        basis,
        cursor: pages.next,
        locale,
      });
      if (result)
        setPages({
          key: routeKey,
          rows: [...pages.rows, ...result.rows],
          next: result.nextCursor,
        });
      else setLoadError(true);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <LibraryPanels
      locale={locale}
      title={selected?.name ?? c.pickFood}
      open={open && Boolean(selected)}
      onClose={() => setOpen(false)}
      detail={
        <FoodInspector
          key={selected?.id}
          row={selected}
          locale={locale}
          workspaceId={workspaceId}
        />
      }
    >
      <form
        role="search"
        className="fl-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          search(typed, basis);
        }}
      >
        <div className="fl-search">
          <Search size={16} aria-hidden />
          <input
            ref={input}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            value={typed}
            name="q"
            type="search"
            maxLength={120}
            autoComplete="off"
            aria-label={m['s93.food.search']}
            aria-describedby={statusId}
            placeholder={m['s93.food.searchPlaceholder']}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setTyped(value);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => search(value, basis), 350);
            }}
          />
          {typed && (
            <button
              className="fl-icon"
              type="button"
              aria-label={m['s93.food.clear']}
              onClick={() => {
                setTyped('');
                search('', basis);
                input.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <SegmentedControl<BasisFilter | 'all'>
          aria-label={m['s93.food.basisGroup']}
          value={basis || 'all'}
          onValueChange={(next) => search(typed, next === 'all' ? '' : next)}
          segments={[
            { value: 'all', label: m['s93.food.basisAll'] },
            { value: 'g', label: `100 ${m['s93.food.unitG']}` },
            { value: 'ml', label: `100 ${m['s93.food.unitMl']}` },
          ]}
        />
        <select
          className="fl-select"
          aria-label={c.sort}
          title={c.unavailable}
          disabled
          value="default"
        >
          <option value="default">{c.sort}</option>
          {[
            c.nameSort,
            c.kcalSort,
            c.proteinSort,
            c.carbsSort,
            c.fatSort,
            c.densitySort,
            c.newest,
          ].map((label) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </form>
      <div className="fl-filters">
        <span>{c.weighing}</span>
        {(['raw', 'cooked', 'not_applicable'] as const).map((state) => (
          <button
            key={state}
            type="button"
            className="fl-chip"
            disabled
            title={c.unavailable}
          >
            {c[state]}
          </button>
        ))}
        <span id={statusId} role="status">
          {pending
            ? m['s93.food.searching']
            : !displayed.length && (q || basis)
              ? m['states.noResults.title']
              : count}
        </span>
      </div>
      <MacroLegend locale={locale} />
      <div className="fl-columns fl-column-head" aria-hidden>
        <span>{c.food}</span>
        <span>{c.split}</span>
        <span className="fl-num">{locale === 'ar' ? 'سعر' : 'kcal'}</span>
        {[
          ...(locale === 'ar' ? ['ب', 'ك', 'د'] : ['P', 'C', 'F']),
          c.fiber,
        ].map((name) => (
          <span className="fl-num" key={name}>
            {name}
          </span>
        ))}
      </div>
      <div
        className="fl-scroll"
        aria-busy={pending || loadingMore || undefined}
        aria-label={c.library}
        onKeyDown={navigateLibraryRows}
        data-foods-view
      >
        {!displayed.length && (
          <div className="fl-empty">
            <Search size={22} />
            <strong>
              {q || basis
                ? m['states.noResults.title']
                : m['states.foods.empty.title']}
            </strong>
            <span>
              {q || basis
                ? m['s93.food.noResultsDescription']
                : m['states.foods.empty.description']}
            </span>
          </div>
        )}
        {displayed.map((row) => {
          const active = row.id === selected?.id;
          const warning = warningForFood(row);
          return (
            <button
              type="button"
              className="fl-columns fl-row"
              key={row.id}
              data-food-id={row.id}
              data-fl-selected={active}
              aria-pressed={active}
              onClick={() => {
                setSelectedId(row.id);
                setOpen(true);
              }}
            >
              <span className="fl-row-name">
                <strong title={row.name}>
                  <bdi>{row.name}</bdi>
                </strong>
                <small>
                  {[
                    row.otherName,
                    row.weighing && c[row.weighing],
                    row.preparation,
                  ]
                    .filter(Boolean)
                    .map((part, index) => (
                      <span key={index}>
                        {index !== 0 && ' · '}
                        <bdi>{part}</bdi>
                      </span>
                    ))}
                </small>
              </span>
              <span className="fl-row-split fl-detail-column">
                <EnergyBar values={row} />
                <small>{per(row)}</small>
              </span>
              <span className="fl-num">
                <b>{number(row.kcal)}</b>
                {warning && (
                  <TriangleAlert size={14} aria-label={c.mismatch}>
                    <title>{c.mismatch}</title>
                  </TriangleAlert>
                )}
              </span>
              {[...macroKeys, 'fiber' as const].map((key) => (
                <span className="fl-num fl-detail-column" key={key}>
                  <b>{number(row[key])}</b>
                  {row[key] != null && (
                    <small>{locale === 'ar' ? 'جم' : 'g'}</small>
                  )}
                </span>
              ))}
              <span className="fl-compact-row">
                <EnergyBar values={row} />
                <bdi>
                  {macroKeys.map((key) => number(row[key])).join(' · ')}{' '}
                  {locale === 'ar' ? 'جم' : 'g'}
                </bdi>
                <span>100 {unit(row)}</span>
              </span>
            </button>
          );
        })}
        {(pages.next || cursor || loadError) && (
          <div className="fl-more">
            {cursor && (
              <Link href={foodsHref({ workspaceId, q, basis })}>
                {m['s93.food.firstPage']}
              </Link>
            )}
            {loadError && (
              <p className="fl-warning" role="alert">
                {m['s93.food.errorBody']}
              </p>
            )}
            {pages.next && (
              <button
                className={buttonVariants({ variant: 'gray', size: 'md' })}
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? m['s93.food.searching'] : c.load}
              </button>
            )}
          </div>
        )}
      </div>
    </LibraryPanels>
  );
}
