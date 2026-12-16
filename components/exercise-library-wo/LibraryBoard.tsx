'use client';

import { PageHeader } from '../ds/PageHeader';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import {
  Dumbbell,
  ArrowLeftRight,
  Plus,
  Search,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { getMessages } from '../../lib/i18n/index';
import { variationsHref } from '../../lib/exercise-library/model';
import { Select } from '../ui/Select';
import {
  copy,
  names as termNames,
  repsText,
  restText,
  searchTerms,
} from './copy';
import { EditorSheet, type EditorMode } from './EditorSheet';
import { FilterRail } from './FilterRail';
import { Inspector } from './Inspector';
import {
  activeCount,
  displayName,
  effectiveVideo,
  facetCounts,
  filterExercises,
  indexExercises,
  noFilters,
  PAGE_SIZE,
  type Exercise,
  type Filters,
  type Sort,
} from './model';
import styles from './board.module.css';

const INSPECTOR_BESIDE = 1100;
const RAIL_BESIDE = 760;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry!.contentRect.width),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Drawer({
  open,
  onClose,
  title,
  dir,
  side,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  dir: 'ltr' | 'rtl';
  side: 'start' | 'end';
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.scrim} />
        <Dialog.Content
          className={styles.drawer}
          data-side={side}
          dir={dir}
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function LibraryBoard({
  exercises,
  workspaceId,
  workspaceName,
  initialExercise,
  locale: initialLocale,
}: {
  exercises: Exercise[];
  workspaceId: string;
  workspaceName: string;
  initialExercise: string | null;
  locale: Locale;
}) {
  const live = useLocaleMessages(initialLocale);
  const locale = live.locale as 'en' | 'ar';
  const messages = live.messages;
  const t = useMemo(() => copy(messages), [messages]);
  const names = useMemo(() => termNames(messages), [messages]);
  const terms = useMemo(
    () => searchTerms(getMessages('en'), getMessages('ar')),
    [],
  );
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();

  const rows = useMemo(
    () => indexExercises(exercises, terms),
    [exercises, terms],
  );
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const view = useMemo(
    () =>
      filterExercises(rows, filters, locale, {
        muscle: (code) => [names.muscle(code)],
        equipment: (code) => [names.equipment(code)],
      }),
    [rows, filters, locale, names],
  );
  const counts = useMemo(() => facetCounts(rows, filters), [rows, filters]);
  const change = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setLimit(PAGE_SIZE);
  };

  const [pageRef, width] = useWidth();
  // Unmeasured renders both panes; the stylesheet hides what does not fit.
  const beside = width === null || width >= INSPECTOR_BESIDE;
  const railBeside = width === null || width >= RAIL_BESIDE;
  const [picked, setPicked] = useState<string | null>(initialExercise);
  const [sheet, setSheet] = useState<'filters' | 'inspector' | null>(null);
  const [editor, setEditor] = useState<{
    mode: EditorMode;
    id: string | null;
  } | null>(null);
  const [announce, setAnnounce] = useState('');

  const selected =
    rows.find((row) => row.id === picked) ?? (beside ? view[0] : undefined);
  const position = selected
    ? view.findIndex((row) => row.id === selected.id) + 1
    : 0;

  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);

  function select(id: string, open = true) {
    setPicked(id);
    if (open && !beside) setSheet('inspector');
    const url = new URL(window.location.href);
    url.searchParams.set('exercise', id);
    window.history.replaceState(window.history.state, '', url);
  }

  function step(delta: number, focus = false) {
    const index = Math.min(
      view.length - 1,
      Math.max(0, (position ? position - 1 : -1) + delta),
    );
    const row = view[index];
    if (!row) return;
    if (index >= limit) setLimit((n) => n + PAGE_SIZE);
    select(row.id, false);
    window.requestAnimationFrame(() => {
      const node = list.current?.querySelector<HTMLElement>(
        `[data-id="${row.id}"]`,
      );
      node?.scrollIntoView?.({ block: 'nearest' });
      if (focus) node?.focus();
    });
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        target.closest('input, textarea, [role=dialog], [contenteditable]')
      )
        return;
      event.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // A new result set starts at its top.
  useEffect(() => {
    list.current?.scrollTo?.({ top: 0 });
  }, [filters]);

  // Reveal the next page as the end approaches; the button stays for keyboards.
  useEffect(() => {
    const node = more.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setLimit((n) => n + PAGE_SIZE);
      },
      { rootMargin: '320px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [limit, view]);

  const videosHref = variationsHref(workspaceId);
  const rail = (
    <FilterRail
      filters={filters}
      counts={counts}
      names={names}
      t={t}
      onChange={change}
    />
  );
  const inspector = selected && (
    <Inspector
      exercise={selected}
      rows={rows}
      position={position}
      total={view.length}
      workspaceName={workspaceName}
      videosHref={`${videosHref}${videosHref.includes('?') ? '&' : '?'}exercise=${selected.id}`}
      locale={locale}
      names={names}
      t={t}
      onStep={(delta) => step(delta)}
      onSelect={(id) => select(id)}
      onEdit={() => {
        setSheet(null);
        setEditor({
          mode: selected.scope === 'global' ? 'customize' : 'edit',
          id: selected.id,
        });
      }}
      onClose={beside ? undefined : () => setSheet(null)}
    />
  );

  const chips: [string, string, () => void][] = [
    ...filters.muscles.map((code): [string, string, () => void] => [
      code,
      names.muscle(code),
      () => change({ muscles: filters.muscles.filter((c) => c !== code) }),
    ]),
    ...filters.equipment.map((code): [string, string, () => void] => [
      code,
      names.equipment(code),
      () => change({ equipment: filters.equipment.filter((c) => c !== code) }),
    ]),
    ...(filters.source === 'all'
      ? []
      : [
          [
            'source',
            t(filters.source === 'global' ? 'sourceGlobal' : 'sourceWorkspace'),
            () => change({ source: 'all' }),
          ] as [string, string, () => void],
        ]),
    ...(filters.video === 'all'
      ? []
      : [
          [
            'video',
            t(filters.video === 'with' ? 'hasVideo' : 'noVideoShort'),
            () => change({ video: 'all' }),
          ] as [string, string, () => void],
        ]),
  ];

  const editing = editor?.id
    ? (rows.find((row) => row.id === editor.id) ?? null)
    : null;

  return (
    <div ref={pageRef} className={`${styles.page} ${styles.library}`}>
      <PageHeader
        icon={<Dumbbell />}
        title={t('title')}
        subtitle={t('subtitle', { workspace: workspaceName })}
        actions={
          <div className={styles.actions}>
            <Link className={styles.secondaryButton} href={videosHref}>
              <Video size={15} aria-hidden />
              {t('videos')}
            </Link>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setEditor({ mode: 'create', id: null })}
            >
              <Plus size={15} aria-hidden />
              {t('add')}
            </button>
          </div>
        }
      />

      <div className={styles.columns}>
        {railBeside && (
          <aside className={styles.rail} aria-label={t('filters')}>
            {rail}
          </aside>
        )}

        <section className={styles.directory} aria-label={t('title')}>
          <div className={styles.toolbar}>
            <span className={styles.search}>
              <Search size={16} aria-hidden />
              <input
                ref={search}
                type="search"
                aria-label={t('search')}
                placeholder={t('searchHint')}
                value={filters.query}
                onChange={(event) => change({ query: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    step(position ? 0 : 1, true);
                  }
                  if (event.key === 'Escape') change({ query: '' });
                }}
              />
              <kbd aria-hidden="true">/</kbd>
            </span>
            {!railBeside && (
              <button
                type="button"
                className={styles.secondaryButton}
                aria-haspopup="dialog"
                onClick={() => setSheet('filters')}
              >
                <SlidersHorizontal size={15} aria-hidden />
                {t('filters')}
                {activeCount(filters) > 0 && (
                  <span className={styles.count}>{activeCount(filters)}</span>
                )}
              </button>
            )}
            <div className={styles.sort}>
              <Select
                label={t('sort')}
                closeLabel={t('close')}
                dir={dir}
                value={filters.sort}
                onChange={(sort) => change({ sort: sort as Sort })}
                data={[
                  { value: 'name', label: t('sortName') },
                  { value: 'muscle', label: t('sortMuscle') },
                  { value: 'equipment', label: t('sortEquipment') },
                ]}
              />
            </div>
          </div>

          <div className={styles.resultBar}>
            <p role="status">
              {t(view.length === 1 ? 'oneExercise' : 'nExercises', {
                n: view.length,
              })}
            </p>
            <ul>
              <AnimatePresence initial={false} mode="popLayout">
                {chips.map(([key, label, remove]) => (
                  <motion.li
                    key={key}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.18 }}
                  >
                    <button
                      type="button"
                      className={styles.activeChip}
                      aria-label={t('removeFilter', { name: label })}
                      onClick={remove}
                    >
                      {label}
                      <X size={12} aria-hidden />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>

          <div className={styles.columnHead} aria-hidden="true">
            <span>{t('colExercise')}</span>
            <span>{t('muscles')}</span>
            <span>{t('equipment')}</span>
            <span>{t('colDefaults')}</span>
            <span />
          </div>

          <div ref={list} className={styles.list}>
            {view.length ? (
              <ul
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
                    return;
                  event.preventDefault();
                  step(event.key === 'ArrowDown' ? 1 : -1, true);
                }}
              >
                {view.slice(0, limit).map((row) => {
                  const name = displayName(row, locale);
                  const other = locale === 'ar' ? row.nameEn : row.nameAr;
                  const reps = repsText(row.reps);
                  const rest = restText(row.rest, t);
                  const alternatives = row.alternatives?.length ?? 0;
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        className={styles.row}
                        data-id={row.id}
                        aria-current={selected?.id === row.id || undefined}
                        onClick={() => select(row.id)}
                      >
                        <span className={styles.name}>
                          <strong>
                            <bdi>{name}</bdi>
                            {row.scope === 'workspace' && (
                              <em>{t('sourceWorkspace')}</em>
                            )}
                          </strong>
                          {other && other !== name && (
                            <small>
                              <bdi>{other}</bdi>
                            </small>
                          )}
                        </span>
                        <span className={styles.muscleCell}>
                          <strong>
                            {row.primary ? names.muscle(row.primary) : '—'}
                          </strong>
                          <small>
                            {row.secondary.map(names.muscle).join(', ')}
                          </small>
                        </span>
                        <span className={styles.equipmentCell}>
                          {row.equipment.map(names.equipment).join(', ') || '—'}
                        </span>
                        <span className={styles.defaultsCell}>
                          <strong>
                            {reps ? (
                              <>
                                <bdi dir="ltr">{reps}</bdi> {t('repsShort')}
                              </>
                            ) : (
                              '—'
                            )}
                          </strong>
                          <small>
                            {[
                              row.rir !== null && `${t('rir')} ${row.rir}`,
                              rest && t('restValue', { n: rest }),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </span>
                        <span className={styles.meta}>
                          {effectiveVideo(row) && (
                            <span
                              data-own={row.overrideVideo ? '' : undefined}
                              title={t('hasVideo')}
                            >
                              <Video size={14} aria-label={t('hasVideo')} />
                            </span>
                          )}
                          {alternatives > 0 && (
                            <span title={t('alternatives')}>
                              <ArrowLeftRight
                                size={13}
                                aria-label={t('alternatives')}
                              />
                              {alternatives}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={styles.empty}>
                <h2>{rows.length ? t('noResultsTitle') : t('emptyTitle')}</h2>
                <p>{rows.length ? t('noResultsBody') : t('emptyBody')}</p>
                {rows.length > 0 && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => change(noFilters)}
                  >
                    {t('clearAll')}
                  </button>
                )}
              </div>
            )}
            {view.length > limit && (
              <button
                ref={more}
                type="button"
                className={styles.more}
                onClick={() => setLimit((n) => n + PAGE_SIZE)}
              >
                {t('showMore', { shown: limit, total: view.length })}
              </button>
            )}
          </div>
        </section>

        {beside && (
          <aside className={styles.inspector} aria-label={t('details')}>
            {inspector || (
              <p className={styles.emptyInspector}>{t('selectHint')}</p>
            )}
          </aside>
        )}
      </div>

      <p className="sr-only" role="status">
        {announce}
      </p>

      <Drawer
        open={!railBeside && sheet === 'filters'}
        onClose={() => setSheet(null)}
        title={t('filters')}
        dir={dir}
        side="start"
      >
        <div className={styles.drawerScroll}>{rail}</div>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => setSheet(null)}
        >
          {t('showResults', { n: view.length })}
        </button>
      </Drawer>
      <Drawer
        open={!beside && sheet === 'inspector' && !!selected}
        onClose={() => setSheet(null)}
        title={t('details')}
        dir={dir}
        side="end"
      >
        {inspector}
      </Drawer>

      {editor && (
        <EditorSheet
          mode={editor.mode}
          exercise={editing}
          rows={rows}
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          locale={locale}
          names={names}
          t={t}
          onClose={() => setEditor(null)}
          onSaved={(id) => {
            setEditor(null);
            setAnnounce(t('saved'));
            if (id) select(id, false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
