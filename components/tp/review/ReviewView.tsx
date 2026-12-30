'use client';

/*
 * Trainer Portal check-in review — rebuilt on the approved WO CheckinsBoard architecture.
 * Reuses PageHeader, board.module.css, StatusCard, DeadlineCells, AnimatedNavTabs, LoadingButton,
 * AlertDialog, ResponsiveDialog, MorphingPageDots, Select and the WO formatting/model helpers.
 * The whole gym by default, own clients marked with a word, "Mine" on request (owner, decision 20). No other trainers'
 * identities or reviewer names. Totals, search, order and pages come from the database (useCheckins.ts), and the answers of
 * a check-in only when it is opened. Keeps previous-submission comparison with numeric deltas, Telegram outreach,
 * read-only disputed state, preview mode, and explicit review confirmation.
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
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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
import { readCheckinSnapshotsAction } from '../../../app/(app)/trainer-actions';
import { confirmTrainerFollowupAction } from '../../../app/(app)/workforce/check-ins/actions';
import {
  labelAnswers,
  type AnswerLine,
} from '../../../lib/trainer-portal/checkin-answers';
import { useClock } from '../../../lib/trainer-portal/hooks';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import {
  FIRST,
  followupOf,
  isSlot,
  isTab,
  PAGE,
  TABS,
  toBoardRow,
  type Board,
  type Line,
  type Opened,
  type Query,
  type Sample,
  type View,
  sampleBoard,
} from '../../../lib/trainer-portal/review-board';
import type {
  Bucket,
  Sort,
  Tab as WoTab,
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
import { useBoard, useOpened, type Look } from './useCheckins';
import './review.css';

type Tab = (typeof TABS)[number] | 'all';

/** Container width from which the inspector sits beside the table (matches WO CheckinsBoard). */
const SPLIT = 1100;

const COPY = {
  en: {
    title: 'Check-ins',
    subtitle: {
      gym: 'Every client’s weekly check-ins in this gym.',
      mine: 'Weekly check-ins from your clients. Reply within 24 hours of each one.',
    },
    waitingNow: {
      gym: '{n} to review in the whole gym',
      mine: '{n} from your clients',
    },
    whose: {
      gym: 'Whole gym · last 90 days',
      mine: 'Your clients · last 90 days',
    },
    open: { gym: '{n} open in the gym', mine: '{n} open from your clients' },
    scope: 'Whose check-ins',
    opening: 'Opening the check-in…',
    loading: 'Loading check-ins…',
    openError: 'This check-in didn’t open.',
    gone: 'This check-in isn’t here any more.',
    tabs: {
      review: 'To review',
      waiting: 'Waiting on client',
      done: 'Reviewed',
      disputed: 'Disputed',
      all: 'All',
    },
    empty: {
      gym: {
        review: 'Nothing waits for a review in this gym.',
        waiting: 'No check-ins are waiting on clients.',
        done: 'No reviewed check-ins in the last 90 days.',
        disputed: 'No disputed follow-ups.',
        all: 'No check-ins in the last 90 days.',
      },
      mine: {
        review: 'Nothing from your clients waits for a review.',
        waiting: 'None of your clients has a check-in to send.',
        done: 'No reviewed check-ins from your clients in the last 90 days.',
        disputed: 'No disputed follow-ups from your clients.',
        all: 'No check-ins from your clients in the last 90 days.',
      },
    },
    sent: 'Sent',
    expected: 'Expected',
    previous: 'Previous',
    noPrevious: 'First check-in we have for this client.',
    answersError: 'Answers didn’t load.',
    noAnswers: 'No answers recorded.',
    retry: 'Retry',
    telegram: 'Message on Telegram',
    noTelegram: 'No Telegram username on file.',
    contactNote:
      'Opening the check-in or Telegram doesn’t mark it as reviewed.',
    waitingNote:
      'The client hasn’t sent this yet. Nothing is late on your side.',
    disputedNote: 'This follow-up is disputed. The Platform Owner reviews it.',
    previewDone: 'Preview — nothing was saved.',
    error: 'Check-ins didn’t load.',
  },
  ar: {
    title: 'المتابعات',
    subtitle: {
      gym: 'المتابعات الأسبوعية لكل عملاء الجيم.',
      mine: 'المتابعات الأسبوعية من عملاءك. ردّ خلال 24 ساعة من كل واحدة.',
    },
    waitingNow: {
      gym: '{n} للمراجعة في الجيم كله',
      mine: '{n} من عملاءك',
    },
    whose: { gym: 'كل الجيم · آخر 90 يوم', mine: 'عملاءك · آخر 90 يوم' },
    open: { gym: '{n} مفتوحة في الجيم', mine: '{n} مفتوحة من عملاءك' },
    scope: 'متابعات مين',
    opening: 'بنفتح المتابعة…',
    loading: 'بنحمّل المتابعات…',
    openError: 'المتابعة دي ماتفتحتش.',
    gone: 'المتابعة دي مابقتش موجودة.',
    tabs: {
      review: 'للمراجعة',
      waiting: 'مستنيين العميل',
      done: 'اتراجعت',
      disputed: 'اعتراض',
      all: 'الكل',
    },
    empty: {
      gym: {
        review: 'مفيش حاجة مستنية مراجعة في الجيم.',
        waiting: 'مفيش متابعات مستنية العملاء.',
        done: 'مفيش متابعات اتراجعت في آخر 90 يوم.',
        disputed: 'مفيش متابعات عليها اعتراض.',
        all: 'مفيش متابعات في آخر 90 يوم.',
      },
      mine: {
        review: 'مفيش حاجة من عملاءك مستنية مراجعة.',
        waiting: 'مفيش حد من عملاءك عليه متابعة يبعتها.',
        done: 'مفيش متابعات من عملاءك اتراجعت في آخر 90 يوم.',
        disputed: 'مفيش متابعات من عملاءك عليها اعتراض.',
        all: 'مفيش متابعات من عملاءك في آخر 90 يوم.',
      },
    },
    sent: 'اتبعتت',
    expected: 'كان المفروض',
    previous: 'اللي قبلها',
    noPrevious: 'دي أول متابعة عندنا للعميل ده.',
    answersError: 'الإجابات ماتحمّلتش.',
    noAnswers: 'مفيش إجابات متسجلة.',
    retry: 'جرّب تاني',
    telegram: 'ابعت على تيليجرام',
    noTelegram: 'مفيش يوزر تيليجرام متسجل.',
    contactNote: 'فتح المتابعة أو تيليجرام مش بيسجّلها إنها اتراجعت.',
    waitingNote: 'العميل لسه مابعتهاش. مفيش تأخير عليك.',
    disputedNote: 'المتابعة دي عليها اعتراض. صاحب المنصة هو اللي بيراجعه.',
    previewDone: 'معاينة — مفيش حاجة اتحفظت.',
    error: 'المتابعات ماتحمّلتش.',
  },
} as const;
type C = (typeof COPY)['en'] | (typeof COPY)['ar'];

/** The figure that is lit for what is shown; none when a colour, a column or a smaller part is chosen. */
const FIGURE: Partial<Record<View, WoTab>> = {
  review: 'review',
  done: 'reviewed',
  overdue: 'overdue',
  all: 'all',
};
const fillIn = (words: string, n: string) => words.replace('{n}', n);

export function ReviewView({
  workspaceId,
  board: firstBoard,
  query: firstQuery = FIRST,
  opened: firstOpened = null,
  serverNow,
  samples: given,
  previewSnapshots,
}: {
  workspaceId: string;
  /** The first page with its totals; null when it could not be read. */
  board: Board | null;
  query?: Query;
  /** The check-in of the address. */
  opened?: Opened | null;
  serverNow: number;
  /** Made-up rows of the preview. */
  samples?: Sample[];
  previewSnapshots?: Record<string, unknown>;
}) {
  const { dir, locale } = useShellCopy();
  const router = useRouter();
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  if (firstBoard || given)
    return (
      <Checkins
        workspaceId={workspaceId}
        first={{
          query: firstQuery,
          board: firstBoard ?? sampleBoard(given!, firstQuery, serverNow),
        }}
        firstOpened={firstOpened}
        serverNow={serverNow}
        given={given}
        previewSnapshots={previewSnapshots}
      />
    );
  return (
    <main className={cn(s.page, teamStyles.colors)} dir={dir}>
      <PageHeader icon={<CalendarCheck />} title={c.title} />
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

function Checkins({
  workspaceId,
  first,
  firstOpened,
  serverNow,
  given,
  previewSnapshots,
}: {
  workspaceId: string;
  first: { query: Query; board: Board };
  firstOpened: Opened | null;
  serverNow: number;
  given?: Sample[];
  previewSnapshots?: Record<string, unknown>;
}) {
  const { locale, dir, m } = useShellCopy();
  const msg = m as Record<string, string>;
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const words = tpCopy(locale);
  const t = useMemo(() => translator(getMessages(locale)), [locale]);
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/trainer-check-ins';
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

  /* In the preview a review is kept here; on the real page the database says it. */
  const [local, setLocal] = useState<Record<string, string>>({});
  const samples = useMemo(
    () =>
      given?.map((r) =>
        local[r.assignmentId]
          ? { ...r, tab: 'done' as const, followupAt: local[r.assignmentId]! }
          : r,
      ),
    [given, local],
  );
  const refused = useCallback(() => router.refresh(), [router]);
  const { q, turn, shown, state, ask, again } = useBoard(
    workspaceId,
    first,
    samples,
    now,
    refused,
  );
  const { board } = shown;
  /* The words beside a number belong to what the number counts, also while another answer is on its way. */
  const whose = shown.q.mine ? 'mine' : 'gym';
  const [picked, setPicked] = useState<string | null>(
    firstOpened?.row.assignmentId ?? null,
  );
  const [sheet, setSheet] = useState(firstOpened !== null);
  const [query, setQuery] = useState(first.query.search);
  const [confirming, setConfirming] = useState<Line | null>(null);
  const [saving, setSaving] = useState<{
    id: string;
    status: AsyncActionStatus;
  } | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);

  const syncUrl = (change: { assignment?: string | null; mine?: boolean }) => {
    if (typeof window === 'undefined') return;
    const next = new URLSearchParams(window.location.search);
    if (change.assignment) next.set('assignment', change.assignment);
    else if (change.assignment === null) next.delete('assignment');
    if (change.mine) next.set('mine', '1');
    else if (change.mine === false) next.delete('mine');
    const qs = next.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  };

  const rows = board.rows;
  const chosenId =
    picked ?? (wide && state !== 'lost' ? rows[0]?.assignmentId : null) ?? null;
  const look = useOpened(workspaceId, chosenId, q, turn, samples, firstOpened);
  const opened = look?.state === 'here' ? look.opened : null;
  const next = opened?.next ?? null;

  /** Another question: the list begins at its first page, and nothing of the last one stays open. */
  const show = (change: Partial<Query>) => {
    setPicked(null);
    syncUrl({ assignment: null, mine: change.mine });
    ask(change);
  };
  const chooseView = (view: View) => show({ view });
  /* The search waits for a pause in the typing. */
  const typed = query.trim();
  useEffect(() => {
    if (typed === q.search) return;
    const wait = setTimeout(() => {
      setPicked(null);
      ask({ search: typed });
    }, 250);
    return () => clearTimeout(wait);
  });
  const select = (id: string) => {
    setPicked(id);
    syncUrl({ assignment: id });
    if (!wide) setSheet(true);
  };
  const clear = () => {
    setQuery('');
    show({ search: '', view: isTab(q.view) ? q.view : 'review' });
  };
  const pages = Math.max(1, Math.ceil(board.total / PAGE));
  const current = Math.min(shown.q.page, pages);

  const review = async (row: Line) => {
    if (saving?.status === 'pending') return;
    const after = next?.id;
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
      currentFollowupStatus: followupOf(row, now),
    }).catch(() => ({ status: 'error' as const }));
    if (result.status === 'ok' || result.status === 'already_recorded') {
      setSaving({ id: row.assignmentId, status: 'success' });
      setMessage({
        text:
          result.status === 'ok'
            ? t('s95.ci.saved', { client: row.clientName })
            : t('s95.ci.already'),
        error: false,
      });
      setPicked(after ?? row.assignmentId);
      again();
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
    if (wide) select(sibling.dataset.row!);
  };

  const chips = [
    !isTab(q.view) && {
      key: 'view',
      label: t(isSlot(q.view) ? `s95.ci.s.${q.view}` : `s95.ci.b.${q.view}`),
      off: () => chooseView('review'),
    },
    q.search && {
      key: 'query',
      label: q.search,
      off: () => {
        setQuery('');
        show({ search: '' });
      },
    },
  ].filter(Boolean) as { key: string; label: string; off: () => void }[];

  const { tabs } = board;
  const counts: Record<Tab, number> = {
    ...tabs,
    all: TABS.reduce((n, key) => n + tabs[key], 0),
  };
  const tabItems: Tab[] = [
    'review',
    'waiting',
    'done',
    ...(tabs.disputed || q.view === 'disputed' ? (['disputed'] as const) : []),
    'all',
  ];

  const panel = (seen: Look, onClose?: () => void) =>
    seen.state === 'here' ? (
      <TrainerCheckinPanel
        key={seen.opened.row.assignmentId}
        opened={seen.opened}
        workspaceId={workspaceId}
        now={now}
        locale={locale === 'ar' ? 'ar' : 'en'}
        c={c}
        mine={words.mine}
        t={t}
        msg={msg}
        preview={preview}
        previewSnapshots={previewSnapshots}
        status={
          saving?.id === seen.opened.row.assignmentId
            ? saving.status
            : undefined
        }
        canReview={!refreshing}
        onReview={() => setConfirming(seen.opened.row)}
        onNext={() => next && select(next.id)}
        onClose={onClose}
      />
    ) : (
      <div className={s.panelFrame} data-testid="checkin-panel">
        <div className={s.panelBody} aria-busy={seen.state === 'busy'}>
          {seen.state === 'busy' ? (
            <div className={s.skeleton}>
              <p role="status" className="sr-only">
                {c.opening}
              </p>
              <span />
              <span />
              <span />
            </div>
          ) : (
            <div className="tp-rev-empty-page" role="alert">
              <p>{seen.state === 'gone' ? c.gone : c.openError}</p>
              {seen.state === 'lost' ? (
                <button
                  type="button"
                  className="tp-rev-retry"
                  onClick={seen.again}
                >
                  <RotateCw size={14} aria-hidden="true" />
                  {c.retry}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    );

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
        subtitle={
          <>
            {c.subtitle[q.mine ? 'mine' : 'gym']}
            <span className="tp-rev-now" data-testid="checkins-waiting">
              <b>{fillIn(c.waitingNow.gym, num(board.open.gym, locale))}</b>
              <span>
                {fillIn(c.waitingNow.mine, num(board.open.mine, locale))}
              </span>
            </span>
          </>
        }
        actions={
          <div className="tp-rev-scope" role="group" aria-label={c.scope}>
            {([false, true] as const).map((mine) => (
              <button
                key={String(mine)}
                type="button"
                aria-pressed={q.mine === mine}
                onClick={() => q.mine !== mine && show({ mine })}
              >
                {mine ? words.scopeMine : words.scopeAll}
              </button>
            ))}
          </div>
        }
      />

      {/* Numbers of one list never stand under the name of another: without an answer there are none. */}
      {state === 'lost' && q.mine !== shown.q.mine ? null : (
        <div
          className={cn(s.overview, 'tp-rev-overview')}
          aria-busy={state === 'busy' || undefined}
        >
          <StatusCard
            counts={board.buckets}
            whose={c.whose[whose]}
            disputed={{
              label: c.tabs.disputed,
              n: board.buckets.disputed,
              on: q.view === 'disputed',
              press: () => chooseView('disputed'),
            }}
            locale={locale}
            t={t}
            tip={tip}
            tab={FIGURE[q.view] ?? null}
            bucket={isTab(q.view) || isSlot(q.view) ? null : q.view}
            onTab={(tab) =>
              chooseView(tab === 'reviewed' ? 'done' : (tab as View))
            }
            onBucket={(key: Bucket) =>
              chooseView(q.view === key ? 'review' : key)
            }
          />
          <DeadlineCells
            counts={board.slots}
            cells={board.cells}
            open={(n) => fillIn(c.open[whose], n)}
            mine={shown.q.mine ? null : words.mine}
            now={now}
            locale={locale}
            t={t}
            tip={tip}
            selectedId={chosenId}
            activeSlot={isSlot(q.view) ? q.view : null}
            onSelect={select}
            onSlot={(key) => chooseView(q.view === key ? 'review' : key)}
          />
        </div>
      )}

      <div className={cn(s.work, wide && look && s.split)}>
        <section className={cn(s.card, s.tableCard)} aria-label={c.title}>
          <div className={s.toolbar} data-tour="tp-checkins-filter">
            <AnimatedNavTabs
              mode="radiogroup"
              dir={dir}
              label={c.title}
              value={isTab(q.view) ? q.view : ''}
              onValueChange={(value) => chooseView(value as Tab)}
              items={tabItems.map((key) => ({
                id: key,
                label:
                  state === 'lost'
                    ? c.tabs[key]
                    : `${c.tabs[key]} ${num(counts[key], locale)}`,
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
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div className={s.pick}>
              <Select
                label={t('s95.ci.sort')}
                closeLabel={t('s95.ci.close')}
                dir={dir}
                value={q.sort}
                onChange={(value) => show({ sort: value as Sort })}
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
                    onClick={chip.off}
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

          {state === 'busy' ? (
            <p role="status" className="sr-only">
              {c.loading}
            </p>
          ) : null}
          {state === 'lost' ? (
            <div className="tp-rev-empty-page" role="alert">
              <p>{c.error}</p>
              <button type="button" className="tp-rev-retry" onClick={again}>
                <RotateCw size={14} aria-hidden="true" />
                {c.retry}
              </button>
            </div>
          ) : rows.length === 0 ? (
            <div className={s.empty} data-testid="checkins-empty">
              <p>
                {chips.length || !isTab(shown.q.view)
                  ? t('s95.ci.noMatch')
                  : c.empty[whose][shown.q.view]}
              </p>
              {chips.length ? (
                <button type="button" className={s.secondary} onClick={clear}>
                  {t('s95.ci.clear')}
                </button>
              ) : null}
            </div>
          ) : (
            <table
              className={s.table}
              aria-busy={state === 'busy' || undefined}
            >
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
                  {rows.map((line) => {
                    const row = toBoardRow(line);
                    const state = deadlineState(row, now, t, locale);
                    const disputed = line.tab === 'disputed';
                    const reviewable = line.tab === 'review';
                    return (
                      <motion.tr
                        key={row.assignmentId}
                        data-row={row.assignmentId}
                        data-testid={`checkin-row-${row.assignmentId}`}
                        data-selected={
                          row.assignmentId === chosenId || undefined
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
                              row.assignmentId === chosenId || undefined
                            }
                          >
                            <i className={s.avatar} aria-hidden="true">
                              {initials(row.name)}
                            </i>
                            <span>
                              <bdi>{row.name}</bdi>
                              {line.mine && !shown.q.mine ? (
                                <em className="tp-rev-mine">
                                  <UserCheck size={12} aria-hidden="true" />
                                  {words.mine}
                                </em>
                              ) : null}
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
                          {disputed ? (
                            <span className="tp-rev-disputed">
                              {c.tabs.disputed}
                            </span>
                          ) : (
                            <span className={s.pill} data-b={state.bucket}>
                              {state.label}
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
                                onAction={() => setConfirming(line)}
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

          {rows.length && state !== 'lost' ? (
            <footer className={s.foot}>
              <span role="status">
                {t('s95.ci.showing', {
                  a: num((current - 1) * PAGE + 1, locale),
                  b: num((current - 1) * PAGE + rows.length, locale),
                  n: num(board.total, locale),
                })}
              </span>
              {pages > 1 ? (
                <MorphingPageDots
                  total={pages}
                  page={current - 1}
                  dir={dir}
                  onPageChange={(value) => show({ page: value + 1 })}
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

        {wide && look ? (
          <aside className={cn(s.card, s.panel)}>{panel(look)}</aside>
        ) : null}
      </div>

      {!wide ? (
        <ResponsiveDialog
          open={sheet && look !== null}
          onOpenChange={setSheet}
          title={t('s95.ci.panel')}
          closeLabel={t('s95.ci.close')}
          mobileBottom
          bodyClassName={s.sheetBody}
        >
          {look ? (
            <div className={cn(s.sheet, teamStyles.colors)}>
              {panel(look, () => setSheet(false))}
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
          client: confirming?.clientName ?? '',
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
  opened,
  workspaceId,
  now,
  locale,
  c,
  mine,
  t,
  msg,
  preview,
  previewSnapshots,
  status,
  canReview,
  onReview,
  onNext,
  onClose,
}: {
  opened: Opened;
  workspaceId: string;
  now: number;
  locale: 'en' | 'ar';
  c: C;
  /** The word on an own client. */
  mine: string;
  t: T;
  msg: Record<string, string>;
  preview: boolean;
  previewSnapshots?: Record<string, unknown>;
  status: AsyncActionStatus | undefined;
  canReview: boolean;
  onReview: () => void;
  onNext: () => void;
  onClose?: () => void;
}) {
  const [snapAttempt, setSnapAttempt] = useState(0);
  const { row: raw, answers, previous: prev, next } = opened;
  const row = toBoardRow(raw);
  const before = prev?.assignmentId;
  const [snaps, setSnaps] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ok'; snapshots: Record<string, unknown> }
  >(() =>
    preview || !answers
      ? { status: 'ok', snapshots: previewSnapshots ?? {} }
      : { status: 'loading' },
  );
  useEffect(() => {
    if (preview || !answers) return;
    let live = true;
    readCheckinSnapshotsAction({
      workspaceId,
      clientId: raw.clientId,
      assignmentIds: [raw.assignmentId, ...(before ? [before] : [])],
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
  }, [
    preview,
    answers,
    raw.clientId,
    raw.assignmentId,
    before,
    workspaceId,
    snapAttempt,
  ]);

  const lines: AnswerLine[] =
    snaps.status === 'ok' && answers
      ? labelAnswers(
          answers,
          snaps.snapshots[raw.assignmentId] ??
            (preview ? snaps.snapshots['*'] : undefined),
          prev?.answers ?? null,
          locale,
        )
      : [];

  const clientHistory = opened.history.map(toBoardRow);

  const state = deadlineState(row, now, t, locale);
  const disputed = raw.tab === 'disputed';
  const reviewable = raw.tab === 'review';
  const end = row.reviewedAt ? Date.parse(row.reviewedAt) : now;
  const gap = row.dueAt ? Date.parse(row.dueAt) - end : 0;
  const tg = raw.telegram?.replace(/^@/, '') ?? null;

  const times = [
    [
      row.submittedAt ? c.sent : c.expected,
      dayTime(row.submittedAt ?? row.scheduledAt, locale),
    ],
    [t('s95.ci.deadlineAt'), row.dueAt ? dayTime(row.dueAt, locale) : '—'],
    row.reviewedAt
      ? [t('s95.ci.reviewedAt'), dayTime(row.reviewedAt, locale)]
      : [
          t(gap < 0 ? 's95.ci.overdueBy' : 's95.ci.remaining'),
          row.dueAt ? duration(gap, t, locale) : '—',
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
              {raw.mine ? (
                <em className="tp-rev-mine">
                  <UserCheck size={12} aria-hidden="true" />
                  {mine}
                </em>
              ) : null}
            </h2>
            <p>
              {disputed ? (
                <span className="tp-rev-disputed">{c.tabs.disputed}</span>
              ) : (
                <span className={s.pill} data-b={state.bucket}>
                  {state.label}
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
          {row.rejected ? (
            <p className="tp-rev-notice" data-tone="warn">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {msg['s93.checkins.rejectedReason']} <bdi>{row.rejected}</bdi>
              </span>
            </p>
          ) : followupOf(raw, now) === 'Late' ? (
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
          ) : !answers ? (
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
                            {line.delta > 0 ? '+' : '−'}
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
                      {past.label}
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
