'use client';

/*
 * S91 P04 Clients table engine (CT-ENG-1). Visual identity + row/enter motion = C01 (isaiahbjork leads-data-table,
 * components/vendor/isaiahbjork__leads-data-table commit-a). ONE engine owns: query (search tokens C08, filters C05, sort),
 * rows + cursor paging, selection (preserved across search / filter / sort / paging), column layout (C06 drag-reorder +
 * resize, C07 visibility + Reset Layout, persisted per user) and the toolbar. Seams: `rowAction` (hover/focus pill slot,
 * CT-ACT-1) and the selection state, both filled by sub-task (c).
 * Delta tables: components/vendor/<slug>/DELTA-P04.md.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Tooltip } from 'radix-ui';
import { ChevronDown, GripVertical, Upload } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import type {
  ClientDirectoryRow,
  DirectorySort,
  SortDirection,
} from '../../lib/client-directory/directory-v2';
import {
  EXPIRY_TONE,
  STATUS_TONE,
  URGENCY_TONE,
  displayName,
  durationParts,
  durationUnits,
  expiryState,
  nextSort,
  packageTone,
  statusKey,
  urgencyDetail,
  type ExpiryState,
} from '../../lib/client-directory/table-model';
import {
  clientsTableCopy,
  countUnit,
  fill,
  formatSpan,
  type ClientsTableCopy,
} from '../../lib/client-directory/table-copy';
import { numberingLocale } from '../../lib/i18n/format';
import { formatCalendarDate, formatPublishedAt } from '../client-portal/format';
import {
  loadClientFilterOptionsAction,
  loadClientTrainerFacetsAction,
  loadClientsDirectoryAction,
  reassignClientTrainerAction,
} from '../../app/(app)/clients/actions';
import {
  clientsActionsCopy,
  type ClientsActionsCopy,
} from '../../lib/client-directory/table-actions-copy';
import {
  CLIENTS_PAGE_SIZE,
  clientPageRange,
  type ClientsColumnId,
} from '../../lib/client-directory/table-columns';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  removeFilter,
  selectAllState,
  toRequestFilters,
  toggleAllVisible,
  toggleFilter,
  toggleSelected,
  type FilterCategory,
  type FilterState,
} from '../../lib/client-directory/table-filters';
import {
  COLUMN_IDS,
  GRID_GAP,
  PINNED_COLUMN,
  gridTemplate,
  tableMinWidth,
  type ClientTablePreferencesShape,
} from '../../lib/client-directory/table-layout';
import type {
  PackageFilterGroup,
  TrainerFilterOption,
} from '../../lib/client-directory/filter-options';
import { ClientsToolbar } from './ClientsToolbar';
import { RowActions } from './RowActions';
import { SelectionBar } from './SelectionBar';
import { ExportStatus } from './ExportStatus';
import { CsvImportDialog } from './CsvImportDialog';
import { TrainerReassign } from './TrainerReassign';
import { useClientExport } from './use-client-export';
import MorphingPageDots from '../ui/MorphingPageDots';
import { ClientsEmptyState } from './ClientsEmptyState';
import { RowCheckbox } from './RowCheckbox';
import { useColumnLayout } from './use-column-layout';
import { ExpiryTooltip, Sparkline } from './ExpiryTooltip';
import { Flip, useFlip } from './Flip';
import {
  clientsTrainerViewCopy,
  type ClientsTrainerViewCopy,
} from '../../lib/client-directory/table-trainer-copy';
import './clients-table.css';

type Sort = { field: DirectorySort; direction: SortDirection };

export type ClientsTableProps = {
  /** Deep link (Team Overview): `rows` were already loaded with this trainer filter. */
  initialTrainerId?: string | null;
  rows: ClientDirectoryRow[];
  nextCursor: string | null;
  locale: Locale;
  workspaceId: string | null;
  /** Platform Owner cross-workspace mode: shows Workspace column + filter, hides single-workspace add/import. */
  platformMode?: boolean;
  /** Workspace options for All Workspaces filtering. */
  workspaces?: { id: string; name: string }[];
  sort: Sort;
  /** Per-user saved layout (null = defaults). */
  initialPreferences?: ClientTablePreferencesShape | null;
  /** Package / trainer facets for the Filter menu (null while unavailable). */
  filterOptions?: {
    packages: PackageFilterGroup[];
    trainers: TrainerFilterOption[];
  } | null;
  /** S92 BE-07: trainer facets loaded server-side (null/unavailable falls back to client action). */
  initialTrainerFacets?:
    | {
        status: 'ok';
        trainers: TrainerFilterOption[];
        unassignedCount: number;
      }
    | { status: 'unavailable' }
    | null;
  /** Authorised to add / import clients (approve_registration). */
  canAdd?: boolean;
  /** C03: trainer reassignment, authorised PO role only (CT-TRN-2). WO gets the read-only name. */
  canReassignTrainer?: boolean;
  /**
   * TP-PO-1 R1: Trainer Portal mode. The same table, with no other trainers' identities: the
   * Trainer column/filter become "Coach"/"Assignment" (self only), a My clients scope, and a
   * marker on the trainer's own rows. Absent = staff (WO/PO) mode, unchanged.
   */
  viewer?: { role: 'trainer'; userId: string } | null;
  /** Trainer mode: `rows` were loaded with the My clients scope applied. */
  initialMine?: boolean;
  /** Synthetic tour sample. Suppresses server actions, preference writes, and row navigation. */
  preview?: boolean;
};

/** TP-PO-1 R1: is this row assigned to the viewing trainer (directory v2 `isAssignedToMe`). */
function rowIsMine(row: ClientDirectoryRow): boolean {
  return (row as { isAssignedToMe?: boolean | null }).isAssignedToMe === true;
}

type TrainerMarker = { copy: ClientsTrainerViewCopy; mineScope: boolean };

/* ---------- formatting ---------- */

const MONTH_DATE = (locale: Locale) =>
  new Intl.DateTimeFormat(numberingLocale(locale), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  });

function dateOnly(value: string | null, locale: Locale): string {
  if (!value) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value))
    return formatCalendarDate(value, locale);
  return formatPublishedAt(value, locale);
}

function expiryCard(
  row: ClientDirectoryRow,
  state: ExpiryState,
  copy: ClientsTableCopy,
  locale: Locale,
) {
  const card = copy.tooltip[state];
  const expiryDate = dateOnly(row.effectiveExpiry, locale);
  const values: Record<string, string | number> = {
    remaining_days: Math.floor((row.remainingSeconds ?? 0) / 86_400),
    remaining_time: formatSpan(
      durationUnits(row.remainingSeconds ?? 0),
      copy,
      locale,
    ),
    elapsed_time: formatSpan(
      durationUnits(row.elapsedSeconds ?? 0),
      copy,
      locale,
    ),
    expiry_date: expiryDate,
    resumption_date: dateOnly(row.resumptionDate, locale),
  };
  return { title: card.title, body: fill(card.body, values) };
}

function urgencySentence(
  row: ClientDirectoryRow,
  copy: ClientsTableCopy,
  locale: Locale,
): string {
  if (
    row.pendingActivation ||
    statusKey(row.lifecycleState) === 'awaitingActivation'
  )
    return copy.urgencyPendingSentence;
  const detail = urgencyDetail(row);
  if (detail.kind === null) return copy.urgencyNone;
  const abs = Math.abs(detail.value);
  const time = countUnit(
    abs,
    detail.unit === 'day' ? copy.units.day : copy.units.hour,
    locale,
  );
  const template =
    detail.kind === 'plan'
      ? detail.overdue
        ? copy.urgencyPlanOverdue
        : copy.urgencyPlanDue
      : detail.overdue
        ? copy.urgencyReviewOverdue
        : copy.urgencyReviewDue;
  return fill(template, { time });
}

/* ---------- cells ---------- */

function ClientCell({
  row,
  copy,
  preview,
  rowFocused,
  selected,
  onToggleSelected,
  showWorkspaceSubtext = false,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  preview: boolean;
  rowFocused: boolean;
  selected: boolean;
  onToggleSelected: () => void;
  showWorkspaceSubtext?: boolean;
}) {
  const flip = useFlip(rowFocused);
  const name = displayName(row);
  const username = row.platformUsername;
  const telegram = row.telegramUsername;
  return (
    <div
      role="cell"
      data-col="client"
      className="ct-cell ct-cell-client"
      {...flip.bind}
    >
      <span className="ct-select">
        <RowCheckbox
          checked={selected}
          onChange={onToggleSelected}
          label={fill(copy.grid.selectRow, { name })}
        />
      </span>
      <div className="ct-client">
        {username ? (
          <button
            type="button"
            className="ct-username"
            aria-pressed={flip.pinned}
            onClick={(event) => {
              // detail 0 = keyboard (Enter/Space) or AT activation; pointer keeps hover / tap behaviour.
              if (event.detail === 0) flip.toggle();
              else flip.tap();
            }}
          >
            <Flip
              active={flip.active}
              front={<span dir="ltr">{username}</span>}
              back={
                telegram ? (
                  <span dir="ltr">@{telegram.replace(/^@/, '')}</span>
                ) : (
                  <span className="ct-muted">{copy.noTelegram}</span>
                )
              }
            />
            <span className="sr-only">
              {fill(copy.platformLabel, { name: username })}.{' '}
              {telegram
                ? fill(copy.telegramLabel, { name: telegram.replace(/^@/, '') })
                : copy.noTelegram}
            </span>
          </button>
        ) : null}
        {preview ? (
          <span className="ct-name" title={name}>
            <bdi>{name}</bdi>
          </span>
        ) : (
          <Link
            className="ct-name"
            href={`/clients/${row.clientId}`}
            title={name}
          >
            <bdi>{name}</bdi>
          </Link>
        )}
        {showWorkspaceSubtext && row.workspaceName ? (
          preview || !row.workspaceId ? (
            <span className="ct-client-ws" title={row.workspaceName}>
              <bdi>{row.workspaceName}</bdi>
            </span>
          ) : (
            <Link
              className="ct-client-ws"
              href={`/clients?workspace=${row.workspaceId}`}
              title={row.workspaceName}
            >
              <bdi>{row.workspaceName}</bdi>
            </Link>
          )
        ) : null}
      </div>
    </div>
  );
}

function WorkspaceCell({
  row,
  preview,
}: {
  row: ClientDirectoryRow;
  preview: boolean;
}) {
  const label = row.workspaceName?.trim();
  if (!label)
    return (
      <div role="cell" data-col="workspace" className="ct-cell">
        <span className="ct-muted">—</span>
      </div>
    );
  return (
    <div role="cell" data-col="workspace" className="ct-cell">
      {preview || !row.workspaceId ? (
        <span className="ct-ws-pill" title={label}>
          <bdi>{label}</bdi>
        </span>
      ) : (
        <Link
          className="ct-ws-pill"
          href={`/clients?workspace=${row.workspaceId}`}
          title={label}
        >
          <bdi>{label}</bdi>
        </Link>
      )}
    </div>
  );
}

function StatusCell({
  row,
  copy,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
}) {
  const key = statusKey(row.lifecycleState);
  return (
    <div role="cell" data-col="status" className="ct-cell">
      <span className="ct-pill" data-tone={STATUS_TONE[key]}>
        {copy.status[key]}
      </span>
    </div>
  );
}

function PackageCell({
  row,
  copy,
  locale,
  rowFocused,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  locale: Locale;
  rowFocused: boolean;
}) {
  const flip = useFlip(rowFocused);
  const duration = durationParts(row.purchasedDuration);
  const durationText = duration
    ? countUnit(
        duration.value,
        duration.unit === 'month' ? copy.units.month : copy.units.day,
        locale,
      )
    : '—';
  return (
    <div
      role="cell"
      data-col="package"
      className="ct-cell"
      onClick={flip.tap}
      {...flip.bind}
    >
      {row.packageName ? (
        <>
          <span
            className="ct-pill"
            data-tone={packageTone(row.packageTierRank)}
          >
            <Flip
              active={flip.active}
              front={<span dir="auto">{row.packageName}</span>}
              back={<span className="ct-num">{durationText}</span>}
            />
          </span>
          <span className="sr-only">
            {row.packageName}, {durationText}
          </span>
        </>
      ) : (
        <span className="ct-muted ct-trainer">{copy.packageNone}</span>
      )}
    </div>
  );
}

type Reassign = {
  trainers: { id: string; name: string }[];
  copy: ClientsActionsCopy;
  dir: 'ltr' | 'rtl';
  onPick: (
    row: ClientDirectoryRow,
    trainer: { id: string; name: string },
  ) => Promise<boolean>;
};

function TrainerCell({
  row,
  copy,
  reassign,
  marker,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  reassign?: Reassign;
  marker?: TrainerMarker;
}) {
  if (marker)
    return (
      <div role="cell" data-col="trainer" className="ct-cell">
        {marker.mineScope || rowIsMine(row) ? (
          <span className="ct-mine">{marker.copy.you}</span>
        ) : (
          <span className="ct-trainer ct-muted" aria-label={marker.copy.notYou}>
            —
          </span>
        )}
      </div>
    );
  if (reassign)
    return (
      <div role="cell" data-col="trainer" className="ct-cell">
        <TrainerReassign
          clientName={displayName(row)}
          currentName={row.responsibleTrainerName}
          currentId={
            reassign.trainers.find(
              (trainer) => trainer.name === row.responsibleTrainerName,
            )?.id ?? null
          }
          trainers={reassign.trainers}
          copy={reassign.copy}
          unassignedLabel={copy.unassigned}
          dir={reassign.dir}
          onPick={(trainer) => reassign.onPick(row, trainer)}
        />
      </div>
    );
  return (
    <div role="cell" data-col="trainer" className="ct-cell">
      {row.responsibleTrainerName ? (
        <span className="ct-trainer" title={row.responsibleTrainerName}>
          <bdi>{row.responsibleTrainerName}</bdi>
        </span>
      ) : (
        <span className="ct-trainer ct-muted">{copy.unassigned}</span>
      )}
    </div>
  );
}

function ExpiryCell({
  row,
  copy,
  locale,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  locale: Locale;
}) {
  const state = expiryState(row);
  if (state === 'none')
    return (
      <div role="cell" data-col="expiry" className="ct-cell">
        <span className="ct-trainer ct-muted">{copy.expiryNone}</span>
      </div>
    );
  const card = expiryCard(row, state, copy, locale);
  const date = row.effectiveExpiry
    ? MONTH_DATE(locale).format(new Date(row.effectiveExpiry))
    : null;
  return (
    <div role="cell" data-col="expiry" className="ct-cell">
      <ExpiryTooltip
        state={state}
        title={card.title}
        body={card.body}
        label={`${date ?? '—'}, ${card.title}. ${card.body}`}
      >
        <Sparkline state={state} tone={EXPIRY_TONE[state]} />
      </ExpiryTooltip>
    </div>
  );
}

function UrgencyCell({
  row,
  copy,
  locale,
  rowFocused,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  locale: Locale;
  rowFocused: boolean;
}) {
  const flip = useFlip(rowFocused);
  const level = row.urgency;
  const isPendingActivation =
    row.pendingActivation ||
    statusKey(row.lifecycleState) === 'awaitingActivation';
  const detail = urgencyDetail(row);
  const n =
    detail.kind === null
      ? null
      : `${detail.value < 0 ? '−' : ''}${new Intl.NumberFormat(
          numberingLocale(locale),
          { useGrouping: false },
        ).format(
          Math.abs(detail.value),
        )}${detail.unit === 'hour' ? copy.units.hourShort : ''}`;
  const back = isPendingActivation ? (
    <span>{copy.urgencyPending}</span>
  ) : detail.kind === null ? (
    <span aria-hidden="true">—</span>
  ) : detail.kind === 'plan' ? (
    <span className="ct-num ct-ltr">
      {n} | {copy.plans}
    </span>
  ) : (
    <span className="ct-num ct-ltr">
      {copy.checkIns} | {n}
    </span>
  );
  return (
    <div
      role="cell"
      data-col="urgency"
      className="ct-cell"
      onClick={flip.tap}
      {...flip.bind}
    >
      <span
        className="ct-pill ct-pill-caps"
        data-tone={URGENCY_TONE[level]}
        data-urgency={level}
        data-urgency-kind={
          isPendingActivation ? 'pending' : (detail.kind ?? 'none')
        }
      >
        <Flip
          active={flip.active}
          front={<span>{copy.urgencyLevel[level]}</span>}
          back={back}
        />
      </span>
      <span className="sr-only">
        {copy.urgencyLevel[level]}. {urgencySentence(row, copy, locale)}
      </span>
    </div>
  );
}

function JoinedCell({
  row,
  locale,
  active,
  action,
  reduced,
}: {
  row: ClientDirectoryRow;
  locale: Locale;
  active: boolean;
  /** Pill Action control (C05 Actions menu); null when the row has none. */
  action: ReactNode;
  reduced: boolean;
}) {
  const date = (
    <span className="ct-joined ct-num">
      {formatPublishedAt(row.joinedAt, locale)}
    </span>
  );
  if (!action)
    return (
      <div role="cell" data-col="joined" className="ct-cell">
        {date}
      </div>
    );
  return (
    <div role="cell" data-col="joined" className="ct-cell">
      <AnimatePresence mode="wait" initial={false}>
        {active ? (
          <motion.div
            key="action"
            initial={
              reduced ? false : { opacity: 0, x: -10, filter: 'blur(4px)' }
            }
            animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
            exit={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, x: -10, filter: 'blur(4px)' }
            }
            transition={{ type: 'spring', stiffness: 500, damping: 25 }}
          >
            {action}
          </motion.div>
        ) : (
          <motion.div
            key="date"
            initial={reduced ? false : { opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reduced ? 0 : 10 }}
            transition={{ duration: 0.05 }}
          >
            {date}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- row + table ---------- */

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04, delayChildren: 0.1 } },
};
const rowVariants = {
  hidden: { opacity: 0, y: 20, scale: 0.98, filter: 'blur(4px)' },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: { type: 'spring', stiffness: 400, damping: 25, mass: 0.7 },
  },
} as const;

function Row({
  row,
  preview,
  columnIds,
  showActionsCol,
  copy,
  locale,
  rowAction,
  reassign,
  marker,
  coarse,
  reduced,
  allowRowIntro,
  selected,
  onToggleSelected,
  showWorkspaceSubtext = false,
}: {
  row: ClientDirectoryRow;
  preview: boolean;
  columnIds: readonly ClientsColumnId[];
  showActionsCol: boolean;
  copy: ClientsTableCopy;
  locale: Locale;
  rowAction?: (
    row: ClientDirectoryRow,
    onOpenChange: (open: boolean) => void,
  ) => ReactNode;
  reassign?: Reassign;
  marker?: TrainerMarker;
  /** Touch: the Action control is always visible (CT-ACT-1). */
  coarse: boolean;
  reduced: boolean;
  allowRowIntro: boolean;
  selected: boolean;
  onToggleSelected: () => void;
  showWorkspaceSubtext?: boolean;
}) {
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /* A portalled menu that closes under the pointer never sends mouseleave to the row: re-read :hover when it closes. */
  const onMenuOpenChange = useCallback(
    (open: boolean) => {
      setMenuOpen(open);
      if (!open)
        requestAnimationFrame(() =>
          setHovered(
            document
              .querySelector(`[data-client-id="${row.clientId}"]`)
              ?.matches(':hover') ?? false,
          ),
        );
    },
    [row.clientId],
  );
  const cells: Record<ClientsColumnId, ReactNode> = {
    client: (
      <ClientCell
        row={row}
        copy={copy}
        preview={preview}
        rowFocused={focused}
        selected={selected}
        onToggleSelected={onToggleSelected}
        showWorkspaceSubtext={showWorkspaceSubtext}
        key="client"
      />
    ),
    workspace: (
      <WorkspaceCell row={row} preview={preview} key="workspace" />
    ),
    status: <StatusCell row={row} copy={copy} key="status" />,
    package: (
      <PackageCell
        row={row}
        copy={copy}
        locale={locale}
        rowFocused={focused}
        key="package"
      />
    ),
    trainer: (
      <TrainerCell
        row={row}
        copy={copy}
        reassign={reassign}
        marker={marker}
        key="trainer"
      />
    ),
    expiry: <ExpiryCell row={row} copy={copy} locale={locale} key="expiry" />,
    urgency: (
      <UrgencyCell
        row={row}
        copy={copy}
        locale={locale}
        rowFocused={focused}
        key="urgency"
      />
    ),
    joined: (
      <JoinedCell
        row={row}
        locale={locale}
        active={hovered || focused || menuOpen || coarse}
        action={rowAction ? rowAction(row, onMenuOpenChange) : null}
        reduced={reduced}
        key="joined"
      />
    ),
  };
  return (
    <motion.div
      role="presentation"
      className="ct-rowwrap"
      variants={allowRowIntro ? rowVariants : undefined}
      animate={
        allowRowIntro
          ? undefined
          : { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
      }
      transition={allowRowIntro ? undefined : { duration: 0 }}
    >
      <div
        role="row"
        className="ct-row"
        data-client-id={row.clientId}
        data-mine={
          marker && (marker.mineScope || rowIsMine(row)) ? 'true' : undefined
        }
        aria-selected={selected}
        data-selected={selected ? 'true' : 'false'}
        onClick={(event) => {
          const target = event.target;
          if (
            event.defaultPrevented ||
            !(target instanceof Element) ||
            !event.currentTarget.contains(target) ||
            window.getSelection()?.toString()
          )
            return;
          const control = target.closest(
            'a, button, input, select, textarea, label, [role="button"], [role="menuitem"], [contenteditable], [tabindex], .ct-username, [data-col="package"] .ct-pill, [data-col="urgency"] .ct-pill',
          );
          if (control && event.currentTarget.contains(control)) return;
          if (!preview) router.push('/clients/' + row.clientId);
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setFocused(false);
        }}
      >
        {columnIds.map((id) => cells[id])}
        {showActionsCol ? (
          <div
            role="cell"
            data-col="actions"
            className="ct-cell ct-cell-actions"
          >
            {rowAction ? rowAction(row, onMenuOpenChange) : null}
          </div>
        ) : null}
      </div>
    </motion.div>
  );
}

type Phase = 'idle' | 'loading' | 'error';

const NARROW = '(max-width: 767px)';
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', notify);
      return () => mql.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const COARSE = '(pointer: coarse)';
function useCoarsePointer(): boolean {
  return useMediaQuery(COARSE);
}

/** C09: upstream 2s pulse animation on the real row structure (same grid, row height and per-cell footprint). */
function SkeletonRows({
  columnIds,
  showActionsCol,
}: {
  columnIds: readonly ClientsColumnId[];
  showActionsCol: boolean;
}) {
  const cell: Record<ClientsColumnId, ReactNode> = {
    client: (
      <>
        <span className="ct-select">
          <span className="ct-skel block size-5 rounded-[6px]" />
        </span>
        <div className="ct-client w-full">
          <span className="ct-skel block h-3 w-24 rounded-[var(--radius-xs)]" />
          <span className="ct-skel mt-1 block h-4 w-36 max-w-full rounded-[var(--radius-xs)]" />
        </div>
      </>
    ),
    workspace: (
      <span className="ct-skel block h-6 w-24 rounded-[var(--radius-md)]" />
    ),
    status: (
      <span className="ct-skel block h-6 w-20 rounded-[var(--radius-md)]" />
    ),
    package: (
      <span className="ct-skel block h-6 w-24 rounded-[var(--radius-md)]" />
    ),
    trainer: (
      <span className="ct-skel block h-4 w-24 rounded-[var(--radius-xs)]" />
    ),
    expiry: (
      <>
        <span className="ct-skel block h-5 w-[60px] rounded-[var(--radius-xs)]" />
        <span className="ct-skel ms-3 block h-3 w-16 rounded-[var(--radius-xs)]" />
      </>
    ),
    urgency: (
      <span className="ct-skel block h-6 w-16 rounded-[var(--radius-md)]" />
    ),
    joined: (
      <span className="ct-skel block h-3 w-20 rounded-[var(--radius-xs)]" />
    ),
  };
  return (
    <>
      {Array.from({ length: 8 }).map((_, index) => (
        <div
          className="ct-rowwrap"
          role="presentation"
          data-testid="table-loading-row"
          key={index}
        >
          <div className="ct-row" role="row" aria-hidden="true">
            {columnIds.map((id) => (
              <div
                role="cell"
                key={id}
                data-col={id}
                className={`ct-cell${id === 'client' ? ' ct-cell-client' : ''}`}
              >
                {cell[id]}
              </div>
            ))}
            {showActionsCol ? (
              <div
                role="cell"
                data-col="actions"
                className="ct-cell ct-cell-actions"
              >
                <span className="ct-skel block h-7 w-20 rounded-[var(--radius-capsule)]" />
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </>
  );
}

export function ClientsTable({
  rows: initialRows,
  nextCursor: initialCursor,
  locale,
  workspaceId,
  platformMode = false,
  workspaces,
  sort: initialSort,
  initialPreferences = null,
  filterOptions: initialFilterOptions = null,
  initialTrainerFacets = null,
  canAdd = false,
  canReassignTrainer = false,
  initialTrainerId = null,
  viewer = null,
  initialMine = false,
  preview = false,
}: ClientsTableProps) {
  const baseCopy = clientsTableCopy(locale);
  const trainerViewCopy = viewer ? clientsTrainerViewCopy(locale) : null;
  const copy = useMemo<ClientsTableCopy>(
    () =>
      trainerViewCopy
        ? {
            ...baseCopy,
            columns: { ...baseCopy.columns, trainer: trainerViewCopy.column },
            toolbar: {
              ...baseCopy.toolbar,
              filterCategory: {
                ...baseCopy.toolbar.filterCategory,
                trainerIds: trainerViewCopy.filterCategory,
              },
            },
          }
        : baseCopy,
    [baseCopy, trainerViewCopy],
  );
  const actionsCopy = clientsActionsCopy(locale);
  const coarse = useCoarsePointer();
  const narrow = useMediaQuery(NARROW);
  const rowsRef = useRef<ClientDirectoryRow[]>(initialRows);
  const exporter = useClientExport({
    workspaceId,
    locale,
    resolveWorkspaceId: (clientId) =>
      rowsRef.current.find((item) => item.clientId === clientId)?.workspaceId,
  });
  const [importing, setImporting] = useState(false);
  const importBtnRef = useRef<HTMLButtonElement>(null);
  const [selectingAll, setSelectingAll] = useState(false);
  const [selectAllNotice, setSelectAllNotice] = useState<string | null>(null);
  const fmt = useCallback(
    (n: number) =>
      new Intl.NumberFormat(numberingLocale(locale), {
        useGrouping: false,
      }).format(n),
    [locale],
  );
  const reducedMotion = useReducedMotion();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const reduced = reducedMotion === true;
  const allowRowIntro = hydrated && reducedMotion === false;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [rows, setRows] = useState(initialRows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>(() =>
    initialCursor ? [null, initialCursor] : [null],
  );
  const [pageCounts, setPageCounts] = useState<number[]>(() => [
    initialRows.length,
  ]);
  const [hasMoreBeyond, setHasMoreBeyond] = useState<boolean>(
    Boolean(initialCursor),
  );
  const [phase, setPhase] = useState<Phase>('idle');
  const [sort, setSort] = useState<Sort>(initialSort);
  const [tokens, setTokens] = useState<string[]>([]);
  const [filters, setFilters] = useState<FilterState>(() =>
    viewer
      ? initialMine
        ? { ...EMPTY_FILTERS, trainerIds: [viewer.userId] }
        : EMPTY_FILTERS
      : initialTrainerId
        ? { ...EMPTY_FILTERS, trainerIds: [initialTrainerId] }
        : EMPTY_FILTERS,
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [options, setOptions] = useState(initialFilterOptions);
  const [trainerState, setTrainerState] = useState<{
    status: 'loading' | 'ok' | 'unavailable';
    trainers: TrainerFilterOption[];
    unassignedCount: number;
  }>(() =>
    viewer && trainerViewCopy
      ? {
          // Trainer mode: the Assignment filter offers only "My clients" (no other trainers, Decision A).
          status: 'ok',
          trainers: [{ id: viewer.userId, name: trainerViewCopy.mine }],
          unassignedCount: 0,
        }
      : initialTrainerFacets?.status === 'ok'
        ? {
            status: 'ok',
            trainers: initialTrainerFacets.trainers,
            unassignedCount: initialTrainerFacets.unassignedCount,
          }
        : initialFilterOptions?.trainers.length
          ? {
              status: 'ok',
              trainers: initialFilterOptions.trainers,
              unassignedCount: 0,
            }
          : {
              status: 'loading',
              trainers: [],
              unassignedCount: 0,
            },
  );
  const [announce, setAnnounce] = useState('');
  const layout = useColumnLayout({
    workspaceId,
    initialPreferences,
    dir,
    copy,
    preview,
    includeWorkspace: platformMode,
  });

  const packageGroups = useMemo(
    () =>
      Object.fromEntries(
        (options?.packages ?? []).map((group) => [group.key, group.versionIds]),
      ),
    [options],
  );

  useEffect(() => {
    if (preview || !workspaceId) return;
    if (options) return;
    let live = true;
    loadClientFilterOptionsAction({ workspaceId })
      .then((result) => {
        if (live && result.status === 'ok')
          setOptions({ packages: result.packages, trainers: result.trainers });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [options, preview, workspaceId]);

  useEffect(() => {
    if (preview || !workspaceId) return;
    if (trainerState.status === 'ok') return;
    let live = true;
    loadClientTrainerFacetsAction({ workspaceId })
      .then((result) => {
        if (!live) return;
        if (result.status === 'ok') {
          setTrainerState({
            status: 'ok',
            trainers: result.trainers.map((t) => ({
              id: t.id,
              name: t.displayName,
            })),
            unassignedCount: result.unassignedCount,
          });
        } else {
          setTrainerState((prev) => ({ ...prev, status: 'unavailable' }));
        }
      })
      .catch(() => {
        if (live)
          setTrainerState((prev) => ({ ...prev, status: 'unavailable' }));
      });
    return () => {
      live = false;
    };
  }, [preview, trainerState.status, workspaceId]);

  /* One request path for query changes and server page changes; a sequence number drops stale answers. */
  const seq = useRef(0);
  const pageSeq = useRef(0);
  const request = useCallback(
    (cursorValue: string | null) => ({
      workspaceId,
      searchTokens: tokens,
      filters: toRequestFilters(filters, packageGroups),
      sort,
      page: { limit: CLIENTS_PAGE_SIZE, cursor: cursorValue },
    }),
    [filters, packageGroups, sort, tokens, workspaceId],
  );

  const discoverPages = useCallback(
    async (
      querySeq: number,
      startCursor: string | null,
      baseCursors: (string | null)[],
      baseCounts: number[],
    ) => {
      if (preview) return;
      let next = startCursor;
      const cursors = [...baseCursors];
      const counts = [...baseCounts];
      const MAX_PROBE_PAGES = 10;
      while (next && cursors.length <= MAX_PROBE_PAGES) {
        try {
          const result = await loadClientsDirectoryAction(request(next));
          if (querySeq !== seq.current) return;
          if (result.status !== 'ok') return;
          counts[cursors.length - 1] = result.rows.length;
          next = result.nextCursor;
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
    [preview, request],
  );

  useEffect(() => {
    if (preview) return;
    if (!initialCursor) return;
    void discoverPages(
      seq.current,
      initialCursor,
      [null, initialCursor],
      [initialRows.length],
    );
    // Run once on initial mount if SSR returned a nextCursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFirst = useCallback(async () => {
    if (preview) return;
    const mine = ++seq.current;
    pageSeq.current += 1;
    setPhase('loading');
    setSelectAllNotice(null);
    setPageIndex(0);
    setPageCursors([null]);
    setPageCounts([]);
    setHasMoreBeyond(false);
    try {
      const result = await loadClientsDirectoryAction(request(null));
      if (mine !== seq.current) return;
      if (result.status !== 'ok') {
        setPhase('error');
        return;
      }
      const nextCursors = result.nextCursor
        ? [null, result.nextCursor]
        : [null];
      const nextCounts = [result.rows.length];
      setRows(result.rows);
      setPageIndex(0);
      setPageCursors(nextCursors);
      setPageCounts(nextCounts);
      setHasMoreBeyond(Boolean(result.nextCursor));
      setPhase('idle');
      setAnnounce(
        fill(copy.grid.resultsUpdated, {
          n: fmt(result.rows.length),
        }),
      );
      if (result.nextCursor) {
        void discoverPages(mine, result.nextCursor, nextCursors, nextCounts);
      }
    } catch {
      if (mine === seq.current) setPhase('error');
    }
  }, [copy.grid.resultsUpdated, discoverPages, fmt, preview, request]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void loadFirst();
    // loadFirst changes with the query; this effect is the single "query changed" trigger
  }, [loadFirst]);

  const goToPage = useCallback(
    async (targetIndex: number) => {
      if (preview) return;
      if (phase === 'loading' || targetIndex === pageIndex) return;
      if (targetIndex < 0 || targetIndex >= pageCursors.length) return;
      const targetCursor = pageCursors[targetIndex] ?? null;
      const queryMine = seq.current;
      const pageMine = ++pageSeq.current;
      setPhase('loading');
      try {
        const result = await loadClientsDirectoryAction(request(targetCursor));
        if (queryMine !== seq.current || pageMine !== pageSeq.current) return;
        if (result.status !== 'ok') {
          setPhase('error');
          return;
        }
        setRows(result.rows);
        setPageIndex(targetIndex);
        setPageCounts((prev) => {
          const next = [...prev];
          next[targetIndex] = result.rows.length;
          return next;
        });
        if (result.nextCursor) {
          setPageCursors((prev) => {
            if (prev[targetIndex + 1] === result.nextCursor) return prev;
            const next = [...prev];
            next[targetIndex + 1] = result.nextCursor;
            return next;
          });
        } else if (targetIndex === pageCursors.length - 1) {
          setHasMoreBeyond(false);
        }
        setPhase('idle');
      } catch {
        if (queryMine === seq.current && pageMine === pageSeq.current)
          setPhase('error');
      }
    },
    [pageCursors, pageIndex, phase, preview, request],
  );

  /* Select every client that matches the current search + filters, across pages (capped), keeping what is already selected. */
  const selectAllMatching = useCallback(async () => {
    if (preview) return;
    if (selectingAll || phase === 'loading') return;
    const queryMine = seq.current;
    setSelectingAll(true);
    setSelectAllNotice(null);
    try {
      const ids = new Set<string>();
      let next: string | null = null;
      let partial = false;
      let capped = false;
      const MAX_PAGES = 20;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const result = await loadClientsDirectoryAction(request(next));
        if (queryMine !== seq.current) return;
        if (result.status !== 'ok') {
          partial = true;
          break;
        }
        for (const row of result.rows) ids.add(row.clientId);
        next = result.nextCursor;
        if (!next) break;
        if (page === MAX_PAGES - 1 && next) capped = true;
      }
      if (queryMine !== seq.current) return;
      if (ids.size > 0) {
        setSelected((current) => new Set([...current, ...ids]));
      }
      if (partial) {
        setSelectAllNotice(
          fill(actionsCopy.bar.selectAllPartial, { n: fmt(ids.size) }),
        );
      } else if (capped) {
        setSelectAllNotice(
          fill(actionsCopy.bar.selectAllCapped, { n: fmt(ids.size) }),
        );
      }
    } catch {
      if (queryMine === seq.current) {
        setSelectAllNotice(
          fill(actionsCopy.bar.selectAllPartial, { n: fmt(0) }),
        );
      }
    } finally {
      setSelectingAll(false);
    }
  }, [
    actionsCopy.bar.selectAllCapped,
    actionsCopy.bar.selectAllPartial,
    fmt,
    phase,
    preview,
    request,
    selectingAll,
  ]);

  const onReassign = useCallback(
    async (row: ClientDirectoryRow, trainer: { id: string; name: string }) => {
      if (preview) return false;
      const targetWorkspaceId = row.workspaceId ?? workspaceId;
      if (!targetWorkspaceId) return false;
      try {
        const result = await reassignClientTrainerAction({
          workspaceId: targetWorkspaceId,
          clientId: row.clientId,
          trainerUserId: trainer.id,
        });
        if (result.status !== 'ok') return false;
        setRows((current) =>
          current.map((item) =>
            item.clientId === row.clientId
              ? { ...item, responsibleTrainerName: trainer.name }
              : item,
          ),
        );
        return true;
      } catch {
        return false;
      }
    },
    [preview, workspaceId],
  );

  const rowAction = useCallback(
    (row: ClientDirectoryRow, onOpenChange: (open: boolean) => void) =>
      preview ? null : (
        <RowActions
          clientId={row.clientId}
          name={displayName(row)}
          locale={locale}
          dir={dir}
          copy={actionsCopy}
          tableCopy={copy}
          onExport={(id, kind, format) => void exporter.run([id], kind, format)}
          onOpenChange={onOpenChange}
        />
      ),
    [actionsCopy, copy, dir, exporter, locale, preview],
  );

  const reassign = useMemo<Reassign | undefined>(
    () =>
      canReassignTrainer && trainerState.trainers.length > 0
        ? {
            trainers: trainerState.trainers,
            copy: actionsCopy,
            dir,
            onPick: onReassign,
          }
        : undefined,
    [actionsCopy, canReassignTrainer, dir, onReassign, trainerState.trainers],
  );

  const onSort = useCallback(
    (field: DirectorySort) => {
      setSort((current) => {
        const next = nextSort(current, field);
        if (!preview) {
          const params = new URLSearchParams(window.location.search);
          params.set('sort', next.field);
          params.set('dir', next.direction);
          window.history.replaceState(
            null,
            '',
            `${window.location.pathname}?${params.toString()}`,
          );
        }
        return next;
      });
    },
    [preview],
  );

  const renderedColumns = useMemo(
    () =>
      narrow && platformMode
        ? layout.columns.filter((column) => column.id !== 'workspace')
        : layout.columns,
    [layout.columns, narrow, platformMode],
  );
  const columnIds = useMemo(
    () => renderedColumns.map((column) => column.id),
    [renderedColumns],
  );
  const showActionsCol = !columnIds.includes('joined');
  const template = useMemo(() => {
    const base = gridTemplate(renderedColumns);
    return showActionsCol ? `${base} minmax(108px, auto)` : base;
  }, [renderedColumns, showActionsCol]);
  const minWidth = useMemo(
    () => tableMinWidth(renderedColumns) + (showActionsCol ? 108 + GRID_GAP : 0),
    [renderedColumns, showActionsCol],
  );
  const rowIds = useMemo(() => rows.map((row) => row.clientId), [rows]);
  const allState = selectAllState(selected, rowIds);
  const filtered = tokens.length > 0 || activeFilterCount(filters) > 0;
  const busy = phase === 'loading';
  const totalPages = Math.max(1, pageCursors.length);
  const knownTotal = pageCounts.reduce((sum, n) => sum + (n ?? 0), 0);
  const { start: rangeStart, end: rangeEnd } = clientPageRange(
    pageIndex,
    rows.length,
  );
  const displayTotal = Math.max(knownTotal, rangeEnd);

  const clearAll = useCallback(() => {
    setTokens([]);
    setFilters(EMPTY_FILTERS);
  }, []);

  /* TP-PO-1 R1: trainer mode — "My clients" is the self-only Assignment filter, also exposed as a scope switch. */
  const mineScope =
    viewer !== null &&
    filters.trainerIds.length === 1 &&
    filters.trainerIds[0] === viewer.userId;
  const marker = useMemo<TrainerMarker | undefined>(
    () => (trainerViewCopy ? { copy: trainerViewCopy, mineScope } : undefined),
    [mineScope, trainerViewCopy],
  );
  const setMineScope = useCallback(
    (mine: boolean) => {
      if (!viewer || preview) return;
      setFilters((current) => ({
        ...current,
        trainerIds: mine ? [viewer.userId] : [],
      }));
      const params = new URLSearchParams(window.location.search);
      if (mine) params.delete('scope');
      else params.set('scope', 'all');
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}?${params.toString()}`,
      );
    },
    [preview, viewer],
  );
  const scopeSwitch = trainerViewCopy ? (
    <div
      className="ct-scope"
      role="group"
      aria-label={trainerViewCopy.scopeLabel}
      data-testid="clients-scope"
    >
      <button
        type="button"
        disabled={preview}
        aria-pressed={!mineScope}
        onClick={() => setMineScope(false)}
      >
        {trainerViewCopy.scopeAll}
      </button>
      <button
        type="button"
        disabled={preview}
        aria-pressed={mineScope}
        onClick={() => setMineScope(true)}
      >
        {trainerViewCopy.scopeMine}
      </button>
    </div>
  ) : null;

  return (
    <Tooltip.Provider delayDuration={120} skipDelayDuration={300}>
      <ClientsToolbar
        copy={copy}
        locale={locale}
        dir={dir}
        tokens={tokens}
        onTokensChange={setTokens}
        filters={filters}
        onToggleFilter={(category: FilterCategory, value: string) =>
          setFilters((current) => toggleFilter(current, category, value))
        }
        onRemoveFilter={(category: FilterCategory, value: string) =>
          setFilters((current) => removeFilter(current, category, value))
        }
        onClearFilters={() => setFilters(EMPTY_FILTERS)}
        packages={options?.packages ?? []}
        trainers={trainerState.trainers}
        trainerUnassignedCount={trainerState.unassignedCount}
        trainerStatus={trainerState.status}
        workspaces={platformMode ? workspaces : undefined}
        columnIds={
          platformMode
            ? COLUMN_IDS
            : COLUMN_IDS.filter((id) => id !== 'workspace')
        }
        layout={layout}
        actionsExtra={
          scopeSwitch ??
          (canAdd && Boolean(workspaceId) && !preview ? (
            <button
              ref={importBtnRef}
              type="button"
              className="ct-tool"
              onClick={() => setImporting(true)}
            >
              <Upload size={16} aria-hidden="true" />
              {actionsCopy.import.button}
            </button>
          ) : null)
        }
      />
      <div
        className="ct-scroll"
        data-pending={busy ? 'true' : 'false'}
        data-testid="client-directory-results"
      >
        <div
          role="table"
          data-tour="wo-clients-table"
          aria-label={copy.tableLabel}
          aria-busy={busy}
          aria-rowcount={rows.length + 1}
          className="ct-table"
          data-loc={locale}
          dir={dir}
          style={
            {
              '--ct-cols': template,
              '--ct-min': `${minWidth}px`,
              '--ct-gap': `${GRID_GAP}px`,
            } as CSSProperties
          }
        >
          <div role="rowgroup">
            <div role="row" className="ct-row ct-head">
              {renderedColumns.map((column, index) => {
                const label = copy.columns[column.id];
                const active = column.sort === sort.field;
                const pinned = column.id === PINNED_COLUMN;
                const dragging = layout.dragId === column.id;
                const dropBefore =
                  layout.dragId !== null && layout.dropIndex === index;
                const dropEnd =
                  layout.dragId !== null &&
                  layout.dropIndex === renderedColumns.length &&
                  index === renderedColumns.length - 1;
                return (
                  <div
                    key={column.id}
                    ref={(el) => {
                      layout.headRefs.current[column.id] = el;
                    }}
                    role="columnheader"
                    data-col={column.id}
                    data-dragging={dragging ? 'true' : undefined}
                    data-drop={
                      dropBefore ? 'before' : dropEnd ? 'end' : undefined
                    }
                    aria-sort={
                      column.sort && active
                        ? sort.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : column.sort
                          ? 'none'
                          : undefined
                    }
                    className={`ct-cell ct-hcell${pinned ? ' ct-cell-client' : ''}`}
                  >
                    {pinned ? (
                      <span className="ct-select">
                        <RowCheckbox
                          checked={allState === 'all'}
                          indeterminate={allState === 'some'}
                          onChange={() =>
                            setSelected((current) =>
                              toggleAllVisible(current, rowIds),
                            )
                          }
                          label={copy.grid.selectAll}
                        />
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="ct-grip"
                        aria-label={fill(copy.grid.reorderColumn, {
                          column: label,
                        })}
                        title={copy.grid.reorderHint}
                        onPointerDown={(event) =>
                          layout.onGripPointerDown(column.id, event)
                        }
                        onPointerMove={layout.onGripPointerMove}
                        onPointerUp={layout.onGripPointerUp}
                        onPointerCancel={layout.onGripPointerUp}
                        onKeyDown={(event) =>
                          layout.onGripKeyDown(column.id, event)
                        }
                      >
                        <GripVertical aria-hidden="true" />
                      </button>
                    )}
                    {column.sort ? (
                      <button
                        type="button"
                        className="ct-sort"
                        data-active={active ? 'true' : 'false'}
                        data-dir={active ? sort.direction : undefined}
                        onClick={() => onSort(column.sort!)}
                      >
                        <span className="ct-hlabel">{label}</span>
                        <ChevronDown aria-hidden="true" />
                        <span className="sr-only">
                          {fill(copy.sortBy, { column: label })}
                          {active
                            ? `, ${sort.direction === 'asc' ? copy.sortedAsc : copy.sortedDesc}`
                            : ''}
                        </span>
                      </button>
                    ) : (
                      <span className="ct-hlabel">{label}</span>
                    )}
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={fill(copy.grid.resizeColumn, {
                        column: label,
                      })}
                      aria-valuenow={column.width}
                      tabIndex={0}
                      className="ct-resize"
                      data-active={
                        layout.resizingId === column.id ? 'true' : undefined
                      }
                      onPointerDown={(event) =>
                        layout.onResizePointerDown(column.id, event)
                      }
                      onPointerMove={layout.onResizePointerMove}
                      onPointerUp={layout.onResizePointerUp}
                      onPointerCancel={layout.onResizePointerUp}
                      onKeyDown={(event) =>
                        layout.onResizeKeyDown(column.id, event)
                      }
                    />
                  </div>
                );
              })}
              {showActionsCol ? (
                <div
                  role="columnheader"
                  data-col="actions"
                  className="ct-cell ct-hcell ct-cell-actions"
                >
                  <span className="sr-only">{actionsCopy.row.actions}</span>
                </div>
              ) : null}
            </div>
          </div>
          <motion.div
            role="rowgroup"
            className="ct-body"
            variants={allowRowIntro ? containerVariants : undefined}
            initial={allowRowIntro ? 'hidden' : false}
            animate="visible"
          >
            {busy ? (
              <SkeletonRows
                columnIds={columnIds}
                showActionsCol={showActionsCol}
              />
            ) : null}
            {(busy || phase === 'error' ? [] : rows).map((row) => (
              <Fragment key={row.clientId}>
                <Row
                  row={row}
                  preview={preview}
                  columnIds={columnIds}
                  showActionsCol={showActionsCol}
                  copy={copy}
                  locale={locale}
                  rowAction={rowAction}
                  reassign={reassign}
                  marker={marker}
                  coarse={coarse}
                  reduced={reduced}
                  allowRowIntro={allowRowIntro}
                  showWorkspaceSubtext={narrow && platformMode}
                  selected={selected.has(row.clientId)}
                  onToggleSelected={() =>
                    setSelected((current) =>
                      toggleSelected(current, row.clientId),
                    )
                  }
                />
              </Fragment>
            ))}
          </motion.div>
        </div>
        {phase === 'error' ? (
          <div className="ct-state" role="alert" data-testid="table-error">
            <p className="ct-state-title">{copy.fetchErrorTitle}</p>
            <p className="ct-state-body">{copy.grid.fetchError}</p>
            <button
              type="button"
              className="ct-more"
              onClick={() => void loadFirst()}
            >
              {copy.retry}
            </button>
          </div>
        ) : rows.length === 0 && phase === 'idle' && !filtered ? (
          <ClientsEmptyState
            locale={locale}
            workspaceId={workspaceId ?? ''}
            canAdd={canAdd && Boolean(workspaceId)}
          />
        ) : rows.length === 0 && phase === 'idle' ? (
          <div
            className="ct-state"
            role="status"
            data-testid="table-no-results"
          >
            <p className="ct-state-title">{copy.grid.noResultsTitle}</p>
            <p className="ct-state-body">{copy.grid.noResultsBody}</p>
            {filtered ? (
              <button type="button" className="ct-more" onClick={clearAll}>
                {copy.toolbar.clearFilters}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="ct-footer" data-testid="table-footer">
        <span className="ct-footer-meta ct-num" aria-live="polite">
          {busy
            ? copy.updating
            : phase === 'error'
              ? ''
              : rows.length === 0
                ? ''
                : fill(
                    hasMoreBeyond
                      ? copy.pagination.rangeMore
                      : copy.pagination.rangeOf,
                    {
                      start: fmt(rangeStart),
                      end: fmt(rangeEnd),
                      total: fmt(displayTotal),
                    },
                  )}
          {selected.size > 0 ? (
            <span data-testid="selected-count" className="ct-selected-count">
              {' · '}
              {fill(copy.grid.selectedCount, {
                n: fmt(selected.size),
              })}
            </span>
          ) : null}
          {selectAllNotice ? (
            <span className="ct-selected-notice" role="status">
              {' · '}
              {selectAllNotice}
            </span>
          ) : null}
        </span>
        {phase !== 'error' && totalPages > 1 ? (
          <MorphingPageDots
            total={totalPages}
            page={pageIndex}
            onPageChange={(nextPage) => void goToPage(nextPage)}
            label={copy.pagination.navLabel}
            previousLabel={copy.pagination.previous}
            nextLabel={copy.pagination.next}
            pageLabel={(n, total) =>
              fill(copy.pagination.pageOf, { n: fmt(n), total: fmt(total) })
            }
            dir={dir}
            disabled={busy}
          />
        ) : null}
      </div>
      <ExportStatus
        state={exporter.state}
        copy={actionsCopy}
        fmt={fmt}
        onDismiss={exporter.dismiss}
      />
      <SelectionBar
        count={selected.size}
        countLabel={fmt(selected.size)}
        dir={dir}
        copy={actionsCopy}
        tableCopy={copy}
        canSelectAll={
          !busy && phase !== 'error' && (totalPages > 1 || hasMoreBeyond)
        }
        selectingAll={selectingAll}
        onSelectAll={() => void selectAllMatching()}
        onClear={() => {
          setSelected(new Set());
          setSelectAllNotice(null);
        }}
        onExport={(kind, format) => {
          if (!preview) void exporter.run([...selected], kind, format);
        }}
      />
      {canAdd && workspaceId ? (
        <CsvImportDialog
          open={importing}
          onOpenChange={setImporting}
          workspaceId={workspaceId}
          dir={dir}
          copy={actionsCopy}
          fmt={fmt}
          onImported={() => void loadFirst()}
          returnFocusRef={importBtnRef}
        />
      ) : null}
      <div className="sr-only" role="status" aria-live="polite">
        {busy ? copy.updating : announce} {layout.message}
        {layout.saveState === 'error' ? copy.toolbar.layoutSaveError : ''}
      </div>
    </Tooltip.Provider>
  );
}
