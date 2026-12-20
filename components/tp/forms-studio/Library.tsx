'use client';

/* The workspace's forms, and (second tab) the workspace-wide sending rules. */
import * as Tabs from '@radix-ui/react-tabs';
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  FileText,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { isNonAnswerable } from '../../../lib/forms/builder-model';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import { readPolicyTiming } from '../../../lib/forms/sending-rules-view';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { getMessages } from '../../../lib/i18n';
import { PageHeader } from '../../ds/PageHeader';
import { Skeleton } from '../../ds/Skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../ui/radix-dropdown-menu';
import { EmptyState } from '../../ui/States';
import { translationCounts } from './form-labels';
import { fillN, searchKey, type StudioCopy } from './studio-copy';
import type { StudioSession } from './useStudioSession';

export type LibraryTab = 'templates' | 'rules' | 'master';
type Filter = 'all' | StaffFormDraft['status'];

const pick = (v: { en: string; ar: string }, locale: 'en' | 'ar') =>
  (v[locale] || v.en || v.ar || '').trim();

function StatusPill({
  status,
  label,
  revision,
}: {
  status: StaffFormDraft['status'];
  label: string;
  revision: number;
}) {
  const tone =
    status === 'published'
      ? 'bg-[var(--tinted-green)] text-[var(--sys-green-text)]'
      : status === 'draft'
        ? 'bg-[var(--tinted-orange)] text-[var(--sys-orange-text)]'
        : 'bg-[var(--fill-tertiary)] text-[var(--label-2)]';
  const dot =
    status === 'published'
      ? 'bg-[var(--sys-green)]'
      : status === 'draft'
        ? 'bg-[var(--sys-orange)]'
        : 'bg-[var(--label-3)]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}
    >
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
      <span>{label}</span>
      {status === 'published' && revision > 0 ? (
        <bdi className="tabular-nums font-medium">v{revision}</bdi>
      ) : null}
    </span>
  );
}

export function Library({
  locale,
  c,
  session: s,
  tab,
  onTab,
  weeklyId,
  policies,
  workspaces,
  workspaceId,
  onWorkspace,
  onNew,
  sending,
  master,
}: {
  locale: 'en' | 'ar';
  c: StudioCopy;
  session: StudioSession;
  tab: LibraryTab;
  onTab: (tab: LibraryTab) => void;
  weeklyId?: string;
  policies?: FormsSendingRulesResult;
  workspaces: readonly { id: string; name: string }[];
  workspaceId: string;
  onWorkspace: (id: string) => void;
  onNew: () => void;
  sending: ReactNode;
  master?: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'status' | 'name'>('status');
  const [wsQuery, setWsQuery] = useState('');
  const snapshot = s.snapshot;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const all = useMemo(
    () => (typeof snapshot === 'string' ? [] : snapshot.forms),
    [snapshot],
  );
  const defaultId =
    typeof snapshot === 'string' ? null : snapshot.defaultOnboardingFormId;

  const forms = useMemo(() => {
    const needle = searchKey(query);
    const rank = { draft: 0, published: 1, retired: 2 } as const;
    return all
      .filter((f) => filter === 'all' || f.status === filter)
      .filter(
        (f) =>
          !needle ||
          [f.title.en, f.title.ar].some((t) => searchKey(t).includes(needle)),
      )
      .sort(
        (a, b) =>
          (sort === 'status'
            ? rank[a.status] - rank[b.status] ||
              Number(b.id === defaultId) - Number(a.id === defaultId)
            : 0) ||
          pick(a.title, locale).localeCompare(pick(b.title, locale), locale),
      );
  }, [all, filter, query, sort, locale, defaultId]);

  const count = (k: Filter) =>
    k === 'all' ? all.length : all.filter((f) => f.status === k).length;
  const ruleFor = (id: string) =>
    policies?.status === 'ok'
      ? policies.rules.policies.find((p) => p.formId === id)
      : undefined;

  const currentWorkspace = workspaces.find((w) => w.id === workspaceId);
  const filteredWorkspaces = useMemo(() => {
    const q = wsQuery.trim().toLocaleLowerCase();
    return q
      ? workspaces.filter((w) => w.name.toLocaleLowerCase().includes(q))
      : workspaces;
  }, [workspaces, wsQuery]);

  return (
    <Tabs.Root
      className="mx-auto flex w-full max-w-[var(--tp-page-max,1760px)] min-w-0 flex-col gap-5 px-4 py-4 sm:px-5"
      dir={dir}
      value={tab}
      onValueChange={(v) => onTab(v as LibraryTab)}
    >
      <PageHeader
        icon={<FileText />}
        title={c.title}
        subtitle={c.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {workspaces.length > 1 ? (
              <DropdownMenu
                dir={dir}
                onOpenChange={(open) => {
                  if (!open) setWsQuery('');
                }}
              >
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${getMessages(locale)['packages.workspace']}: ${currentWorkspace?.name ?? ''}`}
                    className="inline-flex h-9 min-w-[11rem] max-w-[17rem] items-center justify-between gap-2 rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] px-3 text-sm font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-tertiary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Building2
                        className="size-4 shrink-0 text-[var(--label-2)]"
                        aria-hidden
                      />
                      <span className="truncate">
                        <bdi>{currentWorkspace?.name ?? ''}</bdi>
                      </span>
                    </span>
                    <ChevronDown
                      className="size-4 shrink-0 text-[var(--label-2)]"
                      aria-hidden
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align={dir === 'rtl' ? 'start' : 'end'}
                  className="w-68"
                >
                  <DropdownMenuLabel>
                    {getMessages(locale)['packages.workspace']}
                  </DropdownMenuLabel>
                  {workspaces.length > 8 ? (
                    <div className="px-1.5 pb-1.5">
                      <div className="flex items-center gap-1.5 rounded-lg border border-[var(--separator)] bg-[var(--fill-quaternary)] px-2.5 py-1.5">
                        <Search
                          className="size-3.5 shrink-0 text-[var(--label-2)]"
                          aria-hidden
                        />
                        <input
                          type="search"
                          value={wsQuery}
                          onChange={(e) => setWsQuery(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          placeholder={
                            locale === 'ar'
                              ? 'ابحث عن مساحة عمل...'
                              : 'Search workspaces...'
                          }
                          className="w-full bg-transparent text-xs text-[var(--label)] placeholder:text-[var(--label-2)] focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup className="max-h-64 overflow-y-auto">
                    {filteredWorkspaces.slice(0, 50).map((w) => (
                      <DropdownMenuItem
                        key={w.id}
                        onSelect={() => onWorkspace(w.id)}
                      >
                        <Check
                          className={`size-4 shrink-0 ${w.id === workspaceId ? 'text-[var(--tint-text)] opacity-100' : 'opacity-0'}`}
                          aria-hidden
                        />
                        <span className="truncate font-medium">
                          <bdi>{w.name}</bdi>
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="primary"
              onClick={onNew}
            >
              <Plus size={16} aria-hidden />
              {c.newForm}
            </button>
          </div>
        }
      />

      {/* Consolidated Navigation & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--bg-grouped-secondary)] p-2.5 ring-1 ring-[var(--separator)]">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs.List
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--fill-quaternary)] p-1"
            aria-label={c.title}
          >
            <Tabs.Trigger
              value="templates"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[var(--label-2)] transition-colors data-[state=active]:bg-[var(--bg-grouped-secondary)] data-[state=active]:text-[var(--label)] data-[state=active]:shadow-xs"
            >
              <FileText className="size-3.5" aria-hidden />
              {c.libForms}
            </Tabs.Trigger>
            <Tabs.Trigger
              value="rules"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[var(--label-2)] transition-colors data-[state=active]:bg-[var(--bg-grouped-secondary)] data-[state=active]:text-[var(--label)] data-[state=active]:shadow-xs"
            >
              <Send className="size-3.5" aria-hidden />
              {c.libSending}
            </Tabs.Trigger>
            {master ? (
              <Tabs.Trigger
                value="master"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[var(--label-2)] transition-colors data-[state=active]:bg-[var(--bg-grouped-secondary)] data-[state=active]:text-[var(--label)] data-[state=active]:shadow-xs"
              >
                <ShieldCheck className="size-3.5" aria-hidden />
                {locale === 'ar' ? 'الاستمارة الأساسية' : 'Master Intake'}
              </Tabs.Trigger>
            ) : null}
          </Tabs.List>

          {tab === 'templates' ? (
            <div
              role="group"
              aria-label={c.title}
              className="flex flex-wrap items-center gap-1"
            >
              {(['all', 'draft', 'published', 'retired'] as const).map((k) => {
                const active = filter === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(k)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--tinted-blue)] text-[var(--tint-text)]'
                        : 'text-[var(--label-2)] hover:bg-[var(--fill-quaternary)] hover:text-[var(--label)]'
                    }`}
                  >
                    <span>{c.filters[k]}</span>
                    <span className="tabular-nums opacity-75">{count(k)}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {tab === 'templates' ? (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="flex h-8 flex-1 items-center gap-2 rounded-lg border border-[var(--separator)] bg-[var(--fill-quaternary)] px-2.5 sm:w-56 sm:flex-initial">
              <Search
                size={14}
                className="shrink-0 text-[var(--label-2)]"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={c.search}
                aria-label={c.search}
                className="w-full bg-transparent text-xs text-[var(--label)] placeholder:text-[var(--label-2)] focus:outline-none"
              />
            </label>

            <DropdownMenu dir={dir}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={c.sort}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--separator)] bg-[var(--fill-quaternary)] px-2.5 text-xs font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-tertiary)]"
                >
                  <ArrowUpDown
                    className="size-3.5 text-[var(--label-2)]"
                    aria-hidden
                  />
                  <span>{sort === 'status' ? c.sortStatus : c.sortName}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align={dir === 'rtl' ? 'start' : 'end'}
                className="w-44"
              >
                <DropdownMenuItem onSelect={() => setSort('status')}>
                  <Check
                    className={`size-4 ${sort === 'status' ? 'text-[var(--tint-text)] opacity-100' : 'opacity-0'}`}
                    aria-hidden
                  />
                  <span>{c.sortStatus}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSort('name')}>
                  <Check
                    className={`size-4 ${sort === 'name' ? 'text-[var(--tint-text)] opacity-100' : 'opacity-0'}`}
                    aria-hidden
                  />
                  <span>{c.sortName}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      {typeof snapshot !== 'string' && snapshot.defaultConfigurationError ? (
        <div
          className="flex items-center gap-2.5 rounded-xl bg-[var(--tinted-red)] px-4 py-3 text-sm font-medium text-[var(--sys-red-text)]"
          role="alert"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span>{c.configError}</span>
        </div>
      ) : null}

      <Tabs.Content value="rules" className="tfs-reuse tfs-lib-sending">
        {sending}
      </Tabs.Content>

      {master ? (
        <Tabs.Content value="master" className="min-w-0">
          {master}
        </Tabs.Content>
      ) : null}

      <Tabs.Content value="templates" className="min-w-0">
        {snapshot === 'loading' ? (
          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
            aria-busy="true"
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex h-44 flex-col justify-between rounded-2xl bg-[var(--bg-grouped-secondary)] p-5 ring-1 ring-[var(--separator)]"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-5 w-5 rounded-md" />
                </div>
                <div className="grid gap-2">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
                <Skeleton className="h-6 w-28 rounded-full" />
              </div>
            ))}
          </div>
        ) : snapshot === 'error' ? (
          <div
            className="tfs-empty flex flex-col items-center justify-center gap-3 rounded-2xl bg-[var(--bg-grouped-secondary)] p-10 text-center ring-1 ring-[var(--separator)]"
            role="alert"
          >
            <p className="m-0 text-sm text-[var(--label-2)]">{c.loadError}</p>
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="secondary"
              onClick={s.refresh}
            >
              <RefreshCw size={15} aria-hidden />
              {c.retry}
            </button>
          </div>
        ) : forms.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-grouped-secondary)] p-8 ring-1 ring-[var(--separator)]">
            <EmptyState
              title={all.length === 0 ? c.emptyLib : c.noMatch}
              align="center"
              actionLabel={all.length === 0 ? c.newForm : c.clearFilters}
              onAction={
                all.length === 0
                  ? onNew
                  : () => {
                      setQuery('');
                      setFilter('all');
                    }
              }
            />
          </div>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
            {forms.map((f) => {
              const n = f.questions.filter(
                (q) => !isNonAnswerable(q.type),
              ).length;
              const isDefault = defaultId === f.id;
              const isWeekly = weeklyId === f.id;
              const rule = ruleFor(f.id);
              const missing = translationCounts(f);
              const title = pick(f.title, locale) || c.untitled;

              return (
                <li
                  key={f.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl bg-[var(--bg-grouped-secondary)] ring-1 ring-[var(--separator)] transition-colors hover:bg-[var(--fill-quaternary)]"
                >
                  <div className="flex items-start justify-between gap-2 px-4 pt-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill
                        status={f.status}
                        label={c.status[f.status]}
                        revision={f.revision}
                      />
                      {f.needsAttention ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-orange)] px-2 py-0.5 text-xs font-medium text-[var(--sys-orange-text)]">
                          <AlertTriangle className="size-3" aria-hidden />
                          {c.attention}
                        </span>
                      ) : null}
                    </div>
                    <DropdownMenu dir={dir}>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${title} — ${locale === 'ar' ? 'خيارات' : 'Actions'}`}
                          className="inline-flex size-7 items-center justify-center rounded-lg text-[var(--label-2)] transition-colors hover:bg-[var(--fill-tertiary)] hover:text-[var(--label)]"
                        >
                          <MoreHorizontal className="size-4" aria-hidden />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align={dir === 'rtl' ? 'start' : 'end'}
                        className="w-44"
                      >
                        <DropdownMenuItem
                          onSelect={() => {
                            s.open(f);
                            window.scrollTo({ top: 0 });
                          }}
                        >
                          <FileText className="size-4" aria-hidden />
                          <span>
                            {locale === 'ar'
                              ? 'فتح في الاستوديو'
                              : 'Open in Studio'}
                          </span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onTab('rules')}>
                          <Send className="size-4" aria-hidden />
                          <span>{c.libSending}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <button
                    type="button"
                    data-status={f.status}
                    data-form-id={f.id}
                    onClick={() => {
                      s.open(f);
                      window.scrollTo({ top: 0 });
                    }}
                    className="flex flex-1 flex-col items-start gap-1.5 px-4 py-3 text-start focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)]"
                  >
                    <span className="line-clamp-2 text-base font-semibold text-[var(--label)]">
                      {title}
                    </span>
                    <span className="text-xs text-[var(--label-2)]">
                      {n === 1 && locale === 'en'
                        ? '1 question'
                        : fillN(c.questions, { n })}{' '}
                      ·{' '}
                      {isDefault
                        ? c.fixedDefault
                        : fillN(c.deadline, { n: f.deadlineDays })}
                    </span>
                    {rule ? (
                      <span className="text-xs text-[var(--label-2)]">
                        {c.panel.sending}:{' '}
                        {fillN(c.ruleLine, {
                          v: rule.versionNumber,
                          n: readPolicyTiming(rule).deadlineDays,
                        })}
                      </span>
                    ) : null}
                  </button>

                  {isWeekly || isDefault || missing.ar || missing.en ? (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--separator)] px-4 py-2.5">
                      {isWeekly ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-blue)] px-2.5 py-0.5 text-xs font-medium text-[var(--tint-text)]">
                          <CalendarClock size={12} aria-hidden />
                          {c.weekly}
                        </span>
                      ) : null}
                      {isDefault ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-blue)] px-2.5 py-0.5 text-xs font-medium text-[var(--tint-text)]">
                          <UserPlus size={12} aria-hidden />
                          {c.onboarding}
                        </span>
                      ) : null}
                      {missing.ar ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-orange)] px-2.5 py-0.5 text-xs font-medium text-[var(--sys-orange-text)]">
                          {fillN(c.missingAr, { n: missing.ar })}
                        </span>
                      ) : null}
                      {missing.en ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--tinted-orange)] px-2.5 py-0.5 text-xs font-medium text-[var(--sys-orange-text)]">
                          {fillN(c.missingEn, { n: missing.en })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}
