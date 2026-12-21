'use client';

/*
 * Platform clients directory (P8-1, PO-BG-09). Reuses the WO Clients table visual language,
 * SearchTokens (C08), NestedMenu (C05), ColumnsControl (C07), MorphingPageDots, and ct-* tokens
 * adapted to the Platform Owner's platform-wide scope and po_platform_client_directory RPC.
 */
import { ListFilter, Users, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { Tooltip } from 'radix-ui';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  clientsTableCopy,
  fill,
} from '../../../lib/client-directory/table-copy';
import {
  STATUS_TONE,
  statusKey,
} from '../../../lib/client-directory/table-model';
import { numberingLocale } from '../../../lib/i18n/format';
import {
  fill as poFill,
  poCopy,
  type PoCopy,
} from '../../../lib/platform-owner/copy';
import { searchPlatformClientsAction } from '../../../lib/platform-owner/platform-reads.actions';
import type { PlatformClientDirectory } from '../../../lib/platform-owner/platform-reads.server';
import { ColumnsControl } from '../../clients-table/ColumnsControl';
import NestedMenu, {
  type NestedMenuItem,
} from '../../clients-table/NestedMenu';
import { SearchTokens } from '../../clients-table/SearchTokens';
import '../../clients-table/clients-table.css';
import { PageHeader } from '../../ds/PageHeader';
import { ThemeStyle } from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';
import MorphingPageDots from '../../ui/MorphingPageDots';
import { initials } from '../team/TeamDirectory';
import './platform-clients.css';

type Row = PlatformClientDirectory['items'][number];
type Cursor = PlatformClientDirectory['next_cursor'];
type PlatformColId = 'client' | 'workspace' | 'trainer' | 'status';
type WorkspaceOption = { id: string; name: string };

const PAGE = 25;
const DEBOUNCE_MS = 200;
const MAX_PROBE_PAGES = 10;
const PLATFORM_COLS: readonly PlatformColId[] = [
  'client',
  'workspace',
  'trainer',
  'status',
];
const DEFAULT_VISIBLE: Record<PlatformColId, boolean> = {
  client: true,
  workspace: true,
  trainer: true,
  status: true,
};
const COL_TRACK: Record<PlatformColId, string> = {
  client: 'minmax(280px, 1.45fr)',
  workspace: 'minmax(180px, 0.9fr)',
  trainer: 'minmax(170px, 0.9fr)',
  status: 'minmax(150px, 0.75fr)',
};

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

function statusLabel(status: string, t: PoCopy): string {
  switch (status) {
    case 'active':
      return t.ccActive;
    case 'expiring':
      return t.pcExpiring;
    case 'frozen':
      return t.ccFrozen;
    case 'expired':
      return t.ccExpired;
    case 'awaiting_activation':
      return t.ccAwaiting;
    case 'pending_approval':
      return t.pcPending;
    default:
      return status;
  }
}

export function PlatformClients({
  initial,
  workspaces = [],
}: {
  initial: PlatformClientDirectory | null;
  workspaces?: WorkspaceOption[];
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const tableCopy = useMemo(() => clientsTableCopy(locale), [locale]);
  const reduced = useReducedMotion() === true;

  const [tokens, setTokens] = useState<string[]>([]);
  const [workspaceFilter, setWorkspaceFilter] = useState<string | null>(null);
  const [unassigned, setUnassigned] = useState(false);
  const [visibleCols, setVisibleCols] =
    useState<Record<PlatformColId, boolean>>(DEFAULT_VISIBLE);

  const [rows, setRows] = useState<Row[]>(initial?.items ?? []);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCursors, setPageCursors] = useState<(Cursor | null)[]>(() =>
    initial?.next_cursor ? [null, initial.next_cursor] : [null],
  );
  const [pageCounts, setPageCounts] = useState<number[]>(() => [
    initial?.items.length ?? 0,
  ]);
  const [hasMoreBeyond, setHasMoreBeyond] = useState<boolean>(
    Boolean(initial?.next_cursor),
  );
  const [failed, setFailed] = useState(initial === null);
  const [loading, setLoading] = useState(false);

  const seq = useRef(0);
  const pageSeq = useRef(0);
  const first = useRef(true);

  const fmt = useMemo(
    () =>
      new Intl.NumberFormat(numberingLocale(locale), { useGrouping: false })
        .format,
    [locale],
  );

  const searchTerm = useMemo(() => tokens.join(' ').trim(), [tokens]);

  const buildRequest = useCallback(
    (cursor: Cursor) => ({
      search: searchTerm.length ? searchTerm.slice(0, 100) : undefined,
      workspaceId: workspaceFilter ?? undefined,
      unassigned,
      limit: PAGE,
      cursor,
    }),
    [searchTerm, unassigned, workspaceFilter],
  );

  const discoverPages = useCallback(
    async (
      querySeq: number,
      startCursor: Cursor,
      baseCursors: (Cursor | null)[],
      baseCounts: number[],
    ) => {
      let next: Cursor = startCursor;
      const cursors = [...baseCursors];
      const counts = [...baseCounts];
      while (next && cursors.length <= MAX_PROBE_PAGES) {
        try {
          const res = await searchPlatformClientsAction(buildRequest(next));
          if (querySeq !== seq.current) return;
          if (res.status !== 'ok') return;
          counts[cursors.length - 1] = res.data.items.length;
          next = res.data.next_cursor;
          if (next) cursors.push(next);
        } catch {
          return;
        }
      }
      if (querySeq !== seq.current) return;
      setPageCursors(cursors);
      setPageCounts(counts);
      setHasMoreBeyond(Boolean(next));
    },
    [buildRequest],
  );

  useEffect(() => {
    if (!initial?.next_cursor) return;
    void discoverPages(
      seq.current,
      initial.next_cursor,
      [null, initial.next_cursor],
      [initial.items.length],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- probe initial cursor once on mount.
  }, []);

  const loadFirst = useCallback(async () => {
    const queryMine = ++seq.current;
    const pageMine = ++pageSeq.current;
    setLoading(true);
    try {
      const res = await searchPlatformClientsAction(buildRequest(null));
      if (queryMine !== seq.current || pageMine !== pageSeq.current) return;
      setLoading(false);
      if (res.status !== 'ok') {
        setFailed(true);
        return;
      }
      setFailed(false);
      setRows(res.data.items);
      setPageIndex(0);
      const initialCursors: (Cursor | null)[] = res.data.next_cursor
        ? [null, res.data.next_cursor]
        : [null];
      const initialCounts = [res.data.items.length];
      setPageCursors(initialCursors);
      setPageCounts(initialCounts);
      setHasMoreBeyond(Boolean(res.data.next_cursor));
      if (res.data.next_cursor) {
        void discoverPages(
          queryMine,
          res.data.next_cursor,
          initialCursors,
          initialCounts,
        );
      }
    } catch {
      if (queryMine !== seq.current) return;
      setLoading(false);
      setFailed(true);
    }
  }, [buildRequest, discoverPages]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = window.setTimeout(() => void loadFirst(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [loadFirst]);

  const goToPage = useCallback(
    async (targetIndex: number) => {
      if (loading || targetIndex === pageIndex) return;
      if (targetIndex < 0 || targetIndex >= pageCursors.length) return;
      const targetCursor = pageCursors[targetIndex] ?? null;
      const queryMine = seq.current;
      const pageMine = ++pageSeq.current;
      setLoading(true);
      try {
        const res = await searchPlatformClientsAction(
          buildRequest(targetCursor),
        );
        if (queryMine !== seq.current || pageMine !== pageSeq.current) return;
        setLoading(false);
        if (res.status !== 'ok') {
          setFailed(true);
          return;
        }
        setFailed(false);
        setRows(res.data.items);
        setPageIndex(targetIndex);
        setPageCounts((prev) => {
          const next = [...prev];
          next[targetIndex] = res.data.items.length;
          return next;
        });
        if (res.data.next_cursor && targetIndex + 1 === pageCursors.length) {
          const updatedCursors = [...pageCursors, res.data.next_cursor];
          setPageCursors(updatedCursors);
          void discoverPages(
            queryMine,
            res.data.next_cursor,
            updatedCursors,
            pageCounts,
          );
        }
      } catch {
        if (queryMine !== seq.current) return;
        setLoading(false);
        setFailed(true);
      }
    },
    [buildRequest, discoverPages, loading, pageCounts, pageCursors, pageIndex],
  );

  const loadMorePage = useCallback(async () => {
    const nextIdx = pageIndex + 1;
    if (nextIdx < pageCursors.length) {
      await goToPage(nextIdx);
    }
  }, [goToPage, pageCursors.length, pageIndex]);

  const activeFilterCount = (workspaceFilter ? 1 : 0) + (unassigned ? 1 : 0);
  const filtered = activeFilterCount > 0 || tokens.length > 0;

  const clearFilters = useCallback(() => {
    setWorkspaceFilter(null);
    setUnassigned(false);
  }, []);

  const clearAll = useCallback(() => {
    setTokens([]);
    clearFilters();
  }, [clearFilters]);

  const colLabels: Record<PlatformColId, string> = useMemo(
    () => ({
      client: t.pcColClient,
      workspace: t.pcColWorkspace,
      trainer: t.pcColTrainer,
      status: t.pcColStatus,
    }),
    [t.pcColClient, t.pcColStatus, t.pcColTrainer, t.pcColWorkspace],
  );

  const activeCols = useMemo(
    () => PLATFORM_COLS.filter((id) => id === 'client' || visibleCols[id]),
    [visibleCols],
  );
  const isDefaultCols = useMemo(
    () => PLATFORM_COLS.every((id) => visibleCols[id]),
    [visibleCols],
  );
  const gridCols = useMemo(
    () => activeCols.map((id) => COL_TRACK[id]).join(' '),
    [activeCols],
  );

  const menuItems = useMemo<NestedMenuItem[]>(() => {
    const root: NestedMenuItem[] = [
      {
        id: 'workspace',
        label: t.pcColWorkspace,
        items: workspaces.length
          ? workspaces.map((ws) => ({
              id: `workspace:${ws.id}`,
              label: ws.name,
              checked: workspaceFilter === ws.id,
              keepOpen: true,
            }))
          : [
              {
                id: 'empty-ws',
                label: tableCopy.toolbar.nothingHere,
                disabled: true,
              },
            ],
      },
      {
        id: 'trainer',
        label: t.pcColTrainer,
        items: [
          {
            id: 'trainer:unassigned',
            label: t.pcUnassigned,
            checked: unassigned,
            keepOpen: true,
          },
        ],
      },
    ];
    if (activeFilterCount > 0) {
      root.push({
        id: 'clear',
        label: tableCopy.toolbar.clearFilters,
        danger: true,
      });
    }
    return root;
  }, [
    activeFilterCount,
    t.pcColTrainer,
    t.pcColWorkspace,
    t.pcUnassigned,
    tableCopy.toolbar.clearFilters,
    tableCopy.toolbar.nothingHere,
    unassigned,
    workspaceFilter,
    workspaces,
  ]);

  const workspaceChipLabel =
    workspaces.find((w) => w.id === workspaceFilter)?.name ??
    rows.find((r) => r.workspace_id === workspaceFilter)?.workspace_name ??
    workspaceFilter ??
    '';

  const rangeStart = pageIndex * PAGE + (rows.length > 0 ? 1 : 0);
  const rangeEnd = pageIndex * PAGE + rows.length;
  const knownTotal = pageCounts.reduce((acc, n) => acc + n, 0);
  const displayTotal = Math.max(knownTotal, rangeEnd);
  const totalPages = pageCursors.length;
  const hasNextCursor = pageIndex + 1 < pageCursors.length || hasMoreBeyond;

  const clientHref = (row: Row) =>
    `/clients/${encodeURIComponent(row.client_id)}?workspace=${encodeURIComponent(row.workspace_id)}`;
  const workspaceHref = (row: Row) =>
    `/clients?workspace=${encodeURIComponent(row.workspace_id)}`;

  return (
    <Tooltip.Provider delayDuration={200} skipDelayDuration={300}>
      <main
        className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
        dir={dir}
        data-platform-clients=""
      >
        <ThemeStyle />
        <PageHeader icon={<Users />} title={t.clients} subtitle={t.pcLead} />

        <div
          className="ct-toolbar po-pc-toolbar"
          role="group"
          aria-label={tableCopy.toolbar.label}
        >
          <div className="ct-toolbar-row">
            <div className="ct-toolbar-search">
              <SearchTokens
                tokens={tokens}
                onTokensChange={setTokens}
                copy={tableCopy}
                dir={dir}
              />
            </div>
            <div className="ct-toolbar-actions">
              <NestedMenu
                items={menuItems}
                rootTitle={tableCopy.toolbar.filterTitle}
                triggerLabel={tableCopy.toolbar.filter}
                triggerIcon={<ListFilter size={16} aria-hidden="true" />}
                triggerBadge={
                  activeFilterCount > 0 ? (
                    <span
                      className="ct-count"
                      data-testid="filter-count"
                      aria-label={fill(tableCopy.toolbar.filterActive, {
                        n: fmt(activeFilterCount),
                      })}
                    >
                      {fmt(activeFilterCount)}
                    </span>
                  ) : null
                }
                align="start"
                dir={dir}
                backLabel={tableCopy.toolbar.back}
                emptyLabel={tableCopy.toolbar.nothingHere}
                onSelect={(item) => {
                  if (item.id === 'clear') return clearFilters();
                  if (item.id === 'trainer:unassigned') {
                    setUnassigned((prev) => !prev);
                    return;
                  }
                  if (String(item.id).startsWith('workspace:')) {
                    const id = String(item.id).slice('workspace:'.length);
                    setWorkspaceFilter((prev) => (prev === id ? null : id));
                  }
                }}
              />
              <ColumnsControl<PlatformColId>
                columns={PLATFORM_COLS}
                isVisible={(id) => visibleCols[id]}
                onToggle={(id, visible) =>
                  setVisibleCols((prev) => ({ ...prev, [id]: visible }))
                }
                onReset={() => setVisibleCols(DEFAULT_VISIBLE)}
                resetDisabled={isDefaultCols}
                copy={tableCopy}
                dir={dir}
                pinnedColumn="client"
                columnLabels={colLabels}
              />
            </div>
          </div>

          {activeFilterCount > 0 ? (
            <div
              className="ct-chips"
              role="group"
              aria-label={tableCopy.toolbar.filterChips}
            >
              {workspaceFilter ? (
                <span className="ct-chip" data-category="workspace">
                  <span className="ct-chip-cat">{t.pcColWorkspace}</span>
                  <span className="ct-chip-value">{workspaceChipLabel}</span>
                  <button
                    type="button"
                    className="ct-chip-x"
                    aria-label={fill(tableCopy.toolbar.removeFilter, {
                      label: workspaceChipLabel,
                    })}
                    onClick={() => setWorkspaceFilter(null)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              ) : null}
              {unassigned ? (
                <span className="ct-chip" data-category="trainer">
                  <span className="ct-chip-cat">{t.pcColTrainer}</span>
                  <span className="ct-chip-value">{t.pcUnassigned}</span>
                  <button
                    type="button"
                    className="ct-chip-x"
                    aria-label={fill(tableCopy.toolbar.removeFilter, {
                      label: t.pcUnassigned,
                    })}
                    onClick={() => setUnassigned(false)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              ) : null}
              <button
                type="button"
                className="ct-chip-clear"
                onClick={clearFilters}
              >
                {tableCopy.toolbar.clearFilters}
              </button>
            </div>
          ) : null}
        </div>

        <div className="ct-scroll po-pc-scroll">
          <div
            role="table"
            aria-label={t.clients}
            aria-busy={loading || undefined}
            className="ct-table po-pc-ct-table"
            data-loc={locale}
            dir={dir}
            style={
              {
                '--ct-cols': gridCols,
                '--ct-min': `${Math.max(580, activeCols.length * 180)}px`,
                '--ct-gap': '16px',
              } as CSSProperties
            }
          >
            <div role="rowgroup">
              <div role="row" className="ct-row ct-head">
                {activeCols.map((colId) => (
                  <div
                    key={colId}
                    role="columnheader"
                    className={`ct-cell ct-hcell${colId === 'client' ? ' ct-cell-client' : ''}`}
                  >
                    <span className="ct-hlabel">{colLabels[colId]}</span>
                  </div>
                ))}
              </div>
            </div>

            <motion.div
              role="rowgroup"
              className="ct-body"
              variants={!reduced ? containerVariants : undefined}
              initial={!reduced ? 'hidden' : false}
              animate="visible"
            >
              {loading
                ? Array.from({ length: 8 }).map((_, idx) => (
                    <div className="ct-rowwrap" key={`skel-${idx}`}>
                      <div className="ct-row" aria-hidden="true">
                        {activeCols.map((colId) => (
                          <div
                            key={colId}
                            className={`ct-cell${colId === 'client' ? ' ct-cell-client' : ''}`}
                          >
                            <span className="ct-skel block h-4 w-32 max-w-full rounded-[var(--radius-xs)]" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                : failed
                  ? null
                  : rows.map((row) => {
                      const clientName = row.name ?? t.pcNoName;
                      const isLongName = clientName.length > 36;
                      const nameNode = (
                        <Link
                          href={clientHref(row)}
                          className="po-pc-client-link"
                        >
                          <span className="po-pc-avatar" aria-hidden="true">
                            {initials(clientName)}
                          </span>
                          <span className="po-pc-client-name">
                            <bdi>{clientName}</bdi>
                          </span>
                        </Link>
                      );
                      return (
                        <motion.div
                          key={`${row.workspace_id}:${row.client_id}`}
                          className="ct-rowwrap"
                          variants={!reduced ? rowVariants : undefined}
                        >
                          <div role="row" className="ct-row">
                            <div
                              role="rowheader"
                              className="ct-cell ct-cell-client"
                            >
                              {isLongName ? (
                                <Tooltip.Root>
                                  <Tooltip.Trigger asChild>
                                    {nameNode}
                                  </Tooltip.Trigger>
                                  <Tooltip.Portal>
                                    <Tooltip.Content
                                      side="top"
                                      align="start"
                                      sideOffset={6}
                                      collisionPadding={12}
                                      className="ct-tooltip"
                                    >
                                      <span className="ct-tooltip-title">
                                        <bdi>{clientName}</bdi>
                                      </span>
                                    </Tooltip.Content>
                                  </Tooltip.Portal>
                                </Tooltip.Root>
                              ) : (
                                nameNode
                              )}
                            </div>

                            {visibleCols.workspace ? (
                              <div role="cell" className="ct-cell">
                                <Link
                                  href={workspaceHref(row)}
                                  className="po-pc-ws-chip"
                                >
                                  <bdi>{row.workspace_name}</bdi>
                                </Link>
                              </div>
                            ) : null}

                            {visibleCols.trainer ? (
                              <div role="cell" className="ct-cell">
                                {row.trainer_name ? (
                                  <span className="truncate text-subheadline text-label">
                                    <bdi>{row.trainer_name}</bdi>
                                  </span>
                                ) : (
                                  <span className="text-subheadline text-label-secondary">
                                    {t.pcNoTrainer}
                                  </span>
                                )}
                              </div>
                            ) : null}

                            {visibleCols.status ? (
                              <div role="cell" className="ct-cell">
                                <span
                                  className="ct-pill po-pc-pill"
                                  data-tone={STATUS_TONE[statusKey(row.status)]}
                                >
                                  {statusLabel(row.status, t)}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </motion.div>
                      );
                    })}
            </motion.div>
          </div>

          {failed ? (
            <div className="ct-state" role="alert">
              <p className="ct-state-title">{t.pcError}</p>
              <button
                type="button"
                className="ct-more"
                onClick={() => void loadFirst()}
              >
                {t.pcRetry}
              </button>
            </div>
          ) : rows.length === 0 && !loading ? (
            <div className="ct-state" role="status">
              <p className="ct-state-title">{t.pcEmpty}</p>
              {filtered ? (
                <button type="button" className="ct-more" onClick={clearAll}>
                  {tableCopy.toolbar.clearFilters}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="ct-footer" data-testid="table-footer">
          <span className="ct-footer-meta ct-num" aria-live="polite">
            {loading
              ? t.pcLoading
              : failed || rows.length === 0
                ? ''
                : fill(
                    hasMoreBeyond
                      ? tableCopy.pagination.rangeMore
                      : tableCopy.pagination.rangeOf,
                    {
                      start: fmt(rangeStart),
                      end: fmt(rangeEnd),
                      total: fmt(displayTotal),
                    },
                  )}
          </span>
          <div className="flex items-center gap-2">
            {!failed && totalPages > 1 ? (
              <MorphingPageDots
                total={totalPages}
                page={pageIndex}
                onPageChange={(nextPage) => void goToPage(nextPage)}
                label={tableCopy.pagination.navLabel}
                previousLabel={tableCopy.pagination.previous}
                nextLabel={tableCopy.pagination.next}
                pageLabel={(n, total) =>
                  poFill(tableCopy.pagination.pageOf, {
                    n: fmt(n),
                    total: fmt(total),
                  })
                }
                dir={dir}
                disabled={loading}
              />
            ) : null}
            {!failed && hasNextCursor ? (
              <button
                type="button"
                className="ct-more"
                disabled={loading}
                onClick={() => void loadMorePage()}
              >
                {loading ? t.pcLoading : t.pcMore}
              </button>
            ) : null}
          </div>
        </div>
      </main>
    </Tooltip.Provider>
  );
}
