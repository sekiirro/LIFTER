'use client';

/*
 * Priorities (T4-2): the full work queue with a contextual inspector, plus workspace notices kept
 * apart from tasks. Same authoritative sources as Today (no second task engine): D-03 plan
 * deadlines, 24h check-in follow-ups, open food requests, check-ins the client hasn't sent.
 * Reading a notice never completes a task; nothing here mutates coaching data.
 */
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarClock,
  Info,
  ListTodo,
  RotateCw,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../../ds/PageHeader';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  markTrainerNoticeReadAction,
  readTrainerNoticesAction,
} from '../../../app/(app)/trainer-actions';
import type { StaffNotice } from '../../../lib/progress-coaching/food-replacement/notice-projection';
import { fill, tpCopy, type TpCopy } from '../../../lib/trainer-portal/copy';
import {
  bucketOf,
  sortWork,
  type TodayData,
  type WorkItem,
  type WorkKind,
} from '../../../lib/trainer-portal/model';
import { tpClientHref, tpHref } from '../../../lib/trainer-portal/navigation';
import { noticeHref, noticeText } from '../../../lib/trainer-portal/notices';
import { useTpPreview, useTpPreviewData } from '../shell/preview';
import {
  Countdown,
  extra,
  KIND_ICON,
  KIND_LABEL,
  useNow,
  VERB,
  type X,
} from '../today/TodayView';
import '../today/today.css';
import '../subscription/subscription.css';
import '../requests/requests.css';
import './priorities.css';

const COPY = {
  en: {
    title: 'Priorities',
    subtitle: 'Everything that needs you, most urgent first.',
    all: 'All',
    plans: 'Plans',
    checkins: 'Check-ins',
    food: 'Food requests',
    waiting: 'Waiting on client',
    tasks: 'Tasks',
    notices: 'Updates',
    noticesHint: 'Reading an update doesn’t complete the task behind it.',
    noticesEmpty: 'No updates in this workspace.',
    noticesError: 'Updates didn’t load.',
    choose: 'Choose a task to see what it needs.',
    back: 'All tasks',
    deadline: 'Deadline',
    planWhy:
      'Set when the client finished intake: 5 working days, Fridays off, Cairo time. This date doesn’t move.',
    planDelivery: 'Plans to deliver',
    deliveryUnknown: 'Check in the lab',
    openWorkout: 'Open Workout Lab',
    openNutrition: 'Open Nutrition Lab',
    followWhy: 'Reply within 24 hours of the client sending the check-in.',
    sent: 'Client sent it',
    reviewCheckin: 'Review check-in',
    foodWhy:
      'There’s no set reply time for food requests. Older requests come first.',
    asked: 'Client asked',
    openRequest: 'Open request',
    waitingWhy:
      'The client hasn’t sent this check-in yet. Nothing is late on your side.',
    expected: 'Expected',
    openClient: 'Open client',
    mineHint: 'Your client — you’re accountable for this one.',
    otherHint:
      'Another trainer’s client. Shown so the workspace doesn’t miss it.',
    empty: 'Nothing here right now.',
    count: '{n} tasks',
  },
  ar: {
    title: 'الأولويات',
    subtitle: 'كل اللي محتاجك، الأهم الأول.',
    all: 'الكل',
    plans: 'خطط',
    checkins: 'متابعات',
    food: 'طلبات البدائل',
    waiting: 'مستنيين العميل',
    tasks: 'مهام',
    notices: 'تحديثات',
    noticesHint: 'قراءة التحديث مش بتخلّص المهمة اللي وراه.',
    noticesEmpty: 'مفيش تحديثات في الجيم ده.',
    noticesError: 'التحديثات ماتحمّلتش.',
    choose: 'اختار مهمة عشان تشوف محتاجة إيه.',
    back: 'كل المهام',
    deadline: 'الميعاد',
    planWhy:
      'اتحدد لما العميل خلّص الاستبيان: 5 أيام شغل، الجمعة إجازة، بتوقيت القاهرة. الميعاد ده مابيتغيرش.',
    planDelivery: 'الخطط المطلوبة',
    deliveryUnknown: 'اتأكد من المعمل',
    openWorkout: 'افتح معمل التمرين',
    openNutrition: 'افتح معمل الأكل',
    followWhy: 'ردّ خلال 24 ساعة من وقت ما العميل بعت المتابعة.',
    sent: 'العميل بعتها',
    reviewCheckin: 'راجع المتابعة',
    foodWhy: 'طلبات البدائل مالهاش ميعاد رد محدد. الأقدم بيظهر الأول.',
    asked: 'العميل طلب',
    openRequest: 'افتح الطلب',
    waitingWhy: 'العميل لسه مابعتش المتابعة دي. مفيش تأخير عليك.',
    expected: 'كان المفروض',
    openClient: 'افتح العميل',
    mineHint: 'عميلك — إنت المسؤول عنه.',
    otherHint: 'عميل مدرب تاني. ظاهر عشان محدش في الجيم يفوّته.',
    empty: 'مفيش حاجة هنا دلوقتي.',
    count: '{n} مهمة',
  },
} as const;
type C = (typeof COPY)['en'] | (typeof COPY)['ar'];

type KindFilter = 'all' | WorkKind;
const FILTERS: Array<{ key: KindFilter; label: keyof C }> = [
  { key: 'all', label: 'all' },
  { key: 'plan', label: 'plans' },
  { key: 'followup', label: 'checkins' },
  { key: 'food', label: 'food' },
  { key: 'awaiting', label: 'waiting' },
];

export function PrioritiesView({ data }: { data: TodayData }) {
  const { locale, dir, m } = useShellCopy();
  const t = tpCopy(locale);
  const x = extra[locale === 'ar' ? 'ar' : 'en'];
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const previewData = useTpPreviewData();
  const router = useRouter();
  const pathname = usePathname() ?? '/priority';
  const params = useSearchParams();
  const now = useNow(data.now);
  const scope: 'mine' | 'all' =
    params.get('scope') === 'all' || !data.hasAssignments ? 'all' : 'mine';
  const view: 'tasks' | 'notices' =
    params.get('view') === 'notices' ? 'notices' : 'tasks';
  const kindParam = params.get('kind');
  const kind: KindFilter = FILTERS.some((f) => f.key === kindParam)
    ? (kindParam as KindFilter)
    : 'all';
  const selectedId = params.get('item');
  const [picked, setPicked] = useState<string | null>(selectedId);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const setParam = (key: string, value: string | null) => {
    if (key === 'item') setPicked(value);
    const q = new URLSearchParams(params.toString());
    if (value === null) q.delete(key);
    else q.set(key, value);
    // Client-only filter: update the URL without a server round trip.
    window.history.replaceState(
      null,
      '',
      `${pathname}${q.size ? `?${q}` : ''}`,
    );
  };

  const scoped = useMemo(
    () =>
      sortWork(
        scope === 'mine' ? data.items.filter((i) => i.mine) : data.items,
        now,
      ),
    [data.items, scope, now],
  );
  const items = kind === 'all' ? scoped : scoped.filter((i) => i.kind === kind);
  const explicitSelected =
    scoped.find((i) => i.id === (picked ?? selectedId)) ?? null;
  const selected =
    explicitSelected ?? (wide && view === 'tasks' ? (items[0] ?? null) : null);

  // Notices: same source and rules as the bell.
  type NoticesState =
    { status: 'loading' | 'error' } | { status: 'ok'; list: StaffNotice[] };
  const [liveNotices, setNotices] = useState<NoticesState>({
    status: 'loading',
  });
  useEffect(() => {
    if (preview) return;
    readTrainerNoticesAction(data.workspaceId)
      .then((r) =>
        setNotices(
          r.status === 'ok'
            ? { status: 'ok', list: r.notices }
            : { status: 'error' },
        ),
      )
      .catch(() => setNotices({ status: 'error' }));
  }, [preview, data.workspaceId]);
  const notices: NoticesState = preview
    ? {
        status: 'ok',
        list: (previewData?.notices ?? []).filter(
          (n) => n.workspaceId === data.workspaceId,
        ),
      }
    : liveNotices;
  const unread =
    notices.status === 'ok' ? notices.list.filter((n) => !n.readAt).length : 0;

  const openNotice = (notice: StaffNotice) => {
    if (!notice.readAt && !preview)
      void markTrainerNoticeReadAction(notice.noticeId);
    router.push(noticeHref(notice, preview));
  };

  return (
    <main
      className="tp-pri-page tp-pri"
      data-tour="tp-priority-list"
      dir={dir}
      data-has-selection={
        view === 'tasks' && explicitSelected ? true : undefined
      }
    >
      <PageHeader
        icon={<ListTodo />}
        title={c.title}
        titleTestId="tp-title"
        subtitle={c.subtitle}
        actions={
          data.hasAssignments ? (
            <div className="tp-seg" role="group" aria-label={t.scopeLabel}>
              {(['mine', 'all'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scope === value}
                  onClick={() =>
                    setParam('scope', value === 'all' ? 'all' : null)
                  }
                >
                  {value === 'mine' ? t.scopeMine : t.scopeAll}
                </button>
              ))}
            </div>
          ) : null
        }
      />

      {data.partial ? (
        <div className="tp-partial" role="status">
          <AlertCircle size={16} aria-hidden />
          <span className="min-w-0 flex-1">{t.partial}</span>
          <button
            type="button"
            className="tp-btn-secondary"
            onClick={() => router.refresh()}
          >
            <RotateCw size={14} aria-hidden />
            {t.retry}
          </button>
        </div>
      ) : null}

      <div className="tp-pri-toolbar">
        <div className="tp-seg tp-req-tabs" role="group" aria-label={c.title}>
          <button
            type="button"
            aria-pressed={view === 'tasks'}
            onClick={() => setParam('view', null)}
          >
            {c.tasks}
            <span className="tp-req-count">{scoped.length}</span>
          </button>
          <button
            type="button"
            aria-pressed={view === 'notices'}
            onClick={() => setParam('view', 'notices')}
          >
            {c.notices}
            {unread ? (
              <span className="tp-req-count" data-unread>
                {unread}
              </span>
            ) : null}
          </button>
        </div>

        {view === 'tasks' ? (
          <div
            className="tp-pri-chips"
            role="group"
            aria-label={c.tasks}
            data-tour="tp-priority-filter"
          >
            {FILTERS.map((f) => {
              const n =
                f.key === 'all'
                  ? scoped.length
                  : scoped.filter((i) => i.kind === f.key).length;
              return (
                <button
                  key={f.key}
                  type="button"
                  className="tp-pri-chip"
                  aria-pressed={kind === f.key}
                  onClick={() =>
                    setParam('kind', f.key === 'all' ? null : f.key)
                  }
                >
                  {c[f.label]}
                  <span className="tp-pri-chip-n">{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="tp-pri-grid">
        <div className="tp-pri-list-col grid min-w-0 gap-3">
          {view === 'tasks' ? (
            items.length === 0 ? (
              <div className="tp-empty">
                <CalendarClock size={24} aria-hidden />
                <p className="m-0">{c.empty}</p>
              </div>
            ) : (
              <ul
                className="tp-req-list"
                aria-label={fill(c.count, items.length)}
              >
                {items.map((item) => (
                  <TaskItem
                    key={item.id}
                    item={item}
                    now={now}
                    t={t}
                    x={x}
                    selected={item.id === selected?.id}
                    showMine={scope === 'all'}
                    onSelect={() => setParam('item', item.id)}
                  />
                ))}
              </ul>
            )
          ) : (
            <NoticesList
              c={c}
              m={m as Record<string, string>}
              locale={locale}
              state={notices}
              onOpen={openNotice}
            />
          )}
        </div>

        <section className="tp-pri-detail" aria-live="polite">
          {view === 'notices' ? (
            <div className="tp-req-card tp-req-placeholder tp-empty">
              <Info size={24} aria-hidden />
              <p className="m-0">{c.noticesHint}</p>
            </div>
          ) : selected ? (
            <Inspector
              item={selected}
              now={now}
              t={t}
              x={x}
              c={c}
              locale={locale}
              preview={preview}
              workspaceId={data.workspaceId}
              onBack={() => setParam('item', null)}
            />
          ) : (
            <div className="tp-req-card tp-req-placeholder tp-empty">
              <CalendarClock size={24} aria-hidden />
              <p className="m-0">{c.choose}</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function TaskItem({
  item,
  now,
  t,
  x,
  selected,
  showMine,
  onSelect,
}: {
  item: WorkItem;
  now: number;
  t: TpCopy;
  x: X;
  selected: boolean;
  showMine: boolean;
  onSelect: () => void;
}) {
  const Icon = KIND_ICON[item.kind];
  return (
    <li>
      <button
        type="button"
        className="tp-req-item tp-pri-item"
        aria-current={selected ? 'true' : undefined}
        data-bucket={bucketOf(item, now)}
        onClick={onSelect}
      >
        <span className="tp-row-icon" data-kind={item.kind} aria-hidden>
          <Icon size={16} />
        </span>
        <span className="grid min-w-0 gap-0.5">
          <span className="tp-req-item-top">
            <span className="tp-req-food">{item.clientName}</span>
            <Countdown item={item} now={now} t={t} x={x} />
          </span>
          <span className="flex min-w-0 items-center gap-2 text-footnote text-label-secondary">
            <span className="truncate">{t[KIND_LABEL[item.kind]]}</span>
            {showMine && item.mine ? (
              <span className="tp-pill">{t.mine}</span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

function Inspector({
  item,
  now,
  t,
  x,
  c,
  locale,
  preview,
  workspaceId,
  onBack,
}: {
  item: WorkItem;
  now: number;
  t: TpCopy;
  x: X;
  c: C;
  locale: string;
  preview: boolean;
  workspaceId: string;
  onBack: () => void;
}) {
  const Icon = KIND_ICON[item.kind];
  const fmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  );
  const at = (iso: string | null) =>
    iso ? <time dateTime={iso}>{fmt.format(new Date(iso))}</time> : '—';
  const client = tpClientHref(item.clientId, workspaceId, preview);
  const late = item.dueAt ? Date.parse(item.dueAt) < now : false;
  const primaryHref =
    item.kind === 'food'
      ? `${tpHref('requests', workspaceId, preview)}&request=${item.id.replace(/^food:/, '')}`
      : preview
        ? tpClientHref(
            item.clientId,
            workspaceId,
            true,
            item.kind === 'plan' ? 'workout' : 'checkins',
          )
        : item.href;
  const why = {
    plan: c.planWhy,
    followup: c.followWhy,
    food: c.foodWhy,
    awaiting: c.waitingWhy,
  }[item.kind];

  return (
    <article className="tp-req-card" aria-labelledby="tp-pri-title">
      <button type="button" className="tp-req-back" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden className="rtl:-scale-x-100" />
        {c.back}
      </button>
      <header className="flex items-start gap-3">
        <span className="tp-row-icon" data-kind={item.kind} aria-hidden>
          <Icon size={18} />
        </span>
        <div className="grid min-w-0 gap-1">
          <p className="m-0 text-footnote font-semibold text-label-secondary">
            {t[KIND_LABEL[item.kind]]}
          </p>
          <h2 id="tp-pri-title" className="m-0 text-title-3 font-semibold">
            <Link href={client} className="tp-row-name">
              {item.clientName}
            </Link>
          </h2>
          <p className="m-0 text-footnote text-label-secondary">
            {item.mine ? c.mineHint : c.otherHint}
          </p>
        </div>
      </header>

      {item.dueAt ? (
        <div className="tp-pri-deadline" data-late={late || undefined}>
          <div className="grid gap-0.5">
            <span className="text-footnote font-semibold text-label-secondary">
              {c.deadline}
            </span>
            <span className="text-body font-medium">{at(item.dueAt)}</span>
          </div>
          <Countdown item={item} now={now} t={t} x={x} />
        </div>
      ) : null}

      <p
        className="tp-req-status"
        data-state={item.kind === 'awaiting' ? 'approved' : undefined}
      >
        <Info size={16} aria-hidden />
        <span>{why}</span>
      </p>

      <dl className="tp-req-facts">
        {item.kind === 'plan' ? (
          <div>
            <dt>{c.planDelivery}</dt>
            <dd className="tp-pri-delivery">
              {(['workout', 'nutrition'] as const).map((k) => {
                const state = item.plan?.[k];
                return (
                  <span
                    key={k}
                    className="tp-pri-deliv"
                    data-state={
                      state === null || state === undefined
                        ? 'unknown'
                        : state
                          ? 'done'
                          : 'todo'
                    }
                  >
                    <span className="font-medium">
                      {k === 'workout' ? t.workout : t.nutrition}
                    </span>
                    <span className="text-footnote text-label-secondary">
                      {state === null || state === undefined
                        ? c.deliveryUnknown
                        : state
                          ? t.delivered
                          : t.notDelivered}
                    </span>
                  </span>
                );
              })}
            </dd>
          </div>
        ) : null}
        {item.eventAt ? (
          <div>
            <dt>
              {item.kind === 'followup'
                ? c.sent
                : item.kind === 'food'
                  ? c.asked
                  : item.kind === 'awaiting'
                    ? c.expected
                    : t.requested}
            </dt>
            <dd>{at(item.eventAt)}</dd>
          </div>
        ) : null}
        {item.kind === 'food' && item.detail ? (
          <div>
            <dt>{c.asked}</dt>
            <dd>
              <blockquote className="tp-pri-quote" dir="auto">
                {item.detail}
              </blockquote>
            </dd>
          </div>
        ) : null}
      </dl>

      <div className="tp-req-actions">
        {item.kind === 'plan' ? (
          <>
            <Link
              className="tp-sub-btn"
              data-variant="primary"
              href={tpClientHref(
                item.clientId,
                workspaceId,
                preview,
                'workout',
              )}
            >
              {c.openWorkout}
              <ArrowRight size={14} aria-hidden className="rtl:-scale-x-100" />
            </Link>
            <Link
              className="tp-sub-btn"
              data-variant="secondary"
              href={tpClientHref(
                item.clientId,
                workspaceId,
                preview,
                'nutrition',
              )}
            >
              {c.openNutrition}
            </Link>
          </>
        ) : item.kind === 'awaiting' ? (
          <Link className="tp-sub-btn" data-variant="secondary" href={client}>
            {c.openClient}
          </Link>
        ) : (
          <>
            <Link
              className="tp-sub-btn"
              data-variant="primary"
              href={primaryHref}
            >
              {item.kind === 'food' ? c.openRequest : c.reviewCheckin}
              <ArrowRight size={14} aria-hidden className="rtl:-scale-x-100" />
            </Link>
            <Link className="tp-sub-btn" data-variant="secondary" href={client}>
              {c.openClient}
            </Link>
          </>
        )}
      </div>
      <span className="sr-only">{t[VERB[item.kind]]}</span>
    </article>
  );
}

function NoticesList({
  c,
  m,
  locale,
  state,
  onOpen,
}: {
  c: C;
  m: Record<string, string>;
  locale: string;
  state:
    { status: 'loading' | 'error' } | { status: 'ok'; list: StaffNotice[] };
  onOpen: (notice: StaffNotice) => void;
}) {
  if (state.status === 'loading')
    return (
      <div className="grid gap-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="tp-skel" style={{ blockSize: 56 }} />
        ))}
      </div>
    );
  if (state.status !== 'ok')
    return <p className="tp-empty m-0">{c.noticesError}</p>;
  const fmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  );
  return (
    <div className="grid gap-2">
      <p className="m-0 px-1 text-footnote text-label-secondary">
        {c.noticesHint}
      </p>
      {state.list.length === 0 ? (
        <div className="tp-empty">
          <Bell size={22} aria-hidden />
          <p className="m-0">{c.noticesEmpty}</p>
        </div>
      ) : (
        <ul className="tp-req-list">
          {state.list.map((notice) => (
            <li key={notice.noticeId}>
              <button
                type="button"
                className="tp-req-item"
                data-unread={!notice.readAt || undefined}
                onClick={() => onOpen(notice)}
              >
                <span className="tp-req-item-top">
                  <span className="tp-req-text">{noticeText(m, notice)}</span>
                  {!notice.readAt ? (
                    <span className="tp-tab-dot" aria-hidden />
                  ) : null}
                </span>
                <time
                  className="text-footnote text-label-secondary"
                  dateTime={notice.createdAt}
                >
                  {fmt.format(new Date(notice.createdAt))}
                </time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
