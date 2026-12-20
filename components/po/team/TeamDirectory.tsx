'use client';

/*
 * Platform people directory (P7-2). One row per person with every workspace they belong to on that
 * row, role filter, workspace filter, and server paging. Unified toolbar & visual language aligned
 * with WorkspaceDirectory and WO Priorities.
 */
import { Users, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  searchTeamPeopleAction,
  type TeamPersonHit,
} from '../../../app/(app)/(gated)/team/po-actions';
import { clientsTableCopy } from '../../../lib/client-directory/table-copy';
import { PageHeader } from '../../ds/PageHeader';
import { ThemeStyle } from '../../priorities/shared';
import { AdaptiveSegments } from '../shell/AdaptiveSegments';
import { useShellCopy } from '../../shell/wo/hooks';
import FaviconSearch, {
  type FaviconSearchResult,
} from '../../ui/FaviconSearch';
import MorphingPageDots from '../../ui/MorphingPageDots';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  teamHref,
  type TeamDirectory as Directory,
  type TeamPerson,
  type TeamRole,
  type TeamRoleFilter,
} from '../../../lib/platform-owner/team';
import { integer } from '../overview/format';
import { CreateStaff } from './CreateStaff';
import '../workspaces/workspaces.css';
import '../workspaces/workspace-directory.css';
import './team.css';

export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? '')
      .join('')
      .toLocaleUpperCase() || '—'
  );
}

export function useRoleLabel() {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  return (role: TeamRole) =>
    role === 'workspace_owner'
      ? t.stRoleWo
      : role === 'trainer'
        ? t.stRoleTrainer
        : t.stRoleSales;
}

const VISIBLE_CHIPS = 2;

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.015 } },
};
const rowVariants = {
  hidden: { opacity: 0, y: 4 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export function TeamDirectory({
  directory,
  previewWorkspaces,
}: {
  directory: Directory;
  previewWorkspaces?: { id: string; name: string }[];
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const tableCopy = useMemo(() => clientsTableCopy(locale), [locale]);
  const reduced = useReducedMotion() === true;
  const router = useRouter();
  const pathname = usePathname() ?? '/team';
  const roleLabel = useRoleLabel();
  const { query } = directory;
  const preview = Boolean(previewWorkspaces);
  const [search, setSearch] = useState(query.q);
  const [searchHits, setSearchHits] = useState<TeamPersonHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchSeq = useRef(0);
  const pendingSelect = useRef<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const base = previewWorkspaces ? '/showcase/platform/team' : '/team';
  const href = (next: Parameters<typeof teamHref>[2]) =>
    teamHref(pathname, query, next);
  const go = (next: Parameters<typeof teamHref>[2]) =>
    startTransition(() => router.push(href(next)));
  const person = (id: string) => `${base}/${encodeURIComponent(id)}`;
  const dateFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    { dateStyle: 'medium' },
  );
  const n = (value: number | null) =>
    value === null ? '—' : integer(value, locale);
  const filtered =
    query.role !== 'all' || Boolean(query.workspace) || Boolean(query.q);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed || preview || !directory.searchAvailable) return;
    const seq = ++searchSeq.current;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      void searchTeamPeopleAction(trimmed, query.role, query.workspace)
        .then((res) => {
          if (seq !== searchSeq.current) return;
          setSearchHits(res.status === 'ok' ? res.items : []);
        })
        .catch(() => {
          if (seq !== searchSeq.current) return;
          setSearchHits([]);
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearchLoading(false);
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [search, preview, directory.searchAvailable, query.role, query.workspace]);

  const effectiveHits = useMemo<TeamPersonHit[]>(() => {
    const trimmed = search.trim();
    if (!trimmed) return [];
    if (preview) {
      const lower = trimmed.toLowerCase();
      return directory.rows
        .filter((row) => {
          const roleText =
            row.role === 'workspace_owner'
              ? `${t.stRoleWo} owner workspace_owner`
              : row.role === 'trainer'
                ? `${t.stRoleTrainer} trainer coach`
                : `${t.stRoleSales} sales`;
          return (
            row.name.toLowerCase().includes(lower) ||
            (row.email ?? '').toLowerCase().includes(lower) ||
            roleText.toLowerCase().includes(lower) ||
            row.memberships.some((m) =>
              m.workspaceName.toLowerCase().includes(lower),
            )
          );
        })
        .slice(0, 12)
        .map((row) => ({
          userId: row.userId,
          name: row.name,
          email: row.email ?? null,
          role: row.role,
          workspaces: row.memberships
            .filter((m) => m.active)
            .map((m) => m.workspaceName),
        }));
    }
    return searchHits;
  }, [
    search,
    preview,
    directory.rows,
    searchHits,
    t.stRoleWo,
    t.stRoleTrainer,
    t.stRoleSales,
  ]);

  const searchResults = useMemo<FaviconSearchResult[]>(
    () =>
      effectiveHits.map((hit) => {
        const wsSummary = hit.workspaces.slice(0, 2).join(', ');
        const desc = [hit.email, wsSummary].filter(Boolean).join(' · ');
        const rLabel =
          hit.role === 'workspace_owner'
            ? t.stRoleWo
            : hit.role === 'trainer'
              ? t.stRoleTrainer
              : t.stRoleSales;
        return {
          id: hit.userId,
          title: hit.name,
          description: desc || undefined,
          descriptionDir: 'auto',
          monogram: initials(hit.name),
          badge: rLabel,
        };
      }),
    [effectiveHits, t.stRoleWo, t.stRoleTrainer, t.stRoleSales],
  );

  useEffect(() => {
    const targetId = pendingSelect.current;
    if (!targetId) return;
    const match = directory.rows.find((r) => r.userId === targetId);
    if (!match) return;
    pendingSelect.current = null;
    requestAnimationFrame(() => {
      setSelectedUserId(match.userId);
      const rowEl = document.querySelector<HTMLElement>(
        `[data-team-user-id="${CSS.escape(match.userId)}"]`,
      );
      rowEl?.scrollIntoView({ block: 'nearest' });
      rowEl?.querySelector<HTMLAnchorElement>('a.po-tm-row-link')?.focus({
        preventScroll: true,
      });
    });
  }, [directory.rows]);

  const roleFilterLabels: Record<TeamRoleFilter, string> = {
    all: t.tmAll,
    workspace_owner: t.tmOwners,
    trainer: t.tmTrainers,
    sales: t.tmSalesTab,
  };

  const summary = fill(t.tmSummary, {
    wo: n(directory.summary.workspace_owner),
    tr: n(directory.summary.trainer),
    sa: n(directory.summary.sales),
  });

  function handleSelectSuggestion(result: FaviconSearchResult) {
    const hit = effectiveHits.find((item) => item.userId === result.id);
    if (!hit) return;
    setSearch(hit.name);
    const onCurrentPage = directory.rows.some((r) => r.userId === hit.userId);
    if (onCurrentPage) {
      setSelectedUserId(hit.userId);
      requestAnimationFrame(() => {
        const rowEl = document.querySelector<HTMLElement>(
          `[data-team-user-id="${CSS.escape(hit.userId)}"]`,
        );
        rowEl?.scrollIntoView({ block: 'nearest' });
      });
      return;
    }
    pendingSelect.current = hit.userId;
    go({ q: hit.email ?? hit.name, page: 1 });
  }

  return (
    <main className="po-dir po-tm-dir" dir={dir} data-team-page="">
      <ThemeStyle />
      <PageHeader icon={<Users />} title={t.people} subtitle={summary} />

      <div className="po-dir-toolbar" aria-busy={pending}>
        <div className="po-dir-search-box" role="search">
          <FaviconSearch
            dir={dir}
            value={search}
            disabled={!directory.searchAvailable}
            onValueChange={(next) => {
              setSearch(next);
              if (!next.trim()) {
                searchSeq.current += 1;
                setSearchHits([]);
                setSearchLoading(false);
              }
            }}
            onSelect={handleSelectSuggestion}
            onSubmit={(nextQ) => {
              if (!directory.searchAvailable) return;
              go({ q: nextQ, page: 1 });
            }}
            onClear={() => {
              searchSeq.current += 1;
              setSearchHits([]);
              setSearchLoading(false);
              if (query.q) go({ q: '', page: 1 });
            }}
            results={searchResults}
            loading={
              Boolean(search.trim()) &&
              !preview &&
              directory.searchAvailable &&
              searchLoading
            }
            ariaLabel={t.tmSearch}
            placeholder={t.tmSearch}
            clearLabel={t.tmClearSearch}
            groupLabel={t.people}
            emptyMessage={t.tmEmpty}
            loadingMessage={t.loading}
          />
        </div>

        <AdaptiveSegments<TeamRoleFilter>
          aria-label={t.tmRoleFilter}
          value={query.role}
          onValueChange={(role) => go({ role, page: 1 })}
          segments={[
            { value: 'all', label: t.tmAll },
            { value: 'workspace_owner', label: t.tmOwners },
            { value: 'trainer', label: t.tmTrainers },
            { value: 'sales', label: t.tmSalesTab },
          ]}
        />

        <div className="po-tm-toolbar-cta">
          <CreateStaff locale={locale} previewWorkspaces={previewWorkspaces} />
        </div>
      </div>

      {!directory.searchAvailable ? (
        <p className="po-dir-note" role="note">
          {t.tmSearchWaiting}
        </p>
      ) : null}

      {query.workspace ? (
        <div className="po-tm-filter">
          <span className="text-subheadline text-label">
            {fill(t.tmInWorkspace, { name: directory.workspaceName ?? '—' })}
          </span>
          <Link
            href={href({ workspace: null, page: 1 })}
            className="po-tm-filter-clear"
            aria-label={t.tmClearWorkspace}
          >
            <X size={14} aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      <section className="po-tm-surface" aria-label={t.people}>
        <div className="po-dir-listhead" role="status">
          <span>{roleFilterLabels[query.role]}</span>
          <span className="tabular-nums">
            {fill(t.tmTotalPeople, { n: integer(directory.total, locale) })}
          </span>
        </div>

        {directory.rows.length === 0 ? (
          <div className="po-dir-empty">
            <p className="m-0 text-body text-label">
              {filtered ? t.tmEmpty : t.tmEmptyAll}
            </p>
            {filtered ? (
              <Link href={pathname} className="po-link-btn">
                {t.tmClear}
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="po-tm-table-wrap">
            <div
              role="table"
              aria-label={t.people}
              className="po-tm-grid"
              data-loc={locale}
            >
              <div role="rowgroup">
                <div role="row" className="po-tm-row po-tm-head">
                  <div role="columnheader" className="po-tm-cell">
                    {t.tmColPerson}
                  </div>
                  <div role="columnheader" className="po-tm-cell">
                    {t.stRole}
                  </div>
                  <div role="columnheader" className="po-tm-cell">
                    {t.tmColWorkspaces}
                  </div>
                  <div role="columnheader" className="po-tm-cell po-tm-num">
                    {t.tmColClients}
                  </div>
                  <div
                    role="columnheader"
                    className="po-tm-cell po-tm-date-col"
                  >
                    {t.tmColJoined}
                  </div>
                </div>
              </div>
              <motion.div
                role="rowgroup"
                className="po-tm-body"
                variants={!reduced ? containerVariants : undefined}
                initial={!reduced ? 'hidden' : false}
                animate="visible"
              >
                {directory.rows.map((row) => (
                  <PersonRow
                    key={row.userId}
                    row={row}
                    href={person(row.userId)}
                    workspaceHref={(id) => href({ workspace: id, page: 1 })}
                    roleLabel={roleLabel(row.role)}
                    joined={dateFormat.format(new Date(row.createdAt))}
                    selected={selectedUserId === row.userId}
                    onSelect={() => setSelectedUserId(row.userId)}
                    reduced={reduced}
                  />
                ))}
              </motion.div>
            </div>
          </div>
        )}
      </section>

      {directory.pageCount > 1 ? (
        <div className="po-tm-footer" data-testid="team-pagination-footer">
          <span className="text-footnote text-label-secondary tabular-nums">
            {fill(t.wdPage, {
              page: integer(query.page, locale),
              pages: integer(directory.pageCount, locale),
            })}
          </span>
          <MorphingPageDots
            total={directory.pageCount}
            page={Math.max(0, query.page - 1)}
            onPageChange={(nextPage) => go({ page: nextPage + 1 })}
            label={t.wdPagination}
            previousLabel={tableCopy.pagination.previous}
            nextLabel={tableCopy.pagination.next}
            pageLabel={(n, total) =>
              fill(tableCopy.pagination.pageOf, {
                n: integer(n, locale),
                total: integer(total, locale),
              })
            }
            dir={dir}
            disabled={pending}
          />
        </div>
      ) : null}
    </main>
  );
}

function PersonRow({
  row,
  href,
  workspaceHref,
  roleLabel,
  joined,
  selected,
  onSelect,
  reduced,
}: {
  row: TeamPerson;
  href: string;
  workspaceHref: (id: string) => string;
  roleLabel: string;
  joined: string;
  selected: boolean;
  onSelect: () => void;
  reduced: boolean;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const active = row.memberships.filter((m) => m.active);
  const former = row.memberships.length - active.length;
  return (
    <motion.div
      role="row"
      className="po-tm-row po-tm-data-row"
      data-team-user-id={row.userId}
      data-selected={selected ? 'true' : undefined}
      variants={!reduced ? rowVariants : undefined}
      onPointerDown={onSelect}
    >
      <div role="rowheader" className="po-tm-cell po-tm-person-cell">
        <Link href={href} className="po-tm-row-link">
          <span
            className="po-tm-avatar"
            data-role={row.role}
            aria-hidden="true"
          >
            {initials(row.name)}
          </span>
          <span className="po-tm-person-copy">
            <span className="po-tm-person-name">
              <bdi>{row.name}</bdi>
            </span>
            {row.email ? (
              <span className="po-tm-person-email">
                <bdi dir="ltr">{row.email}</bdi>
              </span>
            ) : null}
          </span>
        </Link>
      </div>
      <div role="cell" className="po-tm-cell po-tm-role-cell">
        <span className="po-tm-role-badge" data-role={row.role}>
          {roleLabel}
        </span>
      </div>
      <div role="cell" className="po-tm-cell po-tm-ws-cell">
        <div className="po-tm-ws-wrap">
          {active.length === 0 ? (
            <span className="po-wd-muted">{t.tmNoWorkspace}</span>
          ) : (
            <ul className="po-tm-chips">
              {active.slice(0, VISIBLE_CHIPS).map((m) => (
                <li key={m.workspaceId}>
                  <Link
                    href={workspaceHref(m.workspaceId)}
                    className="po-tm-chip"
                  >
                    <bdi>{m.workspaceName}</bdi>
                  </Link>
                </li>
              ))}
              {active.length > VISIBLE_CHIPS ? (
                <li className="po-tm-more">
                  <bdi>
                    {fill(t.tmMore, {
                      n: integer(active.length - VISIBLE_CHIPS, locale),
                    })}
                  </bdi>
                </li>
              ) : null}
            </ul>
          )}
          {former > 0 ? (
            <span className="po-tm-former">
              <bdi>{fill(t.tmFormer, { n: integer(former, locale) })}</bdi>
            </span>
          ) : null}
        </div>
      </div>
      <div role="cell" className="po-tm-cell po-tm-num po-tm-clients-cell">
        {row.activeClients === null ? (
          <span className="po-wd-muted" aria-hidden="true">
            —
          </span>
        ) : (
          <span className="tabular-nums">
            <bdi>{integer(row.activeClients, locale)}</bdi>
          </span>
        )}
      </div>
      <div role="cell" className="po-tm-cell po-tm-date-col po-tm-joined-cell">
        <time className="po-tm-joined tabular-nums" dateTime={row.createdAt}>
          <bdi>{joined}</bdi>
        </time>
      </div>
    </motion.div>
  );
}
