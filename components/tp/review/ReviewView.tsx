'use client';

/*
 * Trainer Portal check-in review â€” rebuilt on the approved WO CheckinsBoard architecture.
 * Reuses PageHeader, board.module.css, StatusCard, DeadlineCells, AnimatedNavTabs, LoadingButton,
 * AlertDialog, ResponsiveDialog, MorphingPageDots, Select and the WO formatting/model helpers.
 * Strictly preserves Trainer assignment scope: no TrainerCard, no trainer filter, no other
 * trainers' identities or reviewer names. Keeps previous-submission comparison with numeric deltas,
 * Telegram outreach, read-only disputed state, preview mode, and explicit review confirmation.
 */
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarCheck,
  ChevronRight,
  MessageCircle,
  RotateCw,
  Scale,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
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
import {
  readCheckinSnapshotsAction,
  readPreviousCheckinAction,
} from '../../../app/(app)/trainer-actions';
import { confirmTrainerFollowupAction } from '../../../app/(app)/workforce/check-ins/actions';
import {
  labelAnswers,
  type AnswerLine,
} from '../../../lib/trainer-portal/checkin-answers';
import { useClock } from '../../../lib/trainer-portal/hooks';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import type { ReviewRow } from '../../../lib/trainer-portal/review-load';
import {
  bucketOf,
  matchesSearch,
  slotOf,
  sortRows,
  type BoardRow,
  type Bucket,
  type Slot,
  type Sort,
  type Tab as WoTab,
} from '../../../lib/workforce/checkin-board-model';
import { getMessages } from '../../../lib/i18n';
import { cn } from '../../../lib/utils';
import { PageHeader } from '../../ds/PageHeader';
import { useShellCopy } from '../../shell/wo/hooks';
import { initials, num, useTip } from '../../team/bits';
import teamStyles from '../../team/team.module.css';
import { AlertDialog } from '../../ui/AlertDialog';
import { AnimatedNavTabs } from '../../ui/AnimatedNavTabs';
import { LoadingButton, type AsyncActionStatus } from '../../ui/LoadingButton';
import MorphingPageDots from '../../ui/MorphingPageDots';
import { ResponsiveDialog } from '../../ui/ResponsiveDialog';
import { Select } from '../../ui/Select';
import { DeadlineCells } from '../../workforce/checkins-board/DeadlineCells';
import { StatusCard } from '../../workforce/checkins-board/Overview';
import {
  day,
  dayTime,
  deadlineState,
  duration,
  translator,
  type T,
} from '../../workforce/checkins-board/format';
import s from '../../workforce/checkins-board/board.module.css';
import { useTpPreview } from '../shell/preview';
import './review.css';

type Tab = 'review' | 'waiting' | 'done' | 'disputed' | 'all';

const PAGE = 8;
/** Container width from which the inspector sits beside the table (matches WO CheckinsBoard). */
const SPLIT = 1100;

const COPY = {
  en: {
    title: 'Check-ins',
    subtitle:
      'Weekly check-ins from your clients. Reply within 24 hours of each one.',
    tabs: {
      review: 'To review',
      waiting: 'Waiting on client',
      done: 'Reviewed',
      disputed: 'Disputed',
      all: 'All',
    },
    empty: {
      review: 'Nothing to review. Youâ€™re all caught up.',
      waiting: 'No check-ins are waiting on clients.',
      done: 'No reviewed check-ins in the last 90 days.',
      disputed: 'No disputed follow-ups.',
      all: 'No check-ins in this period.',
    },
    sent: 'Sent',
    expected: 'Expected',
    previous: 'Previous',
    noPrevious: 'First check-in we have for this client.',
    answersError: 'Answers didnâ€™t load.',
    noAnswers: 'No answers recorded.',
    retry: 'Retry',
    telegram: 'Message on Telegram',
    noTelegram: 'No Telegram username on file.',
    contactNote:
      'Opening the check-in or Telegram doesnâ€™t mark it as reviewed.',
    waitingNote:
      'The client hasnâ€™t sent this yet. Nothing is late on your side.',
    disputedNote: 'This follow-up is disputed. The Platform Owner reviews it.',
    previewDone: 'Preview â€” nothing was saved.',
    error: 'Check-ins didnâ€™t load.',
  },
  ar: {
    title: 'Ø§Ù„Ù…ØªØ§Ø¨Ø¹Ø§Øª',
    subtitle:
      'Ø§Ù„Ù…ØªØ§Ø¨Ø¹Ø§Øª Ø§Ù„Ø£Ø³Ø¨ÙˆØ¹ÙŠØ© Ù…Ù† Ø¹Ù…Ù„Ø§Ø¡Ùƒ. Ø±Ø¯Ù‘ Ø®Ù„Ø§Ù„ 24 Ø³Ø§Ø¹Ø© Ù…Ù† ÙƒÙ„ ÙˆØ§Ø­Ø¯Ø©.',
    tabs: {
      review: 'Ù„Ù„Ù…Ø±Ø§Ø¬Ø¹Ø©',
      waiting: 'Ù…Ø³ØªÙ†ÙŠÙŠÙ† Ø§Ù„Ø¹Ù…ÙŠÙ„',
      done: 'Ø§ØªØ±Ø§Ø¬Ø¹Øª',
      disputed: 'Ø§Ø¹ØªØ±Ø§Ø¶',
      all: 'Ø§Ù„ÙƒÙ„',
    },
    empty: {
      review: 'Ù…ÙÙŠØ´ Ø­Ø§Ø¬Ø© ØªØªØ±Ø§Ø¬Ø¹. Ø¥Ù†Øª Ù…Ø§Ø´ÙŠ ØªÙ…Ø§Ù….',
      waiting: 'Ù…ÙÙŠØ´ Ù…ØªØ§Ø¨Ø¹Ø§Øª Ù…Ø³ØªÙ†ÙŠØ© Ø§Ù„Ø¹Ù…Ù„Ø§Ø¡.',
      done: 'Ù…ÙÙŠØ´ Ù…ØªØ§Ø¨Ø¹Ø§Øª Ø§ØªØ±Ø§Ø¬Ø¹Øª ÙÙŠ Ø¢Ø®Ø± 90 ÙŠÙˆÙ….',
      disputed: 'Ù…ÙÙŠØ´ Ù…ØªØ§Ø¨Ø¹Ø§Øª Ø¹Ù„ÙŠÙ‡Ø§ Ø§Ø¹ØªØ±Ø§Ø¶.',
      all: 'Ù…ÙÙŠØ´ Ù…ØªØ§Ø¨Ø¹Ø§Øª ÙÙŠ Ø§Ù„ÙØªØ±Ø© Ø¯ÙŠ.',
    },
    sent: 'Ø§ØªØ¨Ø¹ØªØª',
    expected: 'ÙƒØ§Ù† Ø§Ù„Ù…ÙØ±ÙˆØ¶',
    previous: 'Ø§Ù„Ù„ÙŠ Ù‚Ø¨Ù„Ù‡Ø§',
    noPrevious: 'Ø¯ÙŠ Ø£ÙˆÙ„ Ù…ØªØ§Ø¨Ø¹Ø© Ø¹Ù†Ø¯Ù†Ø§ Ù„Ù„Ø¹Ù…ÙŠÙ„ Ø¯Ù‡.',
    answersError: 'Ø§Ù„Ø¥Ø¬Ø§Ø¨Ø§Øª Ù…Ø§ØªØ­Ù…Ù‘Ù„ØªØ´.',
    noAnswers: 'Ù…ÙÙŠØ´ Ø¥Ø¬Ø§Ø¨Ø§Øª Ù…ØªØ³Ø¬Ù„Ø©.',
    retry: 'Ø¬Ø±Ù‘Ø¨ ØªØ§Ù†ÙŠ',
    telegram: 'Ø§Ø¨Ø¹Øª Ø¹Ù„Ù‰ ØªÙŠÙ„ÙŠØ¬Ø±Ø§Ù…',
    noTelegram: 'Ù…ÙÙŠØ´ ÙŠÙˆØ²Ø± ØªÙŠÙ„ÙŠØ¬Ø±Ø§Ù… Ù…ØªØ³Ø¬Ù„.',
    contactNote:
      'ÙØªØ­ Ø§Ù„Ù…ØªØ§Ø¨Ø¹Ø© Ø£Ùˆ ØªÙŠÙ„ÙŠØ¬Ø±Ø§Ù… Ù…Ø´ Ø¨ÙŠØ³Ø¬Ù‘Ù„Ù‡Ø§ Ø¥Ù†Ù‡Ø§ Ø§ØªØ±Ø§Ø¬Ø¹Øª.',
    waitingNote:
      'Ø§Ù„Ø¹Ù…ÙŠÙ„ Ù„Ø³Ù‡ Ù…Ø§Ø¨Ø¹ØªÙ‡Ø§Ø´. Ù…ÙÙŠØ´ ØªØ£Ø®ÙŠØ± Ø¹Ù„ÙŠÙƒ.',
    disputedNote:
      'Ø§Ù„Ù…ØªØ§Ø¨Ø¹Ø© Ø¯ÙŠ Ø¹Ù„ÙŠÙ‡Ø§ Ø§Ø¹ØªØ±Ø§Ø¶. ØµØ§Ø­Ø¨ Ø§Ù„Ù…Ù†ØµØ© Ù‡Ùˆ Ø§Ù„Ù„ÙŠ Ø¨ÙŠØ±Ø§Ø¬Ø¹Ù‡.',
    previewDone: 'Ù…Ø¹Ø§ÙŠÙ†Ø© â€” Ù…ÙÙŠØ´ Ø­Ø§Ø¬Ø© Ø§ØªØ­ÙØ¸Øª.',
    error: 'Ø§Ù„Ù…ØªØ§Ø¨Ø¹Ø§Øª Ù…Ø§ØªØ­Ù…Ù‘Ù„ØªØ´.',
  },
} as const;
type C = (typeof COPY)['en'] | (typeof COPY)['ar'];

const tabOf = (r: ReviewRow): Exclude<Tab, 'all'> =>
  r.followupStatus === 'Disputed'
    ? 'disputed'
    : r.followupStatus === 'Followed Up'
      ? 'done'
      : r.formStatus === 'Submitted'
        ? 'review'
        : 'waiting';

const toBoardRow = (r: ReviewRow): BoardRow => ({
  assignmentId: r.assignmentId,
  clientId: r.clientId,
  name: r.clientName,
  username: null,
  telegram: r.telegram,
  phone: null,
  trainerId: null,
  trainerName: null,
  scheduledAt: r.scheduledAt,
  submittedAt: r.submittedAt,
  dueAt: r.followupDueAt,
  reviewedAt: r.followupAt,
  reviewerName: null,
  formStatus: r.formStatus,
});

const toWoTab = (tab: Tab): WoTab =>
  tab === 'done' ? 'reviewed' : tab === 'review' ? 'review' : 'all';

export function ReviewView({
  workspaceId,
  rows,
  serverNow,
  failed = false,
  previewSnapshots,
}: {
  workspaceId: string;
  rows: ReviewRow[];
  serverNow: number;
  failed?: boolean;
  previewSnapshots?: Record<string, unknown>;
}) {
  const { locale, dir, m } = useShellCopy();
  const msg = m as Record<string, string>;
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const t = useMemo(() => translator(getMessages(locale)), [locale]);
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/trainer-check-ins';
  const params = useSearchParams();
  const reduce = useReducedMotion();
  const tip = useTip();
  const [refreshing, startRefresh] = useTransition();
  const now = useClock(serverNow);

  const root = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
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

  // "/" jumps to search from anywhere on the page (matches WO CheckinsBoard).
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

  const [local, setLocal] = useState<Record<string, string>>({});
  const all = useMemo(
    () =>
      rows.map((r) =>
        local[r.assignmentId]
          ? {
              ...r,
              followupStatus: 'Followed Up' as const,
              followupAt: local[r.assignmentId]!,
            }
          : r,
      ),
    [rows, local],
  );
  const reviewById = useMemo(
    () => new Map(all.map((r) => [r.assignmentId, r])),
    [all],
  );
  const boardRows = useMemo(() => all.map(toBoardRow), [all]);

  const initialSelected = params.get('assignment');
  const initialRow = initialSelected ? reviewById.get(initialSelected) : null;
  const [tab, setTab] = useState<Tab>(
    initialRow ? tabOf(initialRow) : 'review',
  );
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('urgent');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string | null>(initialSelected);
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

  const syncUrl = (id: string | null) => {
    if (typeof window === 'undefined') return;
    const next = new URLSearchParams(params.toString());
    if (id) next.set('assignment', id);
    else next.delete('assignment');
    const qs = next.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  };

  const matching = useMemo(
    () => boardRows.filter((row) => matchesSearch(row, query)),
    [boardRows, query],
  );

  const counts = useMemo(() => {
    const out: Record<Tab, number> = {
      review: 0,
      waiting: 0,
      done: 0,
      disputed: 0,
      all: matching.length,
    };
    for (const row of matching) {
      const r = reviewById.get(row.assignmentId);
      if (r) out[tabOf(r)] += 1;
    }
    return out;
  }, [matching, reviewById]);

  const inTab = useCallback(
    (row: BoardRow, key: Tab) => {
      if (key === 'all') return true;
      const r = reviewById.get(row.assignmentId);
      return r ? tabOf(r) === key : false;
    },
    [reviewById],
  );

  const filtered = useMemo(
    () =>
      sortRows(
        matching.filter((row) =>
          slot
            ? slotOf(row, now) === slot
            : bucket
              ? bucketOf(row, now) === bucket
              : inTab(row, tab),
        ),
        sort,
        now,
      ),
    [matching, slot, bucket, tab, sort, now, inTab],
  );

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE, current * PAGE);

  const queue = useMemo(
    () =>
      sortRows(
        matching.filter((row) => inTab(row, 'review')),
        'urgent',
        now,
      ),
    [matching, now, inTab],
  );

  const selected =
    boardRows.find((row) => row.assignmentId === picked) ??
    (wide ? filtered[0] : undefined);
  const selectedReview = selected
    ? reviewById.get(selected.assignmentId)
    : undefined;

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
  const chooseWoTab = (value: WoTab) => {
    if (value === 'reviewed') chooseTab('done');
    else if (value === 'review') chooseTab('review');
    else if (value === 'overdue') {
      setTab('all');
      setSlot(null);
      setBucket('overdue');
      reset();
    } else chooseTab('all');
  };
  const select = (id: string) => {
    setPicked(id);
    syncUrl(id);
    if (!wide) setSheet(true);
    const index = filtered.findIndex((row) => row.assignmentId === id);
    if (index >= 0) setPage(Math.floor(index / PAGE) + 1);
  };
  const clear = () => {
    setBucket(null);
    setSlot(null);
    setQuery('');
    reset();
  };

  const review = async (row: BoardRow) => {
    if (saving?.status === 'pending') return;
    const raw = reviewById.get(row.assignmentId);
    if (!raw) return;
    const after = next?.assignmentId;
    setSaving({ id: row.assignmentId, status: 'pending' });
    setMessage(null);
    if (preview) {
      setLocal((prev) => ({
        ...prev,
        [row.assignmentId]: new Date(now).toISOString(),
      }));
      setSaving({ id: row.assignmentId, status: 'success' });
      setMessage({ text: c.previewDone, error: false });
      setPicked(after ?? row.assignmentId);
      return;
    }
    const result = await confirmTrainerFollowupAction({
      workspaceId,
      assignmentId: row.assignmentId,
      currentFollowupStatus: raw.followupStatus,
    }).catch(() => ({ status: 'error' as const }));
    if (result.status === 'ok' || result.status === 'already_recorded') {
      setLocal((prev) => ({
        ...prev,
        [row.assignmentId]: new Date(now).toISOString(),
      }));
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
      text: msg['workforce.checkin.followUp.error'] ?? t('s95.ci.failed'),
      error: true,
    });
  };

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
    query && { key: 'query', label: query, off: () => setQuery('') },
  ].filter(Boolean) as { key: string; label: string; off: () => void }[];

  const tabItems: Tab[] = [
    'review',
    'waiting',
    'done',
    ...(counts.disputed ? (['disputed'] as const) : []),
    'all',
  ];

  const panel = (row: BoardRow, raw: ReviewRow, onClose?: () => void) => (
    <TrainerCheckinPanel
      key={row.assignmentId}
      row={row}
      raw={raw}
      all={all}
      workspaceId={workspaceId}
      now={now}
      locale={locale === 'ar' ? 'ar' : 'en'}
      c={c}
      t={t}
      msg={msg}
      preview={preview}
      previewSnapshots={previewSnapshots}
      status={saving?.id === row.assignmentId ? saving.status : undefined}
      canReview={!refreshing}
      next={next}
      onReview={() => setConfirming(row)}
      onNext={() => next && select(next.assignmentId)}
      onClose={onClose}
    />
  );

  if (failed) {
    return (
      <main className={cn(s.page, teamStyles.colors)} dir={dir}>
        <PageHeader
          icon={<CalendarCheck />}
          title={c.title}
          subtitle={c.subtitle}
        />
        <section className={cn(s.card, 'tp-rev-empty-page')} role="alert">
          <AlertTriangle size={24} aria-hidden="true" />
          <p>{c.error}</p>
          <button
            type="button"
            className="tp-rev-retry"
            onClick={() => router.refresh()}
          >
            <RotateCw size={14} aria-hidden="true" />
            {c.retry}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main
      ref={root}
      dir={dir}
      data-tour="tp-checkins-list"
      className={cn(s.page, teamStyles.colors)}
      onKeyDown={onKey}
    >
      <PageHeader
        icon={<CalendarCheck />}
        title={c.title}
        titleTestId="tp-checkins-title"
        subtitle={c.subtitle}
      />

      <div className={cn(s.overview, 'tp-rev-overview')}>
        <StatusCard
          rows={boardRows}
          now={now}
          locale={locale}
          t={t}
          tip={tip}
          tab={toWoTab(tab)}
          bucket={bucket}
          onTab={chooseWoTab}
          onBucket={(key) => {
            setSlot(null);
            setBucket(bucket === key ? null : key);
            reset();
          }}
        />
        <DeadlineCells
          rows={boardRows}
          now={now}
          locale={locale}
          t={t}
          tip={tip}
          selectedId={selected?.assignmentId ?? null}
          activeSlot={slot}
          onSelect={select}
          onSlot={(key) => {
            setBucket(null);
            setSlot(slot === key ? null : key);
            reset();
          }}
        />
      </div>

      <div
        className={cn(s.work, wide && selected && selectedReview && s.split)}
      >
        <section className={cn(s.card, s.tableCard)} aria-label={c.title}>
          <div className={s.toolbar} data-tour="tp-checkins-filter">
            <AnimatedNavTabs
              mode="radiogroup"
              dir={dir}
              label={c.title}
              value={tab}
              onValueChange={(value) => chooseTab(value as Tab)}
              items={tabItems.map((key) => ({
                id: key,
                label: `${c.tabs[key]} ${num(counts[key], locale)}`,
              }))}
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
              <p>{chips.length ? t('s95.ci.noMatch') : c.empty[tab]}</p>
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
                    const raw = reviewById.get(row.assignmentId);
                    const state = deadlineState(row, now, t, locale);
                    const disputed = raw?.followupStatus === 'Disputed';
                    const reviewable =
                      Boolean(row.submittedAt) && !row.reviewedAt && !disputed;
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
                          duration: 0.2,
                          ease: [0.32, 0.72, 0, 1],
                        }}
                        onClick={() => select(row.assignmentId)}
                      >
                        <td>
                          <button
                            type="button"
                            data-open
                            className={s.client}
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
                              {row.telegram ? (
                                <small dir="ltr">
                                  @{row.telegram.replace(/^@/, '')}
                                </small>
                              ) : null}
                            </span>
                          </button>
                        </td>
                        <td className={s.colSubmitted}>
                          {row.submittedAt
                            ? dayTime(row.submittedAt, locale)
                            : 'â€”'}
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
                          {disputed ? (
                            <span className="tp-rev-disputed">
                              {c.tabs.disputed}
                            </span>
                          ) : (
                            <span className={s.pill} data-b={state.bucket}>
                              {t(`s95.ci.st.${state.bucket}`)}
                            </span>
                          )}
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

        {wide && selected && selectedReview ? (
          <aside className={cn(s.card, s.panel)}>
            {panel(selected, selectedReview)}
          </aside>
        ) : null}
      </div>

      {!wide ? (
        <ResponsiveDialog
          open={sheet && Boolean(selected && selectedReview)}
          onOpenChange={setSheet}
          title={t('s95.ci.panel')}
          closeLabel={t('s95.ci.close')}
          mobileBottom
          bodyClassName={s.sheetBody}
        >
          {selected && selectedReview ? (
            <div className={cn(s.sheet, teamStyles.colors)}>
              {panel(selected, selectedReview, () => setSheet(false))}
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

function TrainerCheckinPanel({
  row,
  raw,
  all,
  workspaceId,
  now,
  locale,
  c,
  t,
  msg,
  preview,
  previewSnapshots,
  status,
  canReview,
  next,
  onReview,
  onNext,
  onClose,
}: {
  row: BoardRow;
  raw: ReviewRow;
  all: ReviewRow[];
  workspaceId: string;
  now: number;
  locale: 'en' | 'ar';
  c: C;
  t: T;
  msg: Record<string, string>;
  preview: boolean;
  previewSnapshots?: Record<string, unknown>;
  status: AsyncActionStatus | undefined;
  canReview: boolean;
  next: BoardRow | undefined;
  onReview: () => void;
  onNext: () => void;
  onClose?: () => void;
}) {
  const [snapAttempt, setSnapAttempt] = useState(0);
  const ownPrev = useMemo(
    () =>
      all
        .filter(
          (item) =>
            item.clientId === raw.clientId &&
            item.submittedAt &&
            item.assignmentId !== raw.assignmentId &&
            Date.parse(item.scheduledAt) < Date.parse(raw.scheduledAt),
        )
        .sort(
          (a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt),
        )[0] ?? null,
    [all, raw],
  );
  const [historyPrev, setHistoryPrev] = useState<{
    key: string;
    prev: { assignmentId: string; answers: Record<string, unknown> } | null;
  } | null>(null);
  useEffect(() => {
    if (preview || ownPrev || !raw.answers) return;
    let live = true;
    const beforeDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(Date.parse(raw.scheduledAt));
    readPreviousCheckinAction({
      workspaceId,
      clientId: raw.clientId,
      excludeAssignmentId: raw.assignmentId,
      beforeDate,
    })
      .then((res) => {
        if (live && res.status === 'ok')
          setHistoryPrev({ key: raw.assignmentId, prev: res.previous });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [preview, ownPrev, raw, workspaceId]);

  const prev =
    ownPrev ??
    (historyPrev && historyPrev.key === raw.assignmentId
      ? historyPrev.prev
      : null);

  const [snaps, setSnaps] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ok'; snapshots: Record<string, unknown> }
  >(() =>
    preview || !raw.answers
      ? { status: 'ok', snapshots: previewSnapshots ?? {} }
      : { status: 'loading' },
  );
  useEffect(() => {
    if (preview || !raw.answers) return;
    let live = true;
    readCheckinSnapshotsAction({
      workspaceId,
      clientId: raw.clientId,
      assignmentIds: [raw.assignmentId, ...(prev ? [prev.assignmentId] : [])],
    })
      .then((res) => {
        if (!live) return;
        setSnaps(
          res.status === 'ok'
            ? { status: 'ok', snapshots: res.snapshots }
            : { status: 'error' },
        );
      })
      .catch(() => live && setSnaps({ status: 'error' }));
    return () => {
      live = false;
    };
  }, [preview, raw, prev, workspaceId, snapAttempt]);

  const lines: AnswerLine[] =
    snaps.status === 'ok' && raw.answers
      ? labelAnswers(
          raw.answers,
          snaps.snapshots[raw.assignmentId] ??
            (preview ? snaps.snapshots['*'] : undefined),
          prev?.answers ?? null,
          locale,
        )
      : [];

  const clientHistory = useMemo(
    () =>
      all
        .filter(
          (item) =>
            item.clientId === raw.clientId &&
            item.assignmentId !== raw.assignmentId,
        )
        .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt))
        .slice(0, 6)
        .map(toBoardRow),
    [all, raw.clientId, raw.assignmentId],
  );

  const state = deadlineState(row, now, t, locale);
  const disputed = raw.followupStatus === 'Disputed';
  const reviewable =
    raw.formStatus === 'Submitted' &&
    (raw.followupStatus === 'Pending' || raw.followupStatus === 'Late');
  const end = row.reviewedAt ? Date.parse(row.reviewedAt) : now;
  const gap = row.dueAt ? Date.parse(row.dueAt) - end : 0;
  const tg = raw.telegram?.replace(/^@/, '') ?? null;

  const times = [
    [
      row.submittedAt ? c.sent : c.expected,
      dayTime(row.submittedAt ?? row.scheduledAt, locale),
    ],
    [t('s95.ci.deadlineAt'), row.dueAt ? dayTime(row.dueAt, locale) : 'â€”'],
    row.reviewedAt
      ? [t('s95.ci.reviewedAt'), dayTime(row.reviewedAt, locale)]
      : [
          t(gap < 0 ? 's95.ci.overdueBy' : 's95.ci.remaining'),
          row.dueAt ? duration(gap, t, locale) : 'â€”',
        ],
  ];

  return (
    <div className={s.panelFrame} data-testid="checkin-panel">
      <div
        className={s.panelBody}
        tabIndex={0}
        role="region"
        aria-label={t('s95.ci.panel')}
      >
        <header className={s.who}>
          <i className={s.avatarLg} aria-hidden="true">
            {initials(row.name)}
          </i>
          <div>
            <h2>
              <Link
                href={tpClientHref(
                  row.clientId,
                  workspaceId,
                  preview,
                  'checkins',
                )}
                className="tp-rev-link"
              >
                <bdi>{row.name}</bdi>
              </Link>
            </h2>
            <p>
              {disputed ? (
                <span className="tp-rev-disputed">{c.tabs.disputed}</span>
              ) : (
                <span className={s.pill} data-b={state.bucket}>
                  {t(`s95.ci.st.${state.bucket}`)}
                </span>
              )}
              {t('s95.ci.week', { date: day(row.scheduledAt, locale) })}
            </p>
          </div>
          {onClose ? (
            <button
              type="button"
              className={s.iconBtn}
              aria-label={t('s95.ci.close')}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </header>

        <div className="tp-rev-actions-grid">
          {reviewable && canReview ? (
            <LoadingButton
              variant="filled"
              className={
                status === 'success' ? 'min-h-10' : 'min-h-10 text-on-tint!'
              }
              externalStatus={status ?? 'idle'}
              announce={false}
              pendingLabel={t('s95.ci.saving')}
              successLabel={t('s95.ci.done')}
              errorLabel={t('s95.ci.markFull')}
              onAction={onReview}
            >
              {t('s95.ci.markFull')}
            </LoadingButton>
          ) : null}
          {tg ? (
            <a
              className={s.secondary}
              href={`https://t.me/${encodeURIComponent(tg)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={15} aria-hidden="true" />
              {c.telegram}
            </a>
          ) : null}
          <Link
            className={s.secondary}
            href={tpClientHref(row.clientId, workspaceId, preview, 'checkins')}
          >
            {t('s95.ci.openRecord')}
            <ArrowUpRight
              size={14}
              aria-hidden="true"
              className="rtl:-scale-x-100"
            />
          </Link>
        </div>

        <section aria-label={t('s95.ci.timeline')}>
          <h3>
            {t('s95.ci.timeline')}
            <span data-b={state.bucket}>{state.text}</span>
          </h3>
          <div className={s.timeline} aria-hidden="true">
            <span
              style={{ flexGrow: state.used || 0.001 }}
              data-b={state.bucket === 'awaiting' ? 'awaiting' : 'onTime'}
            />
            {state.over ? (
              <span style={{ flexGrow: state.over }} data-b={state.bucket} />
            ) : (
              <span style={{ flexGrow: 1 - state.used }} data-b="rest" />
            )}
          </div>
          <dl className={s.times}>
            {times.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {raw.followupStatus === 'Late' ? (
            <p className="tp-rev-notice" data-tone="warn">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{msg['workforce.checkin.lateWarning']}</span>
            </p>
          ) : raw.formStatus !== 'Submitted' ? (
            <p className="tp-rev-notice" data-tone="info">
              <span>{c.waitingNote}</span>
            </p>
          ) : disputed ? (
            <p className="tp-rev-notice" data-tone="warn">
              <Scale size={15} aria-hidden="true" />
              <span>{c.disputedNote}</span>
            </p>
          ) : reviewable ? (
            <p className={s.hint}>{c.contactNote}</p>
          ) : null}
        </section>

        <section>
          <h3>{t('s95.ci.answers')}</h3>
          {!raw.submittedAt ? (
            <p className={s.hint}>{t('s95.ci.noAnswers')}</p>
          ) : !raw.answers ? (
            <p className={s.hint}>{c.noAnswers}</p>
          ) : snaps.status === 'loading' ? (
            <div className={s.skeleton} aria-busy="true">
              <span />
              <span />
              <span />
            </div>
          ) : snaps.status === 'error' ? (
            <div className="grid gap-2" role="alert">
              <p className="tp-rev-notice" data-tone="error">
                {c.answersError}
              </p>
              <button
                type="button"
                className="tp-rev-retry"
                onClick={() => {
                  setSnaps({ status: 'loading' });
                  setSnapAttempt((n) => n + 1);
                }}
              >
                <RotateCw size={14} aria-hidden="true" />
                {c.retry}
              </button>
            </div>
          ) : (
            <>
              <ul className="tp-rev-answers">
                {lines.map((line) => (
                  <li key={line.id} className="tp-rev-answer">
                    <span className="tp-rev-answer-q">
                      <bdi>{line.label}</bdi>
                    </span>
                    <div className="tp-rev-answer-vals">
                      <span className="tp-rev-answer-now">
                        <bdi>{line.value || t('s95.ci.noValue')}</bdi>
                        {line.delta ? (
                          <span
                            className="tp-rev-delta"
                            data-dir={line.delta > 0 ? 'up' : 'down'}
                          >
                            {line.delta > 0 ? '+' : 'âˆ’'}
                            {Math.abs(Math.round(line.delta * 100) / 100)}
                          </span>
                        ) : null}
                      </span>
                      {prev && line.previous !== null ? (
                        <span className="tp-rev-answer-prev">
                          {c.previous}:{' '}
                          <bdi>{line.previous || t('s95.ci.noValue')}</bdi>
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              {!prev ? <p className={s.hint}>{c.noPrevious}</p> : null}
            </>
          )}
        </section>

        <section>
          <h3>{t('s95.ci.contact')}</h3>
          <dl className={s.contact}>
            <div>
              <dt>{t('s95.ci.telegram')}</dt>
              <dd>
                <bdi dir="ltr">{tg ? `@${tg}` : c.noTelegram}</bdi>
              </dd>
            </div>
          </dl>
        </section>

        {clientHistory.length > 0 ? (
          <section>
            <h3>{t('s95.ci.history')}</h3>
            <ul className={s.history}>
              {clientHistory.map((item) => {
                const past = deadlineState(item, now, t, locale);
                return (
                  <li key={item.assignmentId}>
                    <span>
                      {t('s95.ci.week', {
                        date: day(item.scheduledAt, locale),
                      })}
                    </span>
                    <span className={s.pill} data-b={past.bucket}>
                      {t(`s95.ci.st.${past.bucket}`)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
      {next ? (
        <button type="button" className={s.next} onClick={onNext}>
          <span>{t('s95.ci.nextQueue')}</span>
          <bdi>{next.name}</bdi>
          <ChevronRight
            size={15}
            aria-hidden="true"
            className="rtl:-scale-x-100"
          />
        </button>
      ) : null}
    </div>
  );
}
