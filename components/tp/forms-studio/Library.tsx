'use client';

/* The workspace's forms, and (second tab) the workspace-wide sending rules. */
import * as Tabs from '@radix-ui/react-tabs';
import {
  CalendarClock,
  FileText,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { isNonAnswerable } from '../../../lib/forms/builder-model';
import type { FormsSendingRulesResult } from '../../../lib/forms/sending-rules-reader';
import { readPolicyTiming } from '../../../lib/forms/sending-rules-view';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';
import { getMessages } from '../../../lib/i18n';
import { translationCounts } from './form-labels';
import { Select } from '../../ui/Select';
import { fillN, searchKey, type StudioCopy } from './studio-copy';
import type { StudioSession } from './useStudioSession';

export type LibraryTab = 'templates' | 'rules';
type Filter = 'all' | StaffFormDraft['status'];

const pick = (v: { en: string; ar: string }, locale: 'en' | 'ar') =>
  (v[locale] || v.en || v.ar || '').trim();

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
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'status' | 'name'>('status');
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

  return (
    <Tabs.Root
      className="tfs-lib"
      dir={dir}
      value={tab}
      onValueChange={(v) => onTab(v as LibraryTab)}
    >
      <header className="tfs-lib-head">
        <div>
          <h1 className="tp-page-title">{c.title}</h1>
          <p className="tp-muted">{c.subtitle}</p>
        </div>
        <div className="tfs-lib-actions">
          {workspaces.length > 1 ? (
            <div className="tfs-lib-workspace">
              <Select
                label={getMessages(locale)['packages.workspace']}
                closeLabel={c.close}
                dir={dir}
                value={workspaceId}
                onChange={onWorkspace}
                data={workspaces.map((w) => ({ value: w.id, label: w.name }))}
              />
            </div>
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
      </header>

      <Tabs.List className="tfs-seg tfs-lib-tabs" aria-label={c.title}>
        <Tabs.Trigger value="templates">{c.libForms}</Tabs.Trigger>
        <Tabs.Trigger value="rules">{c.libSending}</Tabs.Trigger>
      </Tabs.List>

      {typeof snapshot !== 'string' && snapshot.defaultConfigurationError ? (
        <div className="tfs-issue tfs-lib-issue" role="alert">
          <span>{c.configError}</span>
        </div>
      ) : null}

      <Tabs.Content value="rules" className="tfs-reuse tfs-lib-sending">
        {sending}
      </Tabs.Content>

      <Tabs.Content value="templates" className="tfs-lib-body">
        <div className="tfs-lib-tools">
          <div role="group" aria-label={c.title} className="tfs-seg">
            {(['all', 'draft', 'published', 'retired'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {c.filters[k]}
                <span className="tfs-seg-n">{count(k)}</span>
              </button>
            ))}
          </div>
          <div className="tfs-lib-find">
            <label className="tfs-search">
              <Search size={16} aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={c.search}
                aria-label={c.search}
              />
            </label>
            <select
              className="tfs-sort"
              aria-label={c.sort}
              value={sort}
              onChange={(e) =>
                setSort(e.target.value === 'name' ? 'name' : 'status')
              }
            >
              <option value="status">{c.sortStatus}</option>
              <option value="name">{c.sortName}</option>
            </select>
          </div>
        </div>

        {snapshot === 'loading' ? (
          <ul className="tfs-cards" aria-busy="true">
            {/* D03-003: one card row (the settled page is never taller than its data), no 6-card jump. */}
            <li className="tfs-card tfs-skel" />
          </ul>
        ) : snapshot === 'error' ? (
          <div className="tfs-empty" role="alert">
            <p>{c.loadError}</p>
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
          <div className="tfs-empty">
            <FileText size={28} aria-hidden />
            <p>{all.length === 0 ? c.emptyLib : c.noMatch}</p>
            {all.length === 0 ? (
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="primary"
                onClick={onNew}
              >
                <Plus size={16} aria-hidden />
                {c.newForm}
              </button>
            ) : (
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="secondary"
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                {c.clearFilters}
              </button>
            )}
          </div>
        ) : (
          <ul className="tfs-cards">
            {forms.map((f) => {
              const n = f.questions.filter(
                (q) => !isNonAnswerable(q.type),
              ).length;
              const isDefault = defaultId === f.id;
              const rule = ruleFor(f.id);
              const missing = translationCounts(f);
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    className="tfs-card"
                    data-status={f.status}
                    data-form-id={f.id}
                    onClick={() => {
                      s.open(f);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <span className="tfs-card-top">
                      <span className="tfs-status" data-status={f.status}>
                        {c.status[f.status]}
                        {f.status === 'published' && f.revision > 0 ? (
                          <bdi>v{f.revision}</bdi>
                        ) : null}
                      </span>
                      {f.needsAttention ? (
                        <span className="tfs-badge" data-tone="warn">
                          {c.attention}
                        </span>
                      ) : null}
                    </span>
                    <span className="tfs-card-title">
                      {pick(f.title, locale) || c.untitled}
                    </span>
                    <span className="tfs-card-meta">
                      {n === 1 && locale === 'en'
                        ? '1 question'
                        : fillN(c.questions, { n })}{' '}
                      ·{' '}
                      {isDefault
                        ? c.fixedDefault
                        : fillN(c.deadline, { n: f.deadlineDays })}
                    </span>
                    {rule ? (
                      <span className="tfs-card-meta">
                        {c.panel.sending}:{' '}
                        {fillN(c.ruleLine, {
                          v: rule.versionNumber,
                          n: readPolicyTiming(rule).deadlineDays,
                        })}
                      </span>
                    ) : null}
                    <span className="tfs-card-badges">
                      {weeklyId === f.id ? (
                        <span className="tfs-badge">
                          <CalendarClock size={13} aria-hidden />
                          {c.weekly}
                        </span>
                      ) : null}
                      {isDefault ? (
                        <span className="tfs-badge">
                          <UserPlus size={13} aria-hidden />
                          {c.onboarding}
                        </span>
                      ) : null}
                      {missing.ar ? (
                        <span className="tfs-badge" data-tone="warn">
                          {fillN(c.missingAr, { n: missing.ar })}
                        </span>
                      ) : null}
                      {missing.en ? (
                        <span className="tfs-badge" data-tone="warn">
                          {fillN(c.missingEn, { n: missing.en })}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}
