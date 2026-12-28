'use client';

/*
 * Trainer Food Requests redesign (طلبات البدائل).
 * Architecture: shared PageHeader + AnimatedNavTabs toolbar with live search ("/" shortcut) +
 * proportional master-detail workspace. On wide screens the first request auto-selects and the
 * detail splits into a readable coaching request column and a sticky resolution rail (no empty
 * void at 1920px). Preserves the exact existing request lifecycle, Nutrition Lab integration,
 * preview mode, and Trainer permissions. Uses AlertDialog for destructive decline confirmation.
 */
import NumberFlow from '@number-flow/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CircleCheck,
  CircleSlash,
  Clock,
  ExternalLink,
  FilePen,
  MessageSquareQuote,
  RotateCw,
  Search,
  Undo2,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import { rejectTrainerRequestAction } from '../../../app/(app)/trainer-actions';
import { useClock } from '../../../lib/trainer-portal/hooks';
import { remaining } from '../../../lib/trainer-portal/model';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import type { TrainerRequest } from '../../../lib/trainer-portal/requests-load';
import { PageHeader } from '../../ds/PageHeader';
import { useShellCopy } from '../../shell/wo/hooks';
import { initials, num } from '../../team/bits';
import { AlertDialog } from '../../ui/AlertDialog';
import { AnimatedNavTabs } from '../../ui/AnimatedNavTabs';
import { useTpPreview } from '../shell/preview';
import './requests.css';

type Filter = 'open' | 'draft' | 'closed' | 'all';

const COPY = {
  en: {
    title: 'Food requests',
    subtitle: 'Clients asking for a different food in their nutrition plan.',
    tabs: {
      open: 'Waiting for you',
      draft: 'In a draft',
      closed: 'Closed',
      all: 'All',
    },
    pillWaiting: 'waiting',
    pillDraft: 'in draft',
    pillClosed: 'closed',
    searchPlaceholder: 'Search client, meal, food, or message',
    clearSearch: 'Clear search',
    emptyOpen: 'No one is waiting on a food change.',
    emptyDraft: 'No alternatives are waiting to be published.',
    emptyClosed: 'Nothing closed yet.',
    emptyAll: 'No food requests yet.',
    emptySearch: 'No requests match your search.',
    showAll: 'View all requests',
    openClients: 'Open clients',
    asked: 'Asked {d}',
    resolved: 'Resolved {d}',
    plan: 'Nutrition plan',
    day: 'Day {n}',
    meal: 'Meal',
    food: 'Current food',
    alts: 'Existing alternatives',
    altCount: '{n} / 3',
    noAlts: 'None in this meal yet.',
    altCap:
      'This food already has 3 alternatives — adding one will replace an existing option.',
    words: 'In the client’s words',
    contextTitle: 'Plan context',
    contextMissing: 'This food is no longer in that plan revision.',
    actionsTitle: 'Resolution',
    add: 'Add alternative in Nutrition Lab',
    addHint:
      'You’ll choose the food and amount in the lab. It saves to a draft first.',
    openLab: 'Open Nutrition Lab to publish',
    draftHint: 'Publish the draft in Nutrition Lab so the client receives it.',
    openClient: 'Open client record',
    decline: 'Decline',
    declineQ: 'Decline this request?',
    declineBody:
      'The client will see it was declined. Their current foods stay as they are.',
    cancel: 'Keep it',
    declined: 'Request declined.',
    failed: 'That didn’t go through. Try again.',
    loadError: 'Food requests didn’t load.',
    retry: 'Retry',
    notOpen: 'This request was already closed.',
    back: 'All requests',
    mine: 'My client',
    showing: '{n} requests',
    showingOne: '1 request',
    statusLabel: {
      open: 'Waiting for you',
      draft: 'In a draft',
      approved: 'Published',
      rejected: 'Declined',
      stale_closed: 'Closed',
      cancelled: 'Withdrawn',
    },
    status: {
      open: 'Waiting for you',
      draft:
        'Added to a draft — not sent yet. Publish the plan so the client gets it.',
      approved: 'Published — the client can use the new alternative.',
      rejected: 'Declined',
      stale_closed: 'Closed — the plan changed before it was handled',
      cancelled: 'Withdrawn by the client',
    },
    agoM: '{n} min ago',
    agoH: '{n} h ago',
    agoD: '{n} d ago',
  },
  ar: {
    title: 'طلبات البدائل',
    subtitle: 'عملاء طالبين أكلة مختلفة في خطة الأكل.',
    tabs: {
      open: 'مستنيين ردّك',
      draft: 'في مسودة',
      closed: 'اتقفلت',
      all: 'الكل',
    },
    pillWaiting: 'مستنية ردّك',
    pillDraft: 'في مسودة',
    pillClosed: 'اتقفلت',
    searchPlaceholder: 'دوّر بالعميل أو الوجبة أو الأكلة أو الكلام',
    clearSearch: 'امسح البحث',
    emptyOpen: 'مفيش حد مستني تغيير في الأكل.',
    emptyDraft: 'مفيش بدائل مستنية تتنشر.',
    emptyClosed: 'مفيش حاجة اتقفلت لسه.',
    emptyAll: 'مفيش طلبات بدائل لسه.',
    emptySearch: 'مفيش طلبات مطابقة للبحث.',
    showAll: 'اعرض كل الطلبات',
    openClients: 'افتح العملاء',
    asked: 'طلب {d}',
    resolved: 'اتقفل {d}',
    plan: 'خطة الأكل',
    day: 'يوم {n}',
    meal: 'الوجبة',
    food: 'الأكلة الحالية',
    alts: 'البدائل الموجودة في الخطة',
    altCount: '{n} / 3',
    noAlts: 'مفيش بدائل في الوجبة دي لسه.',
    altCap: 'الأكلة دي عليها 3 بدائل خلاص — إضافة بديل هتستبدل واحد منهم.',
    words: 'كلام العميل',
    contextTitle: 'سياق الخطة',
    contextMissing: 'الأكلة دي مبقتش موجودة في نسخة الخطة دي.',
    actionsTitle: 'الإجراء',
    add: 'ضيف بديل من معمل الأكل',
    addHint: 'هتختار الأكلة والكمية في المعمل، وبتتحفظ في مسودة الأول.',
    openLab: 'افتح معمل الأكل عشان تنشر',
    draftHint: 'انشر المسودة من معمل الأكل عشان البديل يوصل للعميل.',
    openClient: 'افتح ملف العميل',
    decline: 'ارفض',
    declineQ: 'ترفض الطلب ده؟',
    declineBody: 'العميل هيعرف إن الطلب اترفض، وأكله الحالي هيفضل زي ما هو.',
    cancel: 'سيبه',
    declined: 'الطلب اترفض.',
    failed: 'ماتمّش. جرّب تاني.',
    loadError: 'طلبات البدائل ماتحمّلتش.',
    retry: 'جرّب تاني',
    notOpen: 'الطلب ده اتقفل قبل كده.',
    back: 'كل الطلبات',
    mine: 'عميلي',
    showing: '{n} طلبات',
    showingOne: 'طلب واحد',
    statusLabel: {
      open: 'مستني ردّك',
      draft: 'في مسودة',
      approved: 'اتنشر',
      rejected: 'اترفض',
      stale_closed: 'اتقفل',
      cancelled: 'اتسحب',
    },
    status: {
      open: 'مستني ردّك',
      draft: 'اتضاف لمسودة — لسه ماوصلش للعميل. انشر الخطة عشان يوصله.',
      approved: 'اتنشر — العميل يقدر يستخدم البديل الجديد.',
      rejected: 'اترفض',
      stale_closed: 'اتقفل — الخطة اتغيرت قبل الرد',
      cancelled: 'العميل سحب الطلب',
    },
    agoM: 'من {n} د',
    agoH: 'من {n} س',
    agoD: 'من {n} يوم',
  },
} as const;

const filterOf = (r: TrainerRequest): Exclude<Filter, 'all'> =>
  r.status === 'open' ? (r.draftPrepared ? 'draft' : 'open') : 'closed';

const statusKeyOf = (r: TrainerRequest) =>
  r.status === 'open' ? (r.draftPrepared ? 'draft' : 'open') : r.status;

const statusToneOf = (r: TrainerRequest) =>
  r.status === 'open'
    ? r.draftPrepared
      ? 'draft'
      : 'open'
    : r.status === 'approved'
      ? 'approved'
      : r.status === 'rejected'
        ? 'rejected'
        : 'closed';

export function RequestsView({
  workspaceId,
  requests,
  failed = false,
  serverNow,
}: {
  workspaceId: string;
  requests: TrainerRequest[];
  failed?: boolean;
  serverNow: number;
}) {
  const { locale, dir } = useShellCopy();
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/requests';
  const params = useSearchParams();
  const reduce = useReducedMotion() ?? false;
  const now = useClock(serverNow);
  const searchRef = useRef<HTMLInputElement>(null);

  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // "/" focuses search from anywhere outside text inputs / dialogs.
  useEffect(() => {
    const onSlash = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        target.closest?.(
          'input, textarea, select, [contenteditable="true"], [role="dialog"]',
        )
      )
        return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, []);

  const [local, setLocal] = useState<Record<string, TrainerRequest['status']>>(
    {},
  );
  const all = useMemo(
    () =>
      requests.map((r) => (local[r.id] ? { ...r, status: local[r.id]! } : r)),
    [requests, local],
  );

  const initialId = params.get('request');
  const initialRow = all.find((r) => r.id === initialId) ?? null;
  const [filter, setFilter] = useState<Filter>(
    initialRow ? filterOf(initialRow) : 'open',
  );
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(initialId);
  const [feedback, setFeedback] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  const L = (label: { ar: string; en: string }) =>
    locale === 'ar' ? label.ar : label.en;

  const searched = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return all;
    return all.filter((r) =>
      [
        r.clientName,
        r.text,
        r.context?.mealName.en,
        r.context?.mealName.ar,
        r.context?.food.en,
        r.context?.food.ar,
      ].some((val) => val?.toLocaleLowerCase().includes(q)),
    );
  }, [all, query]);

  const counts = useMemo(() => {
    const out = { open: 0, draft: 0, closed: 0, all: searched.length };
    for (const r of searched) out[filterOf(r)] += 1;
    return out;
  }, [searched]);

  const totalCounts = useMemo(() => {
    const out = { open: 0, draft: 0, closed: 0 };
    for (const r of all) out[filterOf(r)] += 1;
    return out;
  }, [all]);

  const list = useMemo(
    () =>
      searched
        .filter((r) => filter === 'all' || filterOf(r) === filter)
        .sort((a, b) =>
          filter === 'closed' || filter === 'all'
            ? b.createdAt.localeCompare(a.createdAt)
            : a.createdAt.localeCompare(b.createdAt),
        ),
    [searched, filter],
  );

  const explicitSelected = list.find((r) => r.id === picked) ?? null;
  const current = explicitSelected ?? (wide ? (list[0] ?? null) : null);

  const syncUrl = (id: string | null) => {
    if (typeof window === 'undefined') return;
    const next = new URLSearchParams(params.toString());
    if (id) next.set('request', id);
    else next.delete('request');
    const qs = next.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  };

  const select = (id: string | null) => {
    setPicked(id);
    setFeedback(null);
    syncUrl(id);
  };

  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target as HTMLElement;
    const item = target.closest('li');
    if (!item) return;
    event.preventDefault();
    const sibling = (
      event.key === 'ArrowDown'
        ? item.nextElementSibling
        : item.previousElementSibling
    ) as HTMLLIElement | null;
    const btn = sibling?.querySelector<HTMLButtonElement>('button');
    if (!btn) return;
    btn.focus();
    const id = btn.dataset.requestId;
    if (id && wide) select(id);
  };

  const ago = (iso: string) => {
    const r = remaining(iso, now);
    return (
      r.unit === 'minutes' ? c.agoM : r.unit === 'hours' ? c.agoH : c.agoD
    ).replace('{n}', num(r.n, locale));
  };

  const labHref = (r: TrainerRequest) =>
    `${tpClientHref(r.clientId, workspaceId, preview, 'nutrition')}&plan=${encodeURIComponent(r.planId)}&request=${encodeURIComponent(r.id)}`;

  const decline = (r: TrainerRequest) =>
    start(async () => {
      if (preview) {
        setLocal((prev) => ({ ...prev, [r.id]: 'rejected' }));
        setFeedback({ text: c.declined, error: false });
        return;
      }
      const result = await rejectTrainerRequestAction(r.id).catch(
        () => 'unavailable' as const,
      );
      if (result === 'rejected') {
        setLocal((prev) => ({ ...prev, [r.id]: 'rejected' }));
        setFeedback({ text: c.declined, error: false });
        router.refresh();
      } else if (result === 'not_open') {
        setFeedback({ text: c.notOpen, error: true });
        router.refresh();
      } else {
        setFeedback({ text: c.failed, error: true });
      }
    });

  const emptyMessage = query.trim()
    ? c.emptySearch
    : filter === 'open'
      ? c.emptyOpen
      : filter === 'draft'
        ? c.emptyDraft
        : filter === 'closed'
          ? c.emptyClosed
          : c.emptyAll;

  if (failed) {
    return (
      <main className="tp-fr" dir={dir} data-tour="tp-requests-list">
        <PageHeader
          icon={<UtensilsCrossed />}
          title={c.title}
          titleTestId="tp-title"
          subtitle={c.subtitle}
        />
        <section className="tp-fr-card tp-fr-empty" role="alert">
          <AlertTriangle size={24} aria-hidden="true" />
          <h2>{c.loadError}</h2>
          <button
            type="button"
            className="tp-fr-retry"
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
      className="tp-fr"
      dir={dir}
      data-tour="tp-requests-list"
      data-has-selection={explicitSelected ? true : undefined}
    >
      <PageHeader
        icon={<UtensilsCrossed />}
        title={c.title}
        titleTestId="tp-title"
        subtitle={c.subtitle}
        actions={
          <div className="tp-fr-summary" aria-live="polite">
            <span className="tp-fr-summary-pill" data-tone="open">
              <b>
                {reduce ? (
                  num(totalCounts.open, locale)
                ) : (
                  <NumberFlow value={totalCounts.open} />
                )}
              </b>
              {c.pillWaiting}
            </span>
            <span className="tp-fr-summary-pill" data-tone="draft">
              <b>
                {reduce ? (
                  num(totalCounts.draft, locale)
                ) : (
                  <NumberFlow value={totalCounts.draft} />
                )}
              </b>
              {c.pillDraft}
            </span>
            <span className="tp-fr-summary-pill">
              <b>
                {reduce ? (
                  num(totalCounts.closed, locale)
                ) : (
                  <NumberFlow value={totalCounts.closed} />
                )}
              </b>
              {c.pillClosed}
            </span>
          </div>
        }
      />

      <div className="tp-fr-card tp-fr-toolbar" data-tour="tp-requests-filter">
        <AnimatedNavTabs
          mode="radiogroup"
          dir={dir}
          label={c.title}
          value={filter}
          onValueChange={(value) => {
            setFilter(value as Filter);
            setPicked(null);
            setFeedback(null);
          }}
          items={(['open', 'draft', 'closed', 'all'] as const).map((key) => ({
            id: key,
            label: `${c.tabs[key]} ${num(counts[key], locale)}`,
          }))}
          className="tp-fr-tabs"
        />
        <label className="tp-fr-search">
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={c.searchPlaceholder}
            aria-label={c.searchPlaceholder}
            aria-keyshortcuts="/"
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(null);
            }}
          />
          {query ? (
            <button
              type="button"
              className="tp-fr-clear-btn"
              aria-label={c.clearSearch}
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="tp-fr-kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </label>
      </div>

      {list.length === 0 ? (
        <section className="tp-fr-card tp-fr-empty" aria-live="polite">
          <UtensilsCrossed size={26} aria-hidden="true" />
          <h2>{emptyMessage}</h2>
          <div className="flex flex-wrap justify-center gap-2">
            {query.trim() ? (
              <button
                type="button"
                className="tp-fr-retry"
                onClick={() => setQuery('')}
              >
                {c.clearSearch}
              </button>
            ) : filter !== 'all' && all.length > 0 ? (
              <button
                type="button"
                className="tp-fr-retry"
                onClick={() => setFilter('all')}
              >
                {c.showAll}
              </button>
            ) : (
              <Link
                href={
                  workspaceId
                    ? `/clients?workspace=${encodeURIComponent(workspaceId)}`
                    : '/clients'
                }
                className="tp-fr-retry"
              >
                {c.openClients}
              </Link>
            )}
          </div>
        </section>
      ) : (
        <div className="tp-fr-grid">
          <section className="tp-fr-card tp-fr-list-wrap" aria-label={c.title}>
            <ul className="tp-fr-list" role="list" onKeyDown={onListKey}>
              {list.map((r) => {
                const selectedRow = r.id === current?.id;
                const sKey = statusKeyOf(r);
                const tone = statusToneOf(r);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      data-request-id={r.id}
                      className="tp-fr-row"
                      aria-current={selectedRow || undefined}
                      onClick={() => select(r.id)}
                    >
                      <i className="tp-fr-avatar" aria-hidden="true">
                        {initials(r.clientName)}
                      </i>
                      <span className="tp-fr-row-body">
                        <span className="tp-fr-row-head">
                          <span className="tp-fr-row-name">
                            <bdi>{r.clientName}</bdi>
                          </span>
                          <span className="tp-fr-row-time">
                            {ago(r.createdAt)}
                          </span>
                        </span>
                        <span className="tp-fr-row-food">
                          <UtensilsCrossed size={12} aria-hidden="true" />
                          <span>
                            {r.context ? (
                              <>
                                <bdi>{L(r.context.mealName)}</bdi> ·{' '}
                                <bdi>{L(r.context.food)}</bdi>
                              </>
                            ) : (
                              c.plan
                            )}
                          </span>
                        </span>
                        <span className="tp-fr-row-msg" dir="auto">
                          {r.text}
                        </span>
                        <span className="tp-fr-row-meta">
                          {filter === 'all' ||
                          r.status !== 'open' ||
                          r.draftPrepared ? (
                            <span className="tp-fr-pill" data-tone={tone}>
                              {c.statusLabel[sKey]}
                            </span>
                          ) : null}
                          {r.mine ? (
                            <span className="tp-fr-pill">{c.mine}</span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <footer className="tp-fr-list-foot">
              <span role="status">
                {list.length === 1
                  ? c.showingOne
                  : c.showing.replace('{n}', num(list.length, locale))}
              </span>
            </footer>
          </section>

          <section
            className="tp-fr-detail"
            aria-live="polite"
            aria-label={current ? current.clientName : c.title}
          >
            <AnimatePresence mode="wait" initial={false}>
              {current ? (
                <motion.div
                  key={current.id}
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{
                    duration: reduce ? 0 : 0.16,
                    ease: [0.32, 0.72, 0, 1],
                  }}
                  className="tp-fr-detail-grid"
                >
                  <article className="tp-fr-card tp-fr-main">
                    <button
                      type="button"
                      className="tp-fr-back"
                      onClick={() => select(null)}
                    >
                      <ArrowLeft
                        size={16}
                        aria-hidden="true"
                        className="rtl:-scale-x-100"
                      />
                      {c.back}
                    </button>

                    <header className="tp-fr-who">
                      <i className="tp-fr-avatar-lg" aria-hidden="true">
                        {initials(current.clientName)}
                      </i>
                      <div className="tp-fr-who-copy">
                        <h2 className="tp-fr-who-title">
                          <Link
                            href={tpClientHref(
                              current.clientId,
                              workspaceId,
                              preview,
                              'nutrition',
                            )}
                            className="tp-fr-who-link"
                          >
                            <bdi>{current.clientName}</bdi>
                          </Link>
                          <span
                            className="tp-fr-pill"
                            data-tone={statusToneOf(current)}
                          >
                            {c.statusLabel[statusKeyOf(current)]}
                          </span>
                          {current.mine ? (
                            <span className="tp-fr-pill">{c.mine}</span>
                          ) : null}
                        </h2>
                        <p className="tp-fr-who-sub">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={13} aria-hidden="true" />
                            {c.asked.replace('{d}', ago(current.createdAt))}
                          </span>
                          {current.resolvedAt ? (
                            <span>
                              {c.resolved.replace(
                                '{d}',
                                ago(current.resolvedAt),
                              )}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </header>

                    {statusKeyOf(current) !== 'open' ? (
                      <p
                        className="tp-fr-status"
                        data-state={statusKeyOf(current)}
                      >
                        {current.status === 'open' ? (
                          <FilePen size={16} aria-hidden="true" />
                        ) : current.status === 'approved' ? (
                          <CircleCheck size={16} aria-hidden="true" />
                        ) : current.status === 'rejected' ? (
                          <XCircle size={16} aria-hidden="true" />
                        ) : current.status === 'cancelled' ? (
                          <Undo2 size={16} aria-hidden="true" />
                        ) : (
                          <CircleSlash size={16} aria-hidden="true" />
                        )}
                        <span>{c.status[statusKeyOf(current)]}</span>
                      </p>
                    ) : null}

                    <figure className="tp-fr-quote">
                      <figcaption className="tp-fr-quote-label">
                        <MessageSquareQuote size={14} aria-hidden="true" />
                        {c.words}
                      </figcaption>
                      <blockquote dir="auto">{current.text}</blockquote>
                    </figure>

                    {current.context ? (
                      <section
                        aria-label={c.contextTitle}
                        className="grid gap-3"
                      >
                        <div className="tp-fr-context-grid">
                          <dl className="tp-fr-fact m-0">
                            <dt>{c.meal}</dt>
                            <dd>
                              <bdi>{L(current.context.mealName)}</bdi>
                            </dd>
                            {current.context.dayIndex !== null ||
                            current.context.dayLabel ? (
                              <dd className="tp-fr-fact-sub">
                                {[
                                  current.context.dayIndex !== null
                                    ? c.day.replace(
                                        '{n}',
                                        num(
                                          current.context.dayIndex + 1,
                                          locale,
                                        ),
                                      )
                                    : null,
                                  current.context.dayLabel
                                    ? L(current.context.dayLabel)
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' — ')}
                              </dd>
                            ) : null}
                          </dl>

                          <dl className="tp-fr-fact m-0">
                            <dt>{c.food}</dt>
                            <dd>
                              <bdi>{L(current.context.food)}</bdi>
                            </dd>
                            <dd className="tp-fr-fact-sub">
                              <bdi>{L(current.context.quantity)}</bdi>
                            </dd>
                          </dl>
                        </div>

                        <div className="tp-fr-alts">
                          <div className="tp-fr-alts-head">
                            <h3>{c.alts}</h3>
                            <span className="tp-fr-pill">
                              {c.altCount.replace(
                                '{n}',
                                num(
                                  current.context.alternatives.length,
                                  locale,
                                ),
                              )}
                            </span>
                          </div>
                          {current.context.alternatives.length === 0 ? (
                            <p className="tp-fr-hint">{c.noAlts}</p>
                          ) : (
                            <ul className="tp-fr-alt-list">
                              {current.context.alternatives.map(
                                (alt, index) => (
                                  <li key={index} className="tp-fr-alt-item">
                                    <b>
                                      <bdi>{L(alt.food)}</bdi>
                                    </b>
                                    <span>
                                      <bdi>{L(alt.quantity)}</bdi>
                                    </span>
                                  </li>
                                ),
                              )}
                            </ul>
                          )}
                          {current.context.alternatives.length >= 3 ? (
                            <p
                              className="tp-fr-status"
                              data-state="open"
                              role="note"
                            >
                              <AlertTriangle size={15} aria-hidden="true" />
                              <span>{c.altCap}</span>
                            </p>
                          ) : null}
                        </div>
                      </section>
                    ) : (
                      <p className="tp-fr-status" role="note">
                        <CircleSlash size={15} aria-hidden="true" />
                        <span>{c.contextMissing}</span>
                      </p>
                    )}
                  </article>

                  <aside
                    className="tp-fr-card tp-fr-side"
                    aria-label={c.actionsTitle}
                    data-tour="tp-requests-answer"
                  >
                    <h3>{c.actionsTitle}</h3>
                    {current.status === 'open' ? (
                      <>
                        <Link
                          href={labHref(current)}
                          className="tp-fr-action"
                          data-variant="primary"
                        >
                          <ExternalLink size={15} aria-hidden="true" />
                          {current.draftPrepared ? c.openLab : c.add}
                        </Link>
                        <p className="tp-fr-hint">
                          {current.draftPrepared ? c.draftHint : c.addHint}
                        </p>
                        {!current.draftPrepared ? (
                          <button
                            type="button"
                            className="tp-fr-action"
                            data-variant="danger"
                            disabled={pending}
                            onClick={() => setAsking(true)}
                          >
                            {c.decline}
                          </button>
                        ) : null}
                      </>
                    ) : null}
                    <Link
                      href={tpClientHref(
                        current.clientId,
                        workspaceId,
                        preview,
                        'nutrition',
                      )}
                      className="tp-fr-action"
                      data-variant="secondary"
                    >
                      {c.openClient}
                      <ArrowUpRight
                        size={14}
                        aria-hidden="true"
                        className="rtl:-scale-x-100"
                      />
                    </Link>
                    {feedback ? (
                      <p
                        className="tp-fr-status"
                        data-state={feedback.error ? 'rejected' : 'approved'}
                        role={feedback.error ? 'alert' : 'status'}
                      >
                        {feedback.text}
                      </p>
                    ) : null}
                  </aside>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </section>
        </div>
      )}

      <AlertDialog
        open={asking}
        onOpenChange={setAsking}
        title={c.declineQ}
        description={c.declineBody}
        confirmLabel={c.decline}
        cancelLabel={c.cancel}
        busy={pending}
        destructive
        onConfirm={() => {
          setAsking(false);
          if (current) decline(current);
        }}
      />
    </main>
  );
}
