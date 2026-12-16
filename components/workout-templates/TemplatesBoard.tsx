'use client';

import { PageHeader } from '../ds/PageHeader';
import { ClipboardList, ArrowDown, ArrowUp, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { writeWorkoutLabTemplate } from '../workout-planner/workout-lab-actions';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { en } from '../../lib/i18n/messages/en';
import { ar } from '../../lib/i18n/messages/ar';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { Locale } from '../../lib/design/preferences';
import { retireTemplateAction } from './actions';
import { AssignDialog } from './AssignDialog';
import { copy } from './copy';
import {
  FREQUENCIES,
  MODIFIED,
  PAGE_SIZE,
  SORTS,
  applyFilters,
  fold,
  noFilters,
  ribbonScale,
  summarize,
  type ExerciseInfo,
  type Filters,
  type Match,
  type TemplateRecord,
} from './model';
import { Ribbon, Segmented } from './parts';
import { Preview } from './Preview';
import lib from '../exercise-library-wo/board.module.css';
import styles from './templates.module.css';

type Dialog = 'assign' | 'rename' | 'delete' | null;

const MATCH_KEY: Record<
  Match['field'],
  Parameters<ReturnType<typeof copy>>[0]
> = {
  name: 'matchName',
  notes: 'matchNotes',
  day: 'matchDay',
  exercise: 'matchExercise',
  muscle: 'matchMuscle',
};

export function TemplatesBoard({
  records,
  exercises,
  unreadable,
  workspaceId,
  workspaceName,
  initialSelected,
  now,
  locale: initialLocale,
}: {
  records: TemplateRecord[];
  exercises: Record<string, ExerciseInfo>;
  unreadable: number;
  workspaceId: string;
  workspaceName: string;
  initialSelected: string | null;
  now: number;
  locale: Locale;
}) {
  const { locale, messages } = useLocaleMessages(initialLocale);
  const t = copy(messages);
  const router = useRouter();
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [selectedId, setSelectedId] = useState(initialSelected);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [drawer, setDrawer] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Parameters<typeof t>[0] | null>(null);
  const [name, setName] = useState('');
  const page = useRef<HTMLDivElement>(null);
  // Stable per attempt, so a retry never creates a second copy.
  const operation = useRef('');

  const base = `/exercise-library?tab=templates&workspace=${workspaceId}`;
  const templates = useMemo(
    () =>
      records.map((record) =>
        summarize(record, new Map(Object.entries(exercises)), locale),
      ),
    [records, exercises, locale],
  );
  const scale = useMemo(() => ribbonScale(templates), [templates]);
  const muscle = (code: string) =>
    (messages as Record<string, string>)[`catalog.taxonomy.muscle.${code}`] ??
    code;
  const results = applyFilters(
    templates,
    filters,
    (code) => {
      const key = `catalog.taxonomy.muscle.${code}`;
      return [en, ar].map(
        (set) => (set as Record<string, string>)[key] ?? code,
      );
    },
    now,
  );
  const selected =
    results.find((r) => r.template.id === selectedId)?.template ??
    results[0]?.template ??
    null;
  const date = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { dateStyle: 'medium' },
  );
  const formatDate = (iso: string) => date.format(new Date(iso));
  const filtered =
    filters.query !== '' ||
    filters.frequency !== 'all' ||
    filters.modified !== 'all';

  useEffect(() => {
    const node = page.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setNarrow(entry!.contentRect.width < 820),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.code !== 'KeyN' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target.closest('input,textarea,select,[role=dialog]')
      )
        return;
      event.preventDefault();
      router.push(`${base}&template=new`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [base, router]);

  const change = (patch: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setLimit(PAGE_SIZE);
  };
  const select = (id: string) => {
    setSelectedId(id);
    setNotice(null);
    if (narrow) setDrawer(true);
    const url = new URL(window.location.href);
    url.searchParams.set('selected', id);
    window.history.replaceState(window.history.state, '', url);
  };
  const open = (next: Dialog) => {
    operation.current = crypto.randomUUID();
    setName(selected?.title ?? '');
    setNotice(null);
    setDrawer(false);
    setDialog(next);
  };

  const record = records.find((r) => r.id === selected?.id);
  const write = async (
    title: string,
    existing: boolean,
    key: string,
    done: Parameters<typeof t>[0],
  ) => {
    if (!record) return;
    setBusy(true);
    const result = await writeWorkoutLabTemplate({
      workspaceId,
      ...(existing ? { templateId: record.id, version: record.version } : {}),
      title,
      document: record.document,
      operationKey: key,
    }).catch(() => ({ status: 'unavailable' as const }));
    setBusy(false);
    if (result.status !== 'ok') {
      setNotice(result.status === 'stale_version' ? 'stale' : 'failed');
      return;
    }
    setDialog(null);
    setNotice(done);
    if ('id' in result && result.id) {
      change(noFilters);
      setSelectedId(result.id);
    }
    router.refresh();
  };
  const remove = async () => {
    if (!record) return;
    setBusy(true);
    const result = await retireTemplateAction({
      workspaceId,
      templateId: record.id,
      version: record.version,
      operationKey: operation.current,
    }).catch(() => ({ status: 'unavailable' as const }));
    setBusy(false);
    if (result.status !== 'ok') {
      setNotice(result.status === 'stale_version' ? 'stale' : 'failed');
      return;
    }
    setDialog(null);
    setSelectedId(null);
    setNotice('removed');
    router.refresh();
  };

  const nameTaken = records.some(
    (r) => r.id !== record?.id && fold(r.title) === fold(name),
  );

  const preview = selected ? (
    <Preview
      key={selected.id}
      template={selected}
      scale={scale}
      t={t}
      muscleName={muscle}
      formatDate={formatDate}
      labHref={`${base}&template=${selected.id}`}
      busy={busy}
      onAssign={() => open('assign')}
      onRename={() => open('rename')}
      onDuplicate={() =>
        void write(
          t('copyName', { name: selected.title }).slice(0, 200),
          false,
          crypto.randomUUID(),
          'duplicated',
        )
      }
      onDelete={() => open('delete')}
    />
  ) : null;

  return (
    <div className={`${lib.page} ${styles.page}`} ref={page}>
      <PageHeader
        icon={<ClipboardList />}
        title={t('title')}
        subtitle={t('subtitle', { workspace: workspaceName })}
        actions={
          <div className={lib.actions}>
            <Link href={`${base}&template=new`} className={lib.primaryButton}>
              <Plus size={16} aria-hidden />
              {t('new')}
            </Link>
          </div>
        }
      />

      {records.length === 0 ? (
        <div className={styles.empty}>
          <h2>{t('emptyTitle')}</h2>
          <p>{t('emptyBody')}</p>
          <Link href={`${base}&template=new`} className={lib.primaryButton}>
            {t('new')}
          </Link>
        </div>
      ) : (
        <div className={styles.split} data-narrow={narrow || undefined}>
          <section className={styles.directory} aria-label={t('list')}>
            <div className={styles.controls}>
              <label className={styles.search}>
                <Search size={16} aria-hidden />
                <input
                  type="search"
                  value={filters.query}
                  maxLength={100}
                  onChange={(event) => change({ query: event.target.value })}
                  placeholder={t('search')}
                  aria-label={t('search')}
                />
              </label>
              <div className={styles.filters}>
                <Segmented
                  label={t('frequency')}
                  value={filters.frequency}
                  onChange={(frequency) => change({ frequency })}
                  options={FREQUENCIES.map((value) => ({
                    value,
                    label: value === 'all' ? t('any') : value,
                  }))}
                />
                <label className={styles.select}>
                  <span>{t('modified')}</span>
                  <select
                    value={filters.modified}
                    onChange={(event) =>
                      change({
                        modified: event.target.value as Filters['modified'],
                      })
                    }
                  >
                    {MODIFIED.map((value) => (
                      <option key={value} value={value}>
                        {value === 'all'
                          ? t('anytime')
                          : t('lastDays', { n: value })}
                      </option>
                    ))}
                  </select>
                </label>
                <span className={styles.sortGroup}>
                  <label className={styles.select}>
                    <span>{t('sort')}</span>
                    <select
                      value={filters.sort}
                      onChange={(event) => {
                        const sort = event.target.value as Filters['sort'];
                        change({ sort, ascending: sort === 'name' });
                      }}
                    >
                      {SORTS.map((value) => (
                        <option key={value} value={value}>
                          {t(
                            {
                              modified: 'sortModified',
                              name: 'sortName',
                              days: 'sortDays',
                              sets: 'sortSets',
                            }[value] as 'sortName',
                          )}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className={styles.direction}
                    aria-label={t(
                      filters.ascending ? 'ascending' : 'descending',
                    )}
                    title={t(filters.ascending ? 'ascending' : 'descending')}
                    onClick={() => change({ ascending: !filters.ascending })}
                  >
                    {filters.ascending ? (
                      <ArrowUp size={16} aria-hidden />
                    ) : (
                      <ArrowDown size={16} aria-hidden />
                    )}
                  </button>
                </span>
              </div>
              <div className={styles.resultLine} role="status">
                <span>
                  {t('count', {
                    shown: results.length,
                    total: records.length,
                  })}
                  {unreadable ? ` · ${t('unreadable', { n: unreadable })}` : ''}
                  {notice && !dialog ? ` · ${t(notice)}` : ''}
                </span>
                {filtered ? (
                  <button
                    type="button"
                    className={styles.plain}
                    onClick={() => change(noFilters)}
                  >
                    {t('clear')}
                  </button>
                ) : null}
              </div>
            </div>
            {results.length === 0 ? (
              <div className={styles.empty}>
                <h2>{t('noMatchTitle')}</h2>
                <p>{t('noMatchBody')}</p>
              </div>
            ) : (
              <ul className={styles.list}>
                {results.slice(0, limit).map(({ template, match }) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      className={styles.row}
                      aria-current={
                        template.id === selected?.id ? 'true' : undefined
                      }
                      onClick={() => select(template.id)}
                    >
                      <span className={styles.rowText}>
                        <strong>
                          <bdi>{template.title}</bdi>
                        </strong>
                        <span>
                          {t('rowMeta', {
                            days: template.trainingDays,
                            rest: template.restDays,
                            exercises: template.exerciseCount,
                            sets: template.sets,
                          })}
                        </span>
                        {template.days.some(
                          (day) => !day.rest && !day.exercises.length,
                        ) ? (
                          <span className={styles.warning}>
                            {t('rowEmptyDays', {
                              n: template.days.filter(
                                (day) => !day.rest && !day.exercises.length,
                              ).length,
                            })}
                          </span>
                        ) : null}
                        <span>
                          {match && match.field !== 'name' ? (
                            <>
                              {t(MATCH_KEY[match.field])}:{' '}
                              <bdi>{match.text}</bdi>
                            </>
                          ) : (
                            t('modifiedOn', {
                              date: formatDate(template.updatedAt),
                            })
                          )}
                        </span>
                      </span>
                      <Ribbon days={template.days} scale={scale} t={t} />
                    </button>
                  </li>
                ))}
                {results.length > limit ? (
                  <li>
                    <button
                      type="button"
                      className={styles.plain}
                      onClick={() => setLimit(limit + PAGE_SIZE)}
                    >
                      {t('more')}
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
          </section>
          {narrow ? null : (
            <aside className={styles.aside} aria-label={t('preview')}>
              {preview}
            </aside>
          )}
        </div>
      )}

      {narrow && drawer && preview ? (
        <ResponsiveDialog
          open
          onOpenChange={setDrawer}
          title={t('preview')}
          closeLabel={t('close')}
          className={styles.drawer}
          bodyClassName={styles.drawerBody}
        >
          {preview}
        </ResponsiveDialog>
      ) : null}

      {dialog === 'assign' && selected ? (
        <AssignDialog
          workspaceId={workspaceId}
          template={selected}
          scale={scale}
          t={t}
          onClose={() => setDialog(null)}
        />
      ) : null}

      <ResponsiveDialog
        open={dialog === 'rename'}
        onOpenChange={(next) => !next && !busy && setDialog(null)}
        title={t('renameTitle')}
        closeLabel={t('close')}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim())
              void write(name.trim(), true, operation.current, 'renamed');
          }}
        >
          <label>
            <span>{t('name')}</span>
            <input
              value={name}
              required
              maxLength={200}
              dir="auto"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {nameTaken ? (
            <p className={styles.warning}>{t('nameTaken')}</p>
          ) : null}
          {notice ? (
            <p className={styles.warning} role="alert">
              {t(notice)}
            </p>
          ) : null}
          <button
            type="submit"
            className={styles.confirm}
            disabled={busy || !name.trim()}
          >
            {busy ? t('saving') : t('save')}
          </button>
        </form>
      </ResponsiveDialog>

      <ResponsiveDialog
        open={dialog === 'delete'}
        onOpenChange={(next) => !next && !busy && setDialog(null)}
        title={t('removeTitle', { name: selected?.title ?? '' })}
        description={t('removeBody')}
        closeLabel={t('close')}
      >
        <div className={styles.form}>
          {notice ? (
            <p className={styles.warning} role="alert">
              {t(notice)}
            </p>
          ) : null}
          <button
            type="button"
            className={styles.confirmDestructive}
            disabled={busy}
            onClick={() => void remove()}
          >
            {t('removeConfirm')}
          </button>
          <button
            type="button"
            className={styles.plain}
            disabled={busy}
            onClick={() => setDialog(null)}
          >
            {t('cancel')}
          </button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
