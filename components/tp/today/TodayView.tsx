'use client';

/*
 * Today — trainer command center (T4-1). One question per region:
 *   header      "How is my day?"          greeting + one-sentence summary + scope (Mine / Workspace)
 *   horizon     "When is everything due?"  7 Cairo days, now-needle, Friday day off, overdue bin
 *   queue       "What do I do next?"       overdue → today → coming up → waiting on client; one verb per row
 *   rail        "Where do I jump?"         quick actions, recent clients, my load
 * Deadlines are authoritative server timestamps (D-03 plan, 24h follow-up). Client lateness is shown
 * as information only. Nothing here mutates data.
 */
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck2,
  ClipboardList,
  Clock,
  Dumbbell,
  Hourglass,
  RotateCw,
  Search,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, tpCopy, type TpCopy } from '../../../lib/trainer-portal/copy';
import {
  bucketOf,
  cairoDayKey,
  countByBucket,
  horizonDays,
  remaining,
  sortWork,
  type MyLoad,
  type RecentClient,
  type TodayData,
  type WorkBucket,
  type WorkItem,
  type WorkKind,
} from '../../../lib/trainer-portal/model';
import { tpClientHref, tpHref } from '../../../lib/trainer-portal/navigation';
import {
  useClock,
  useHydrated,
  useRecentClients,
} from '../../../lib/trainer-portal/hooks';
import { useTpPreview } from '../shell/preview';
import './today.css';

export const extra = {
  en: {
    summaryClear: 'Nothing is due right now. Good time to get ahead on plans.',
    noneMine: 'You have no clients in this gym yet.',
    inGym: 'In the whole gym:',
    gymQueue: 'The gym’s queue',
    summary: (o: number, t: number, s: number, r = 0) =>
      [
        o ? `${o} overdue` : null,
        t ? `${t} due today` : null,
        r ? `${r} to reply to` : null,
        s ? `${s} coming up` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    mineOnly: 'Showing your clients first. Switch to see the whole workspace.',
    queueEmptyMine: 'None of your clients need anything right now.',
    queueEmptyAll: 'Nobody in this workspace needs anything right now.',
    queueUnknown: 'Nothing to show from what could be loaded.',
    noDeadline: 'No deadline',
    ageMinutes: '{n} min ago',
    ageHours: '{n} h ago',
    ageDays: '{n} d ago',
    waitingSince: 'Expected {d}',
    requestedAt: 'Asked {d}',
    submittedAt: 'Sent {d}',
    legendPlan: 'Plans',
    legendFollowup: 'Check-ins',
    dayItems: '{n} due',
    unknownLoad: 'Your client count didn’t load.',
    openQueue: 'Open',
    showMore: 'Show {n} more',
  },
  ar: {
    summaryClear: 'مفيش حاجة مستحقة دلوقتي. وقت حلو تسبق في الخطط.',
    noneMine: 'لسه مفيش عملاء ليك في الجيم ده.',
    inGym: 'في الجيم كله:',
    gymQueue: 'شغل الجيم كله',
    summary: (o: number, t: number, s: number, r = 0) =>
      [
        o ? `${o} متأخر` : null,
        t ? `${t} مطلوب النهارده` : null,
        r ? `${r} محتاج رد` : null,
        s ? `${s} جاي` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    mineOnly: 'بنعرض عملاءك الأول. غيّر لو عايز تشوف الجيم كله.',
    queueEmptyMine: 'مفيش عميل من عملاءك محتاج حاجة دلوقتي.',
    queueEmptyAll: 'مفيش حد في الجيم محتاج حاجة دلوقتي.',
    queueUnknown: 'مفيش شغل ظاهر من اللي اتحمّل.',
    noDeadline: 'من غير ميعاد',
    ageMinutes: 'من {n} د',
    ageHours: 'من {n} س',
    ageDays: 'من {n} يوم',
    waitingSince: 'كان المفروض {d}',
    requestedAt: 'طلب {d}',
    submittedAt: 'بعت {d}',
    legendPlan: 'خطط',
    legendFollowup: 'متابعات',
    dayItems: '{n} مستحق',
    unknownLoad: 'معرفناش نحمّل عدد عملاءك.',
    openQueue: 'افتح',
    showMore: 'اعرض {n} كمان',
  },
} as const;

export const KIND_ICON: Record<WorkKind, LucideIcon> = {
  plan: Dumbbell,
  followup: CalendarCheck2,
  food: UtensilsCrossed,
  awaiting: Hourglass,
};
export const KIND_LABEL: Record<WorkKind, keyof TpCopy> = {
  plan: 'kindPlan',
  followup: 'kindFollowup',
  food: 'kindFood',
  awaiting: 'kindAwaiting',
};
export const VERB: Record<WorkKind, keyof TpCopy> = {
  plan: 'actOpenPlan',
  followup: 'actReview',
  food: 'actRespond',
  awaiting: 'actOpenClient',
};
const GROUP_LABEL: Record<WorkBucket, keyof TpCopy> = {
  overdue: 'groupOverdueQ',
  today: 'groupTodayQ',
  reply: 'groupReplyQ',
  soon: 'groupSoonQ',
  info: 'groupInfoQ',
};
const GROUP_LIMIT = 8;
const BUCKETS: WorkBucket[] = ['overdue', 'today', 'reply', 'soon', 'info'];

/** Minute clock; `initial` is the server's render time so SSR text matches hydration. */
export function useNow(initial: string) {
  return useClock(Date.parse(initial));
}

export function TodayView({
  data,
  userId,
}: {
  data: TodayData;
  userId?: string;
}) {
  const { locale, dir } = useShellCopy();
  const t = tpCopy(locale);
  const x = extra[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const params = useSearchParams();
  const now = useNow(data.now);
  const scope: 'mine' | 'all' =
    params.get('scope') === 'all' || !data.hasAssignments ? 'all' : 'mine';

  const setScope = (next: 'mine' | 'all') => {
    const q = new URLSearchParams(params.toString());
    if (next === 'all') q.set('scope', 'all');
    else q.delete('scope');
    // Client-only filter: update the URL without a server round trip.
    window.history.replaceState(
      null,
      '',
      `${pathname}${q.size ? `?${q}` : ''}`,
    );
  };

  const items = useMemo(
    () =>
      sortWork(
        scope === 'mine' ? data.items.filter((item) => item.mine) : data.items,
        now,
      ),
    [data.items, scope, now],
  );
  const counts = countByBucket(items, now);
  const [expanded, setExpanded] = useState<Set<WorkBucket>>(() => new Set());
  const dateFmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Cairo',
    },
  );
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'Africa/Cairo',
    }).format(new Date(now)),
  );
  const greeting =
    hour < 12
      ? t.greetingMorning
      : hour < 17
        ? t.greetingAfternoon
        : t.greetingEvening;
  const firstName = data.trainerName.split(/\s+/)[0] ?? data.trainerName;
  const numbers = x.summary(
    counts.overdue,
    counts.today,
    counts.soon,
    counts.reply,
  );
  /* The whole gym's numbers say so: they are never read as the coach's own. Without clients of their own there is only the gym. */
  const summary =
    scope === 'mine'
      ? /* Something did not load: nobody knows that nothing is due. The notice below says so. */
        numbers || (data.partial ? '' : x.summaryClear)
      : [
          !data.hasAssignments && data.load && x.noneMine,
          numbers
            ? `${x.inGym} ${numbers}`
            : data.hasAssignments && !data.partial && x.summaryClear,
        ]
          .filter(Boolean)
          .join(' ');

  return (
    <main className="tp-today" dir={dir} data-tour="tp-title">
      <header className="tp-today-head">
        <div className="grid min-w-0 gap-1">
          <p className="m-0 text-subheadline text-label-secondary">
            {dateFmt.format(new Date(now))}
          </p>
          <h1 className="tp-today-title">
            {greeting}
            {firstName ? `${locale === 'ar' ? '، ' : ', '}${firstName}` : ''}
          </h1>
          <p className="tp-today-summary" aria-live="polite">
            {counts.overdue && scope === 'mine' ? (
              <AlertCircle size={17} aria-hidden className="text-red-text" />
            ) : null}
            {summary}
          </p>
        </div>
        {data.hasAssignments ? (
          <div className="tp-seg" role="group" aria-label={t.scopeLabel}>
            {(['mine', 'all'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
              >
                {value === 'mine' ? t.scopeMine : t.scopeAll}
              </button>
            ))}
          </div>
        ) : null}
      </header>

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

      <Horizon items={items} now={now} t={t} x={x} locale={locale} />

      <div className="tp-today-grid">
        <section
          data-tour="tp-today-queue"
          aria-labelledby="tp-queue-title"
          className="grid min-w-0 content-start gap-5"
        >
          <h2 id="tp-queue-title" className="tp-section-title">
            {data.hasAssignments ? t.queueTitle : x.gymQueue}
          </h2>
          {items.length === 0 ? (
            <div className="tp-empty">
              <CalendarCheck2 size={26} aria-hidden />
              <p className="m-0">
                {data.partial
                  ? x.queueUnknown
                  : scope === 'mine'
                    ? x.queueEmptyMine
                    : x.queueEmptyAll}
              </p>
            </div>
          ) : (
            BUCKETS.map((bucket) => {
              const all = items.filter(
                (item) => bucketOf(item, now) === bucket,
              );
              if (!all.length) return null;
              const rows = expanded.has(bucket)
                ? all
                : all.slice(0, GROUP_LIMIT);
              return (
                <section key={bucket} className="tp-group" data-bucket={bucket}>
                  <h3 className="tp-group-title">
                    <span>{t[GROUP_LABEL[bucket]]}</span>
                    <span className="tp-group-count">{all.length}</span>
                  </h3>
                  {bucket === 'info' ? (
                    <p className="m-0 -mt-1 text-footnote text-label-secondary">
                      {t.infoHint}
                    </p>
                  ) : null}
                  <ul className="tp-rows">
                    {rows.map((item) => (
                      <QueueRow
                        key={item.id}
                        item={item}
                        now={now}
                        t={t}
                        x={x}
                        locale={locale}
                        preview={preview}
                        workspaceId={data.workspaceId}
                        showMine={scope === 'all'}
                      />
                    ))}
                  </ul>
                  {all.length > rows.length ? (
                    <button
                      type="button"
                      className="tp-more"
                      onClick={() =>
                        setExpanded((prev) => new Set(prev).add(bucket))
                      }
                    >
                      {fill(x.showMore, all.length - rows.length)}
                    </button>
                  ) : null}
                </section>
              );
            })
          )}
        </section>

        <aside
          className="tp-rail"
          aria-label={t.quickTitle}
          data-tour="tp-today-rail"
        >
          <QuickActions
            t={t}
            workspaceId={data.workspaceId}
            preview={preview}
          />
          <RecentClients
            t={t}
            userId={userId}
            workspaceId={data.workspaceId}
            preview={preview}
            fallback={data.items
              .slice(0, 4)
              .map((item) => ({ id: item.clientId, name: item.clientName }))}
          />
          <LoadCard
            t={t}
            x={x}
            load={data.load}
            workspaceId={data.workspaceId}
            preview={preview}
          />
        </aside>
      </div>
    </main>
  );
}

export type X = (typeof extra)['en'] | (typeof extra)['ar'];

export function Countdown({
  item,
  now,
  t,
  x,
}: {
  item: WorkItem;
  now: number;
  t: TpCopy;
  x: X;
}) {
  if (!item.dueAt) {
    if (!item.eventAt || item.kind !== 'food')
      return (
        <span className="tp-due" data-tone="quiet">
          {x.noDeadline}
        </span>
      );
    // No approved response deadline: show how long the client has been waiting, neutrally.
    const age = remaining(item.eventAt, now);
    const tpl = { minutes: x.ageMinutes, hours: x.ageHours, days: x.ageDays }[
      age.unit
    ];
    return (
      <time className="tp-due" data-tone="quiet" dateTime={item.eventAt}>
        <Clock size={13} aria-hidden />
        {fill(tpl, age.n)}
      </time>
    );
  }
  const r = remaining(item.dueAt, now);
  const template = r.late
    ? { minutes: t.lateMinutes, hours: t.lateHours, days: t.lateDays }[r.unit]
    : { minutes: t.leftMinutes, hours: t.leftHours, days: t.leftDays }[r.unit];
  const tone = r.late
    ? 'late'
    : Date.parse(item.dueAt) - now < 24 * 3_600_000
      ? 'soon'
      : 'calm';
  return (
    <time className="tp-due" data-tone={tone} dateTime={item.dueAt}>
      <Clock size={13} aria-hidden />
      {fill(template, r.n)}
    </time>
  );
}

function QueueRow({
  item,
  now,
  t,
  x,
  locale,
  preview,
  workspaceId,
  showMine,
}: {
  showMine: boolean;
  item: WorkItem;
  now: number;
  t: TpCopy;
  x: X;
  locale: string;
  preview: boolean;
  workspaceId: string;
}) {
  const Icon = KIND_ICON[item.kind];
  const when = item.eventAt
    ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Africa/Cairo',
      }).format(new Date(item.eventAt))
    : null;
  const context =
    item.kind === 'food'
      ? item.detail
      : when
        ? (item.kind === 'awaiting'
            ? x.waitingSince
            : item.kind === 'followup'
              ? x.submittedAt
              : x.requestedAt
          ).replace('{d}', when)
        : null;
  const href = preview
    ? tpClientHref(
        item.clientId,
        workspaceId,
        true,
        item.kind === 'plan' ? 'workout' : undefined,
      )
    : item.href;
  return (
    <li className="tp-row" data-kind={item.kind}>
      <span className="tp-row-icon" aria-hidden>
        <Icon size={17} />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={tpClientHref(item.clientId, workspaceId, preview)}
            className="tp-row-name"
          >
            {item.clientName}
          </Link>
          {showMine && item.mine ? (
            <span className="tp-pill">{t.mine}</span>
          ) : null}
        </div>
        <p className="tp-row-meta">
          <span>{t[KIND_LABEL[item.kind]]}</span>
          {context ? <span className="tp-row-context">{context}</span> : null}
        </p>
      </div>
      <Countdown item={item} now={now} t={t} x={x} />
      <Link
        href={href}
        className="tp-verb"
        aria-label={`${t[VERB[item.kind]]} — ${item.clientName}`}
      >
        {t[VERB[item.kind]]}
        <ArrowRight size={14} aria-hidden className="rtl:-scale-x-100" />
      </Link>
    </li>
  );
}

function Horizon({
  items,
  now,
  t,
  x,
  locale,
}: {
  items: WorkItem[];
  now: number;
  t: TpCopy;
  x: X;
  locale: string;
}) {
  const days = horizonDays(now);
  const dated = items.filter((item) => item.dueAt && item.kind !== 'awaiting');
  const overdue = dated.filter((item) => Date.parse(item.dueAt!) < now);
  const byDay = new Map<string, WorkItem[]>();
  for (const item of dated) {
    if (Date.parse(item.dueAt!) < now) continue;
    const key = cairoDayKey(item.dueAt!);
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  const wd = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      weekday: 'short',
      timeZone: 'Africa/Cairo',
    },
  );
  const dn = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      timeZone: 'Africa/Cairo',
    },
  );
  const dayLength = 24 * 3_600_000;
  const todayStart = days[0]!.start;
  const needle = Math.min(1, Math.max(0, (now - todayStart) / dayLength));
  const empty = dated.length === 0;

  return (
    <section
      className="tp-horizon"
      aria-labelledby="tp-horizon-title"
      data-tour="tp-today-week"
    >
      <div className="tp-horizon-head">
        <h2 id="tp-horizon-title" className="tp-section-title">
          {t.horizonTitle}
        </h2>
        <ul className="tp-legend" aria-hidden>
          <li data-kind="plan">{x.legendPlan}</li>
          <li data-kind="followup">{x.legendFollowup}</li>
        </ul>
      </div>
      {empty ? (
        <p className="m-0 py-3 text-subheadline text-label-secondary">
          {t.horizonEmpty}
        </p>
      ) : (
        // Keyboard users can scroll the week strip on narrow screens.
        <div
          className="tp-horizon-scroll"
          role="region"
          aria-label={t.horizonTitle}
          tabIndex={0}
        >
          <ol className="tp-horizon-track">
            <li
              className="tp-day"
              data-overdue={overdue.length > 0 || undefined}
            >
              <span className="tp-day-name">{t.horizonOverdue}</span>
              <span className="tp-day-count">{overdue.length || '–'}</span>
              <Marks items={overdue} now={now} start={0} late />
            </li>
            {days.map((day) => {
              const list = byDay.get(day.key) ?? [];
              return (
                <li
                  key={day.key}
                  className="tp-day"
                  data-today={day.isToday || undefined}
                  data-off={day.dayOff || undefined}
                  aria-label={`${wd.format(new Date(day.start + 6 * 3_600_000))} ${dn.format(new Date(day.start + 6 * 3_600_000))}: ${fill(x.dayItems, list.length)}${day.dayOff ? ` · ${t.horizonDayOff}` : ''}`}
                >
                  <span className="tp-day-name">
                    {day.isToday
                      ? t.today
                      : wd.format(new Date(day.start + 6 * 3_600_000))}{' '}
                    <span className="tp-day-num">
                      {dn.format(new Date(day.start + 6 * 3_600_000))}
                    </span>
                  </span>
                  <span className="tp-day-count">{list.length || '–'}</span>
                  {day.dayOff ? (
                    <span className="tp-day-off">{t.horizonDayOff}</span>
                  ) : null}
                  <Marks items={list} now={now} start={day.start} />
                  {day.isToday ? (
                    <span
                      className="tp-needle"
                      style={{ insetInlineStart: `${needle * 100}%` }}
                      aria-hidden
                    >
                      <span
                        style={{
                          insetInlineStart: needle > 0.85 ? 'auto' : 0,
                          insetInlineEnd: needle > 0.85 ? 0 : 'auto',
                          translate:
                            needle > 0.85
                              ? '0 0'
                              : needle < 0.15
                                ? '0 0'
                                : locale === 'ar'
                                  ? '50% 0'
                                  : '-50% 0',
                        }}
                      >
                        {t.horizonNow}
                      </span>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

function Marks({
  items,
  start,
  late,
}: {
  items: WorkItem[];
  now: number;
  start: number;
  late?: boolean;
}) {
  if (!items.length) return <span className="tp-marks" aria-hidden />;
  return (
    <span className="tp-marks" aria-hidden>
      {items.slice(0, late ? 6 : 12).map((item) => {
        const pos = late
          ? 0.5
          : Math.min(
              1,
              Math.max(0, (Date.parse(item.dueAt!) - start) / 86_400_000),
            );
        return (
          <span
            key={item.id}
            className="tp-mark"
            data-kind={item.kind}
            data-late={late || undefined}
            data-mine={item.mine || undefined}
            style={late ? undefined : { insetInlineStart: `${pos * 100}%` }}
          />
        );
      })}
      {items.length > (late ? 6 : 12) ? (
        <span className="tp-mark-more">+{items.length - (late ? 6 : 12)}</span>
      ) : null}
    </span>
  );
}

function QuickActions({
  t,
  workspaceId,
  preview,
}: {
  t: TpCopy;
  workspaceId: string;
  preview: boolean;
}) {
  const actions: Array<{ label: string; href: string; icon: LucideIcon }> = [
    {
      label: t.qFind,
      href: tpHref('clients', workspaceId, preview),
      icon: Search,
    },
    {
      label: t.qCheckins,
      href: tpHref('checkins', workspaceId, preview),
      icon: CalendarCheck2,
    },
    {
      label: t.qRequests,
      href: tpHref('requests', workspaceId, preview),
      icon: UtensilsCrossed,
    },
    {
      label: t.qTemplate,
      href: tpHref('workoutTemplates', workspaceId, preview),
      icon: ClipboardList,
    },
  ];
  return (
    <section className="tp-card" aria-labelledby="tp-quick-title">
      <h2 id="tp-quick-title" className="tp-card-title">
        {t.quickTitle}
      </h2>
      <ul className="tp-quick">
        {actions.map(({ label, href, icon: Icon }) => (
          <li key={label}>
            <Link href={href} className="tp-quick-item">
              <Icon size={18} aria-hidden />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentClients({
  t,
  userId,
  workspaceId,
  preview,
  fallback,
}: {
  t: TpCopy;
  userId?: string;
  workspaceId: string;
  preview: boolean;
  fallback: RecentClient[];
}) {
  const stored = useRecentClients(userId, workspaceId);
  const hydrated = useHydrated();
  const recent: RecentClient[] | null = preview
    ? fallback.filter(
        (c, i, all) => all.findIndex((other) => other.id === c.id) === i,
      )
    : hydrated
      ? stored
      : null;
  return (
    <section className="tp-card" aria-labelledby="tp-recent-title">
      <h2 id="tp-recent-title" className="tp-card-title">
        {t.recentTitle}
      </h2>
      {recent === null ? (
        <div className="grid gap-2" aria-hidden>
          <span className="tp-skel h-9 rounded-lg" />
          <span className="tp-skel h-9 rounded-lg" />
        </div>
      ) : recent.length === 0 ? (
        <p className="m-0 text-subheadline text-label-secondary">
          {t.recentEmpty}
        </p>
      ) : (
        <ul className="tp-recent">
          {recent.map((client) => (
            <li key={client.id}>
              <Link
                href={tpClientHref(client.id, workspaceId, preview)}
                className="tp-recent-item"
              >
                <span className="tp-avatar" aria-hidden>
                  <UserRound size={15} />
                </span>
                <span className="min-w-0 flex-1 truncate">{client.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const LOAD_PARTS: Array<{
  key: keyof Omit<MyLoad, 'total'>;
  label: keyof TpCopy;
}> = [
  { key: 'active', label: 'loadActive' },
  { key: 'expiring', label: 'loadExpiring' },
  { key: 'waiting', label: 'loadWaiting' },
  { key: 'frozen', label: 'loadFrozen' },
  { key: 'expired', label: 'loadExpired' },
];

function LoadCard({
  t,
  x,
  load,
  workspaceId,
  preview,
}: {
  t: TpCopy;
  x: X;
  load: MyLoad | null;
  workspaceId: string;
  preview: boolean;
}) {
  return (
    <section className="tp-card" aria-labelledby="tp-load-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="tp-load-title" className="tp-card-title">
          {t.loadTitle}
        </h2>
        {load?.total ? (
          <Link
            href={tpHref('clients', workspaceId, preview)}
            className="tp-link"
          >
            {t.seeAll}
          </Link>
        ) : null}
      </div>
      {!load ? (
        <p className="m-0 text-subheadline text-label-secondary">
          {x.unknownLoad}
        </p>
      ) : load.total === 0 ? (
        <p className="m-0 text-subheadline text-label-secondary">
          {t.loadEmpty}
        </p>
      ) : (
        <>
          <p className="tp-load-total">{load.total}</p>
          <div className="tp-load-bar" aria-hidden>
            {LOAD_PARTS.map(({ key }) =>
              load[key] ? (
                <span
                  key={key}
                  data-part={key}
                  style={{ flexGrow: load[key] }}
                />
              ) : null,
            )}
          </div>
          <dl className="tp-load-legend">
            {LOAD_PARTS.map(({ key, label }) => (
              <div key={key} data-part={key}>
                <dt>{t[label]}</dt>
                <dd>{load[key]}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
