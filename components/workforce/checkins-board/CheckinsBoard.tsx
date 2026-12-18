'use client';

import { PageHeader } from '../../ds/PageHeader';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CalendarCheck, Search, X } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import {
  bucketOf,
  matchesSearch,
  slotOf,
  sortRows,
  TAB_BUCKETS,
  trainerLoads,
  type BoardRow,
  type Bucket,
  type Slot,
  type Sort,
  type Tab,
} from '../../../lib/workforce/checkin-board-model';
import type { ConfirmFollowupResult } from '../../../lib/workforce/checkins';
import type { CheckinDetail } from '../../../app/(app)/workforce/check-ins/detail-actions';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { AnimatedNavTabs } from '../../ui/AnimatedNavTabs';
import { AlertDialog } from '../../ui/AlertDialog';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import MorphingPageDots from '../../ui/MorphingPageDots';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import { Select } from '../../ui/Select';
import { initials, num, useTip } from '../../team/bits';
import teamStyles from '../../team/team.module.css';
import { cn } from '../../../lib/utils';
import { DeadlineCells } from './DeadlineCells';
import { StatusCard, TrainerCard } from './Overview';
import { Panel, type LoadDetail } from './Panel';
import { day, dayTime, deadlineState, translator } from './format';
import s from './board.module.css';

const PAGE = 8;
/** Container width from which the details panel sits beside the table. */
const SPLIT = 1100;
const ANY = 'any';
const NONE = 'none';

export function CheckinsBoard({
  workspaceId,
  locale,
  rows,
  nowIso,
  windowFrom,
  windowTo,
  windowDays,
  today,
  truncated = false,
  initialTrainerId = null,
  confirmFollowup,
  loadDetail,
}: {
  workspaceId: string;
  locale: Locale;
  rows: BoardRow[];
  nowIso: string;
  windowFrom: string;
  windowTo: string;
  windowDays: number;
  today: string;
  truncated?: boolean;
  initialTrainerId?: string | null;
  confirmFollowup: (input: {
    workspaceId: string;
    assignmentId: string;
    currentFollowupStatus: string;
  }) => Promise<ConfirmFollowupResult>;
  loadDetail: (input: {
    workspaceId: string;
    clientId: string;
    assignmentId: string;
    locale: 'en' | 'ar';
  }) => Promise<CheckinDetail>;
}) {
  const t = useMemo(() => translator(getMessages(locale)), [locale]);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();
  const reduce = useReducedMotion();
  const tip = useTip();
  const [refreshing, startRefresh] = useTransition();

  const [now, setNow] = useState(() => Date.parse(nowIso));
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // "/" jumps to search from anywhere on the page, not only from inside the board.
  useEffect(() => {
    const onSlash = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        target.closest?.(
          'input, textarea, select, [contenteditable="true"], [role="listbox"], [role="dialog"]',
        )
      )
        return;
      event.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, []);

  const root = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const element = root.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) =>
      setWide(entry!.contentRect.width >= SPLIT),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [tab, setTab] = useState<Tab>(initialTrainerId ? 'all' : 'review');
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [trainer, setTrainer] = useState<string | null>(initialTrainerId);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('urgent');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [confirming, setConfirming] = useState<BoardRow | null>(null);
  const [saving, setSaving] = useState<{
    id: string;
    status: AsyncActionStatus;
  } | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const search = useRef<HTMLInputElement>(null);

  const byTrainer = (row: BoardRow) =>
    trainer === null || (row.trainerId ?? '') === trainer;
  const matching = rows.filter(
    (row) => byTrainer(row) && matchesSearch(row, query),
  );
  const inTab = (row: BoardRow, key: Tab) =>
    TAB_BUCKETS[key].includes(bucketOf(row, now));
  const filtered = sortRows(
    matching.filter((row) =>
      slot
        ? slotOf(row, now) === slot
        : bucket
          ? bucketOf(row, now) === bucket
          : inTab(row, tab),
    ),
    sort,
    now,
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE, current * PAGE);
  const queue = sortRows(
    matching.filter((row) => inTab(row, 'review')),
    'urgent',
    now,
  );

  const selected =
    rows.find((row) => row.assignmentId === picked) ??
    (wide ? filtered[0] : undefined);
  const queueIndex = queue.findIndex(
    (row) => row.assignmentId === selected?.assignmentId,
  );
  const nextInQueue =
    queueIndex >= 0 ? queue[(queueIndex + 1) % queue.length] : queue[0];
  const next =
    nextInQueue?.assignmentId === selected?.assignmentId
      ? undefined
      : nextInQueue;

  const reset = () => {
    setPage(1);
    setPicked(null);
  };
  const chooseTab = (value: Tab) => {
    setTab(value);
    setBucket(null);
    setSlot(null);
    reset();
  };
  const select = (id: string) => {
    setPicked(id);
    if (!wide) setSheet(true);
    const index = filtered.findIndex((row) => row.assignmentId === id);
    if (index >= 0) setPage(Math.floor(index / PAGE) + 1);
  };
  const clear = () => {
    setBucket(null);
    setSlot(null);
    setTrainer(null);
    setQuery('');
    reset();
  };

  const review = async (row: BoardRow) => {
    if (saving?.status === 'pending') return;
    const after = next?.assignmentId;
    setSaving({ id: row.assignmentId, status: 'pending' });
    setMessage(null);
    const result = await confirmFollowup({
      workspaceId,
      assignmentId: row.assignmentId,
      currentFollowupStatus: 'Pending',
    }).catch((): ConfirmFollowupResult => ({ status: 'error', message: '' }));
    if (result.status === 'ok' || result.status === 'already_recorded') {
      setSaving({ id: row.assignmentId, status: 'success' });
      setMessage({
        text:
          result.status === 'ok'
            ? t('s95.ci.saved', { client: row.name })
            : t('s95.ci.already'),
        error: false,
      });
      setPicked(after ?? row.assignmentId);
      startRefresh(() => router.refresh());
      return;
    }
    setSaving({ id: row.assignmentId, status: 'error' });
    setMessage({
      text: t(result.status === 'denied' ? 's95.ci.stale' : 's95.ci.failed'),
      error: true,
    });
  };

  const detailLoader = useCallback<LoadDetail>(
    (input) =>
      loadDetail({
        ...input,
        workspaceId,
        locale: locale === 'ar' ? 'ar' : 'en',
      }),
    [loadDetail, workspaceId, locale],
  );

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [role="listbox"], dialog'))
      return;
    const row = target.closest<HTMLElement>('[data-row]');
    if (!row || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const sibling = (
      event.key === 'ArrowDown'
        ? row.nextElementSibling
        : row.previousElementSibling
    ) as HTMLElement | null;
    const button = sibling?.querySelector<HTMLButtonElement>('[data-open]');
    if (!sibling || !button) return;
    button.focus();
    if (wide) setPicked(sibling.dataset.row!);
  };

  const loads = trainerLoads(rows, now);
  const trainerName = (id: string) =>
    id
      ? (loads.find((l) => l.id === id)?.name ?? t('s95.ci.trainer'))
      : t('s95.ci.unassigned');
  const chips = [
    slot && {
      key: 'slot',
      label: t(`s95.ci.s.${slot}`),
      off: () => setSlot(null),
    },
    bucket && {
      key: 'bucket',
      label: t(`s95.ci.b.${bucket}`),
      off: () => setBucket(null),
    },
    trainer !== null && {
      key: 'trainer',
      label: trainerName(trainer),
      off: () => setTrainer(null),
    },
    query && { key: 'query', label: query, off: () => setQuery('') },
  ].filter(Boolean) as { key: string; label: string; off: () => void }[];

  const panel = (row: BoardRow, onClose?: () => void) => (
    <Panel
      row={row}
      workspaceId={workspaceId}
      now={now}
      locale={locale}
      t={t}
      status={saving?.id === row.assignmentId ? saving.status : undefined}
      canReview={!refreshing}
      next={next}
      loadDetail={detailLoader}
      onReview={() => setConfirming(row)}
      onNext={() => next && select(next.assignmentId)}
      onClose={onClose}
    />
  );

  const overview = { rows, now, locale, t, tip };

  return (
    <main
      ref={root}
      className={cn(s.page, teamStyles.colors)}
      onKeyDown={onKey}
    >
      <PageHeader
        icon={<CalendarCheck />}
        title={t('workforce.checkin.title' as never)}
        subtitle={t('s95.ci.sub')}
        actions={
          <div className={s.period}>
            <p>
              <bdi>
                {t('s95.ci.range', {
                  from: day(`${windowFrom}T12:00:00Z`, locale),
                  to: day(`${windowTo}T12:00:00Z`, locale),
                })}
              </bdi>{' '}
              · {t('s95.ci.cairo')}
            </p>
            <SegmentedControl
              aria-label={t('s95.ci.period')}
              size="sm"
              value={String(windowDays)}
              segments={[30, 60, 90].map((n) => ({
                value: String(n),
                label: t('s95.ci.days', { n: num(n, locale) }),
              }))}
              onValueChange={(value) => {
                const base = Date.parse(`${today}T00:00:00Z`);
                const iso = (offset: number) =>
                  new Date(base + offset * 86_400_000)
                    .toISOString()
                    .slice(0, 10);
                router.push(
                  `/workforce/check-ins?${new URLSearchParams({
                    workspace: workspaceId,
                    from: iso(-Number(value)),
                    to: iso(14),
                  })}`,
                );
              }}
            />
          </div>
        }
      />

      {truncated ? (
        <p className={s.warning} role="status">
          {t('s95.ci.truncated')}
        </p>
      ) : null}

      <div className={s.overview}>
        <StatusCard
          {...overview}
          tab={tab}
          bucket={bucket}
          onTab={chooseTab}
          onBucket={(key) => {
            setSlot(null);
            setBucket(bucket === key ? null : key);
            reset();
          }}
        />
        <DeadlineCells
          {...overview}
          selectedId={selected?.assignmentId ?? null}
          activeSlot={slot}
          onSelect={select}
          onSlot={(key) => {
            setBucket(null);
            setSlot(slot === key ? null : key);
            reset();
          }}
        />
        <TrainerCard
          {...overview}
          selected={trainer}
          onSelect={(id) => {
            setTrainer(trainer === id ? null : id);
            reset();
          }}
        />
      </div>

      <div className={cn(s.work, wide && selected && s.split)}>
        <section
          className={cn(s.card, s.tableCard)}
          aria-label={t('s95.ci.status')}
        >
          <div className={s.toolbar}>
            <AnimatedNavTabs
              mode="radiogroup"
              dir={dir}
              label={t('s95.ci.status')}
              value={tab}
              onValueChange={(value) => chooseTab(value as Tab)}
              items={(['review', 'reviewed', 'overdue', 'all'] as Tab[]).map(
                (key) => ({
                  id: key,
                  label: `${t(`s95.ci.t.${key}`)} ${num(matching.filter((row) => inTab(row, key)).length, locale)}`,
                }),
              )}
              className={s.tabs}
            />
            <label className={s.search}>
              <Search size={15} aria-hidden="true" />
              <input
                ref={search}
                type="search"
                value={query}
                placeholder={t('s95.ci.search')}
                aria-label={t('s95.ci.search')}
                aria-keyshortcuts="/"
                onChange={(event) => {
                  setQuery(event.target.value);
                  reset();
                }}
              />
            </label>
            <div className={s.pick}>
              <Select
                label={t('s95.ci.trainer')}
                closeLabel={t('s95.ci.close')}
                dir={dir}
                value={trainer === null ? ANY : trainer || NONE}
                onChange={(value) => {
                  setTrainer(
                    value === ANY ? null : value === NONE ? '' : value,
                  );
                  reset();
                }}
                data={[
                  { value: ANY, label: t('s95.ci.anyTrainer') },
                  ...loads.map((l) => ({
                    value: l.id ?? NONE,
                    label: l.name ?? t('s95.ci.unassigned'),
                  })),
                ]}
                triggerClassName="w-full"
              />
            </div>
            <div className={s.pick}>
              <Select
                label={t('s95.ci.sort')}
                closeLabel={t('s95.ci.close')}
                dir={dir}
                value={sort}
                onChange={(value) => {
                  setSort(value as Sort);
                  setPage(1);
                }}
                data={(['urgent', 'newest', 'oldest', 'name'] as Sort[]).map(
                  (key) => ({
                    value: key,
                    label: t(`s95.ci.sort.${key}`),
                  }),
                )}
                triggerClassName="w-full"
              />
            </div>
          </div>

          {chips.length ? (
            <div className={s.chips}>
              <AnimatePresence initial={false}>
                {chips.map((chip) => (
                  <motion.button
                    key={chip.key}
                    type="button"
                    className={s.chip}
                    aria-label={t('s95.ci.remove', { name: chip.label })}
                    initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => {
                      chip.off();
                      reset();
                    }}
                  >
                    <bdi>{chip.label}</bdi>
                    <X size={12} aria-hidden="true" />
                  </motion.button>
                ))}
              </AnimatePresence>
              <button type="button" className={s.link} onClick={clear}>
                {t('s95.ci.clear')}
              </button>
            </div>
          ) : null}

          <p
            className={cn(s.message, message?.error && s.messageError)}
            role={message?.error ? 'alert' : 'status'}
            data-testid="review-feedback"
          >
            {message?.text}
          </p>

          {filtered.length === 0 ? (
            <div className={s.empty}>
              <p>
                {rows.length === 0
                  ? t('s95.ci.empty')
                  : tab === 'review' && !chips.length
                    ? t('s95.ci.queueDone')
                    : t('s95.ci.noMatch')}
              </p>
              {chips.length ? (
                <button type="button" className={s.secondary} onClick={clear}>
                  {t('s95.ci.clear')}
                </button>
              ) : null}
            </div>
          ) : (
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">{t('s95.ci.c.client')}</th>
                  <th scope="col" className={s.colTrainer}>
                    {t('s95.ci.c.trainer')}
                  </th>
                  <th scope="col" className={s.colSubmitted}>
                    {t('s95.ci.c.submitted')}
                  </th>
                  <th scope="col">{t('s95.ci.c.deadline')}</th>
                  <th scope="col" className={s.colStatus}>
                    {t('s95.ci.c.status')}
                  </th>
                  <th scope="col" className={s.colAction}>
                    <span className="sr-only">{t('s95.ci.c.action')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false} mode="popLayout">
                  {visible.map((row) => {
                    const state = deadlineState(row, now, t, locale);
                    const reviewable =
                      Boolean(row.submittedAt) && !row.reviewedAt;
                    return (
                      <motion.tr
                        key={row.assignmentId}
                        data-row={row.assignmentId}
                        data-testid={`checkin-row-${row.assignmentId}`}
                        data-selected={
                          row.assignmentId === selected?.assignmentId ||
                          undefined
                        }
                        layout={reduce ? false : 'position'}
                        initial={false}
                        exit={
                          reduce
                            ? { opacity: 0 }
                            : { opacity: 0, x: dir === 'rtl' ? -24 : 24 }
                        }
                        transition={{
                          duration: 0.28,
                          ease: [0.32, 0.72, 0, 1],
                        }}
                        onClick={() => select(row.assignmentId)}
                      >
                        <td>
                          <button
                            type="button"
                            data-open
                            className={s.client}
                            aria-label={t('s95.ci.openFor', {
                              client: row.name,
                              username: row.username ?? '',
                            })}
                            aria-current={
                              row.assignmentId === selected?.assignmentId ||
                              undefined
                            }
                          >
                            <i className={s.avatar} aria-hidden="true">
                              {initials(row.name)}
                            </i>
                            <span>
                              <bdi>{row.name}</bdi>
                              <small dir="ltr">{row.username}</small>
                            </span>
                          </button>
                        </td>
                        <td className={s.colTrainer}>
                          <bdi className={cn(!row.trainerName && s.muted)}>
                            {row.trainerName ?? t('s95.ci.unassigned')}
                          </bdi>
                        </td>
                        <td className={s.colSubmitted}>
                          {row.submittedAt
                            ? dayTime(row.submittedAt, locale)
                            : '—'}
                        </td>
                        <td>
                          <div className={s.due}>
                            <span data-b={state.bucket}>{state.text}</span>
                            <small>
                              {row.dueAt ? dayTime(row.dueAt, locale) : ''}
                            </small>
                            <span className={s.meter} aria-hidden="true">
                              <span
                                style={{ flexGrow: state.used || 0.001 }}
                                data-b={
                                  state.bucket === 'awaiting'
                                    ? 'awaiting'
                                    : state.bucket === 'missing'
                                      ? 'rest'
                                      : 'onTime'
                                }
                              />
                              {state.over ? (
                                <span
                                  style={{ flexGrow: state.over }}
                                  data-b={state.bucket}
                                />
                              ) : (
                                <span
                                  style={{ flexGrow: 1 - state.used }}
                                  data-b="rest"
                                />
                              )}
                            </span>
                          </div>
                        </td>
                        <td className={s.colStatus}>
                          <span className={s.pill} data-b={state.bucket}>
                            {t(`s95.ci.st.${state.bucket}`)}
                          </span>
                        </td>
                        <td
                          className={s.colAction}
                          onClick={(event) => event.stopPropagation()}
                        >
                          {reviewable ? (
                            <span
                              data-testid={`followup-btn-${row.assignmentId}`}
                            >
                              <LoadingButton
                                variant="gray"
                                className={s.rowButton}
                                externalStatus={
                                  saving?.id === row.assignmentId
                                    ? saving.status
                                    : 'idle'
                                }
                                disabled={
                                  refreshing ||
                                  (saving?.status === 'pending' &&
                                    saving.id !== row.assignmentId)
                                }
                                announce={false}
                                pendingLabel={t('s95.ci.saving')}
                                successLabel={t('s95.ci.done')}
                                errorLabel={t('s95.ci.mark')}
                                onAction={() => setConfirming(row)}
                              >
                                {t('s95.ci.mark')}
                              </LoadingButton>
                            </span>
                          ) : null}
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          )}

          {filtered.length ? (
            <footer className={s.foot}>
              <span role="status">
                {t('s95.ci.showing', {
                  a: num((current - 1) * PAGE + 1, locale),
                  b: num(Math.min(current * PAGE, filtered.length), locale),
                  n: num(filtered.length, locale),
                })}
              </span>
              {pages > 1 ? (
                <MorphingPageDots
                  total={pages}
                  page={current}
                  dir={dir}
                  onPageChange={(value) => {
                    setPage(value);
                    setPicked(null);
                  }}
                  label={t('s95.ci.pages')}
                  previousLabel={t('s95.ci.prev')}
                  nextLabel={t('s95.ci.nextPage')}
                  pageLabel={(n, total) =>
                    t('s95.ci.page', {
                      n: num(n, locale),
                      total: num(total, locale),
                    })
                  }
                />
              ) : null}
            </footer>
          ) : null}
        </section>

        {wide && selected ? (
          <aside className={cn(s.card, s.panel)}>{panel(selected)}</aside>
        ) : null}
      </div>

      {!wide ? (
        <ResponsiveDialog
          open={sheet && Boolean(selected)}
          onOpenChange={setSheet}
          title={t('s95.ci.panel')}
          closeLabel={t('s95.ci.close')}
          mobileBottom
          bodyClassName={s.sheetBody}
        >
          {selected ? (
            <div className={cn(s.sheet, teamStyles.colors)}>
              {panel(selected)}
            </div>
          ) : null}
        </ResponsiveDialog>
      ) : null}

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={t('workforce.checkin.followUp.confirmTitle' as never)}
        description={t('s93.checkins.confirmFor' as never, {
          client: confirming?.name ?? '',
        })}
        confirmLabel={t('dialog.confirm' as never)}
        cancelLabel={t('dialog.cancel' as never)}
        destructive={false}
        onConfirm={() => {
          const row = confirming;
          setConfirming(null);
          if (row) void review(row);
        }}
      />
      {tip.node}
    </main>
  );
}
