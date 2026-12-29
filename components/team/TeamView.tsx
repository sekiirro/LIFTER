'use client';

/*
 * WO Team Overview (approved prototype: LIFTER-Team-Overview-Prototype.html).
 * KPI band + one directory (roster and performance, never duplicated) + contextual member panel
 * (side panel at >= 1360px, drawer below, bottom sheet on phones).
 * - Read-only: the Workspace Owner cannot invite, change roles or remove staff here (spec 003).
 * - Metric definitions: lib/team/overview.ts. Unavailable is never shown as zero.
 */
import { PageHeader } from '../ds/PageHeader';
import Link from 'next/link';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import {
  UsersRound,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages, type MessageKey } from '../../lib/i18n';
import type { TeamMember, TeamWorkloadSources } from '../../lib/team/model';
import {
  pageCount,
  parseTeamPageParam,
  TEAM_PAGE_SIZE,
} from '../../lib/team/model';
import {
  OVERVIEW_FILTERS,
  OVERVIEW_SORTS,
  buildOverview,
  inFilter,
  isTrainer,
  matchesSearch,
  needsAttention,
  sortOverview,
  summarize,
  type OverviewFilter,
  type OverviewMember,
  type OverviewSort,
  type PeriodRow,
} from '../../lib/team/overview';
import { isWholeMonth, type TeamPeriod } from '../../lib/team/period';
import { cn } from '../../lib/utils';
import { SegmentedControl } from '../ds/SegmentedControl';
import { Alert } from '../ui/Alert';
import MorphingPageDots from '../ui/MorphingPageDots';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { Select } from '../ui/Select';
import {
  Key,
  SERIES_CLASS,
  fill,
  initials,
  num,
  useTip,
  type Series,
} from './bits';
import { TeamKpis } from './TeamKpis';
import { TeamPanel, roleLabel, type LoadTrainerClients } from './TeamPanel';
import styles from './team.module.css';

export type PeriodNav = {
  prev: string;
  next: string | null;
  current: string | null;
};

export type TeamViewData = {
  workspaceName: string | null;
  members: TeamMember[];
  /** false = the trainer workload reader failed as a whole. */
  workloadAvailable: boolean;
  sources?: TeamWorkloadSources;
  /** Aggregates for the selected month; null when the scoped read failed. */
  periodWorkload?: {
    periodStart: string;
    periodEnd: string;
    planScope: string;
    followupScope: string;
    rows: PeriodRow[];
  } | null;
};

const SORT_LABEL: Record<OverviewSort, MessageKey> = {
  late: 's94.team.sLate',
  name: 's94.team.sName',
  clients: 's94.team.sClients',
  plansDone: 's94.team.sPlansDone',
  plansLate: 's94.team.sPlansLate',
  ciDone: 's94.team.sCiDone',
  ciLate: 's94.team.sCiLate',
};
const FILTER_LABEL: Record<OverviewFilter, MessageKey> = {
  all: 's94.team.fAll',
  attention: 's94.team.fAtt',
  trainers: 's94.team.fTr',
  sales: 's94.team.fSales',
};

export function periodLabel(period: TeamPeriod, locale: Locale): string {
  if (!isWholeMonth(period)) return `${period.start} – ${period.end}`;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${period.start}T00:00:00Z`));
}

const SPLIT = '(min-width: 1360px)';
const subscribeSplit = (notify: () => void) => {
  const query = window.matchMedia(SPLIT);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

function syncUrlPage(page: number, mode: 'push' | 'replace') {
  const url = new URL(window.location.href);
  if (page <= 0) url.searchParams.delete('page');
  else url.searchParams.set('page', String(page + 1));
  // Every letter of a search comes through here, and Safari ends a page that keeps rewriting its address.
  if (url.href === window.location.href) return;
  window.history[mode === 'push' ? 'pushState' : 'replaceState'](
    null,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
}

/** Surviving rows glide to their new place; new rows fade in. */
function useRowMotion(signature: string) {
  const body = useRef<HTMLTableSectionElement>(null);
  const tops = useRef(new Map<string, number>());
  const first = useRef(true);
  useLayoutEffect(() => {
    const rows = [
      ...(body.current?.querySelectorAll<HTMLTableRowElement>('tr') ?? []),
    ];
    const still =
      first.current ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, number>();
    for (const row of rows) {
      const id = row.dataset.memberId!;
      const top = row.offsetTop;
      next.set(id, top);
      if (still || !row.animate) continue;
      const before = tops.current.get(id);
      if (before === undefined)
        row.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: 280,
            easing: 'cubic-bezier(.22,1,.36,1)',
            fill: 'backwards',
          },
        );
      else if (Math.abs(before - top) > 1)
        row.animate(
          [
            { transform: `translateY(${before - top}px)` },
            { transform: 'none' },
          ],
          { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' },
        );
    }
    tops.current = next;
    first.current = false;
  }, [signature]);
  return body;
}

export function TeamView({
  locale,
  data,
  initialPage = 0,
  period,
  periodNav,
  periodIsDefault = true,
  workspaceId = null,
  viewerId = null,
  loadClients,
}: {
  locale: Locale;
  data: TeamViewData;
  initialPage?: number;
  /** FR-032 month (default current Cairo month, S93-PO-17). */
  period?: TeamPeriod;
  periodNav?: PeriodNav;
  periodIsDefault?: boolean;
  workspaceId?: string | null;
  viewerId?: string | null;
  loadClients?: LoadTrainerClients;
}) {
  const m = getMessages(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const tip = useTip();
  const split = useSyncExternalStore(
    subscribeSplit,
    () => window.matchMedia?.(SPLIT).matches ?? false,
    () => null,
  );

  const [filter, setFilter] = useState<OverviewFilter>('all');
  const [sort, setSort] = useState<OverviewSort>('late');
  const [query, setQuery] = useState('');
  const [page, setPageState] = useState(initialPage);
  const [chosen, setChosen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  const members = useMemo(
    () =>
      buildOverview(data.members, data.periodWorkload?.rows ?? null, viewerId),
    [data.members, data.periodWorkload, viewerId],
  );
  const summary = useMemo(() => summarize(members), [members]);
  const sorted = useMemo(
    () => sortOverview(members, sort, locale),
    [members, sort, locale],
  );
  const searched = sorted.filter((member) => matchesSearch(member, query));
  const shown = searched.filter((member) => inFilter(member, filter));
  const pages = pageCount(shown.length);
  const safe = Math.min(page, pages - 1);
  const visible = shown.slice(
    safe * TEAM_PAGE_SIZE,
    (safe + 1) * TEAM_PAGE_SIZE,
  );
  const body = useRowMotion(visible.map((member) => member.id).join());

  // Split view opens on the first member needing attention; drawers open only on request.
  const fallback = split
    ? (sortOverview(members, 'late', locale).find(isTrainer) ?? members[0])
    : undefined;
  const selected =
    members.find((member) => member.id === (chosen ?? fallback?.id)) ?? null;

  useEffect(() => {
    const onPopState = () =>
      setPageState(
        parseTeamPageParam(
          new URLSearchParams(window.location.search).get('page') ?? undefined,
          pages,
        ),
      );
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [pages]);

  const select = (id: string, from: HTMLElement | SVGElement) => {
    tip.hide();
    opener.current = from as HTMLElement;
    setChosen(id);
    if (!split) setDrawer(true);
  };
  const reset = () => {
    setPageState(0);
    syncUrlPage(0, 'replace');
  };
  const changeFilter = (next: OverviewFilter) => {
    setFilter(next);
    reset();
  };
  const changeSort = (next: OverviewSort) => {
    setSort(next);
    reset();
  };

  const onRowKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    const next = visible[index + step];
    if (!step || !next) return;
    event.preventDefault();
    const button = body.current?.querySelector<HTMLButtonElement>(
      `tr[data-member-id="${next.id}"] button`,
    );
    button?.focus();
    if (split) setChosen(next.id);
  };

  const monthLabel = period ? periodLabel(period, locale) : null;
  const max = {
    clients: Math.max(1, ...summary.trainers.map((t) => t.clients ?? 0)),
    plansDone: Math.max(1, ...summary.trainers.map((t) => t.plansDone ?? 0)),
    ciDone: Math.max(1, ...summary.trainers.map((t) => t.ciDone ?? 0)),
  };

  const panelContext = {
    locale,
    m,
    tip,
    summary,
    workspaceId,
    period: period ?? null,
    monthLabel: periodIsDefault ? null : monthLabel,
    loadClients,
  };

  const metric = (
    member: OverviewMember,
    value: number | null,
    series: Series,
    scale: number,
    late?: { value: number | null; series: Series; label: string },
  ) =>
    value === null ? (
      <span className={styles.na}>{m['s94.team.unavailable']}</span>
    ) : series === 'load' && value === 0 ? (
      <span className={styles.na}>{m['s94.team.noAssigned']}</span>
    ) : (
      <span className={styles.metric}>
        <span className={styles.metricValue}>{num(value, locale)}</span>
        <span className={styles.bar} aria-hidden>
          <i
            className={SERIES_CLASS[series]}
            style={{ width: `${(value / scale) * 100}%` }}
          />
        </span>
        {late ? (
          <span
            className={cn(
              styles.late,
              SERIES_CLASS[late.series],
              !late.value && styles.lateZero,
            )}
          >
            <Clock aria-hidden />
            <span aria-hidden>{num(late.value ?? 0, locale)}</span>
            <span className="sr-only">
              {`${num(late.value ?? 0, locale)} ${late.label}`}
            </span>
          </span>
        ) : null}
      </span>
    );

  const chip = (
    label: string,
    value: number | null,
    series?: Series,
    late?: { value: number | null; series: Series },
  ) => (
    <span className={styles.chip}>
      <span>{label}</span>
      <b>
        {series ? <Key series={series} /> : null}
        {value === null ? '—' : num(value, locale)}
        {late?.value ? (
          <>
            <Key series={late.series} round />
            {num(late.value, locale)}
          </>
        ) : null}
      </b>
    </span>
  );

  const header = (key: OverviewSort, label: string, sub?: string) => (
    <th
      scope="col"
      aria-sort={
        sort === key ? (key === 'name' ? 'ascending' : 'descending') : 'none'
      }
    >
      <button
        type="button"
        className={styles.sort}
        onClick={() => changeSort(sort === key ? 'late' : key)}
      >
        {label}
        {sub ? <span>{sub}</span> : null}
        <ArrowDown aria-hidden />
      </button>
    </th>
  );

  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const attentionUnknown = filter === 'attention' && summary.attention === null;
  const empty = attentionUnknown
    ? { title: m['s94.team.eAttUnknown'], text: m['s94.team.eAttUnknownP'] }
    : query.trim()
      ? {
          title: fill(m['s94.team.eSearch'], { q: query.trim() }),
          text: m['s94.team.eSearchP'],
        }
      : filter === 'attention'
        ? { title: m['s94.team.eAtt'], text: m['s94.team.eAttP'] }
        : filter === 'trainers'
          ? { title: m['s94.team.eTr'], text: m['s94.team.eTrP'] }
          : filter === 'sales'
            ? { title: m['s94.team.eSales'], text: m['s94.team.eSalesP'] }
            : { title: m['s93.team.empty'], text: '' };
  const range = shown.length
    ? fill(m['s94.team.showing'], {
        a: num(safe * TEAM_PAGE_SIZE + 1, locale),
        b: num(safe * TEAM_PAGE_SIZE + visible.length, locale),
        n: num(shown.length, locale),
      })
    : m['s94.team.showingNone'];

  const failed =
    !data.workloadAvailable ||
    data.periodWorkload === null ||
    data.sources?.plans === 'error' ||
    data.sources?.followUps === 'error';

  return (
    <main className={cn(styles.page, styles.colors)}>
      <PageHeader
        className={styles.head}
        icon={<UsersRound />}
        title={m['wo.team']}
        subtitle={fill(
          m[members.length === 1 ? 's94.team.subOne' : 's94.team.sub'],
          {
            ws: data.workspaceName ? `\u2068${data.workspaceName}\u2069` : '',
            n: num(members.length, locale),
          },
        ).replace(/^ · /, '')}
        actions={
          period && periodNav ? (
            <nav
              className={styles.period}
              aria-label={m['s93.team.period.nav']}
              data-testid="team-period"
            >
              <Link
                className={styles.iconButton}
                href={periodNav.prev}
                aria-label={m['s93.team.period.prev']}
                scroll={false}
              >
                <Prev aria-hidden />
              </Link>
              <p>
                {monthLabel} · {m['s94.team.cairo']}
              </p>
              {periodNav.next ? (
                <Link
                  className={styles.iconButton}
                  href={periodNav.next}
                  aria-label={m['s93.team.period.next']}
                  scroll={false}
                >
                  <Next aria-hidden />
                </Link>
              ) : (
                <span className={styles.iconButton} aria-hidden>
                  <Next />
                </span>
              )}
              <button
                type="button"
                className={styles.iconButton}
                aria-label={m['s94.team.howTitle']}
                {...tip.bind({
                  title: m['s94.team.howTitle'],
                  note: `${m['s94.team.how']} ${m['s94.team.periodNote']}`,
                })}
              >
                <Info aria-hidden />
              </button>
            </nav>
          ) : null
        }
      />

      {failed ? (
        <div className={styles.warning}>
          <Alert tone="warning" title={m['s94.team.partial']} />
        </div>
      ) : null}

      <div className={styles.kpiArea}>
        <TeamKpis
          summary={summary}
          locale={locale}
          m={m}
          tip={tip}
          onSelect={select}
          onShowAttention={() => {
            changeFilter('attention');
            body.current?.closest('section')?.scrollIntoView?.({
              block: 'nearest',
              behavior: 'smooth',
            });
          }}
        />
      </div>

      <section
        className={cn(styles.card, styles.list)}
        aria-label={m['s94.team.members']}
      >
        <div className={styles.toolbar}>
          <h2>{m['s94.team.members']}</h2>
          <div className={styles.segments}>
            <SegmentedControl
              aria-label={m['s93.team.filters']}
              value={filter}
              onValueChange={changeFilter}
              segments={OVERVIEW_FILTERS.map((id) => ({
                value: id,
                label: `${m[FILTER_LABEL[id]]} ${
                  id === 'attention' && summary.attention === null
                    ? '—'
                    : num(
                        searched.filter((member) => inFilter(member, id))
                          .length,
                        locale,
                      )
                }`,
              }))}
            />
          </div>
          <div className={styles.search}>
            <Search aria-hidden />
            <input
              type="search"
              value={query}
              aria-label={m['s94.team.search']}
              placeholder={m['s94.team.search']}
              onChange={(event) => {
                setQuery(event.target.value);
                reset();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  setQuery('');
                  reset();
                }
              }}
            />
            {query ? (
              <button
                type="button"
                aria-label={m['s94.team.eClear']}
                onClick={() => {
                  setQuery('');
                  reset();
                }}
              >
                <X aria-hidden />
              </button>
            ) : null}
          </div>
          <div className={styles.sortSelect}>
            <Select
              label={m['s94.team.sortBy']}
              closeLabel={m['s94.team.close']}
              dir={dir}
              value={sort}
              onChange={(value) => changeSort(value as OverviewSort)}
              data={OVERVIEW_SORTS.map((id) => ({
                value: id,
                label: m[SORT_LABEL[id]],
              }))}
              triggerClassName={styles.sortTrigger}
            />
          </div>
        </div>
        <ul className={styles.legend}>
          {(
            [
              ['plan', 's94.team.lgPlansDone'],
              ['planLate', 's94.team.lgPlansLate'],
              ['ci', 's94.team.lgCiDone'],
              ['ciLate', 's94.team.lgCiLate'],
            ] as const
          ).map(([series, label]) => (
            <li key={series}>
              <Key series={series} />
              {m[label]}
            </li>
          ))}
        </ul>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {header('name', m['s94.team.hMember'])}
                {header('clients', m['s94.team.kClients'])}
                {header('plansDone', m['s94.team.hPlans'], m['s94.team.hSub'])}
                {header('ciDone', m['s94.team.hCi'], m['s94.team.hSub'])}
                <th scope="col">
                  <span className="sr-only">{m['s94.team.details']}</span>
                </th>
              </tr>
            </thead>
            <tbody ref={body}>
              {visible.map((member, index) => {
                const trainer = member.role === 'trainer';
                const attention = needsAttention(member);
                const label = roleLabel(member, m);
                const current = selected?.id === member.id;
                return (
                  <tr
                    key={member.id}
                    data-member-id={member.id}
                    data-role={member.role}
                    data-selected={current || undefined}
                    onClick={(event) => {
                      const button =
                        event.currentTarget.querySelector('button');
                      if (button) select(member.id, button);
                    }}
                  >
                    <td className={styles.who}>
                      <button
                        type="button"
                        aria-current={current || undefined}
                        onKeyDown={(event) => onRowKey(event, index)}
                      >
                        <span className={styles.avatar} aria-hidden>
                          {initials(member.name ?? label)}
                          {attention ? <i /> : null}
                        </span>
                        <span className={styles.whoText}>
                          <bdi>{member.name ?? label}</bdi>
                          <span>
                            {label}
                            {member.isYou ? (
                              <span className={styles.you}>
                                {m['s94.team.you']}
                              </span>
                            ) : null}
                          </span>
                        </span>
                        {attention ? (
                          <span className="sr-only">
                            , {m['s94.team.kAtt']}
                          </span>
                        ) : null}
                      </button>
                    </td>
                    {trainer ? (
                      <>
                        <td className={styles.cell}>
                          {metric(member, member.clients, 'load', max.clients)}
                        </td>
                        <td className={styles.cell}>
                          {metric(
                            member,
                            member.plansDone,
                            'plan',
                            max.plansDone,
                            {
                              value: member.plansLate,
                              series: 'planLate',
                              label: m['s94.team.lgPlansLate'],
                            },
                          )}
                        </td>
                        <td className={styles.cell}>
                          {metric(member, member.ciDone, 'ci', max.ciDone, {
                            value: member.ciLate,
                            series: 'ciLate',
                            label: m['s94.team.lgCiLate'],
                          })}
                        </td>
                        <td className={styles.chips}>
                          {chip(m['s94.team.kClients'], member.clients)}
                          {chip(
                            m['s94.team.hPlans'],
                            member.plansDone,
                            'plan',
                            { value: member.plansLate, series: 'planLate' },
                          )}
                          {chip(m['s94.team.hCi'], member.ciDone, 'ci', {
                            value: member.ciLate,
                            series: 'ciLate',
                          })}
                        </td>
                      </>
                    ) : (
                      <td
                        className={cn(styles.cell, styles.naCell)}
                        colSpan={3}
                      >
                        <span className={styles.na}>{m['s94.team.na']}</span>
                      </td>
                    )}
                    <td className={styles.go} aria-hidden>
                      <Next />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length ? (
            <div className={styles.empty}>
              <span aria-hidden>
                <Users />
              </span>
              <h3 dir="auto">{empty.title}</h3>
              {empty.text ? <p>{empty.text}</p> : null}
              {query.trim() ? (
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => {
                    setQuery('');
                    reset();
                  }}
                >
                  {m['s94.team.eClear']}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <footer className={styles.pager}>
          <p role="status" aria-live="polite">
            {range}
          </p>
          <p>{m['s94.team.na']}</p>
          {pages > 1 ? (
            <MorphingPageDots
              total={pages}
              page={safe}
              onPageChange={(next) => {
                setPageState(next);
                syncUrlPage(next, 'push');
              }}
              label={m['s93.team.pages']}
              previousLabel={m['staff.clientDirectory.previousPage']}
              nextLabel={m['staff.clientDirectory.nextPage']}
              pageLabel={(n) => fill(m['s94.team.page'], { p: num(n, locale) })}
              dir={dir}
            />
          ) : null}
        </footer>
      </section>

      <aside
        className={cn(styles.card, styles.aside)}
        aria-label={m['s94.team.details']}
      >
        <div className={styles.asideScroll}>
          {split ? (
            <TeamPanel member={selected} context={panelContext} />
          ) : split === null ? (
            <div className={styles.panelSkeleton} aria-hidden>
              <i />
              <i />
              <i />
              <i />
            </div>
          ) : null}
        </div>
      </aside>

      {split === false ? (
        <ResponsiveDialog
          open={drawer && selected !== null}
          onOpenChange={setDrawer}
          title={m['s94.team.details']}
          closeLabel={m['s94.team.close']}
          mobileBottom
          bodyClassName={styles.drawerBody}
          restoreFocusTo={opener}
          className={cn(styles.drawer, styles.colors)}
        >
          <div dir={dir}>
            <TeamPanel member={selected} context={panelContext} />
          </div>
        </ResponsiveDialog>
      ) : null}
      {tip.node}
    </main>
  );
}
