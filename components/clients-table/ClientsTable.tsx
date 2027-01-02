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
  memo,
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
import { ChevronDown, Download, GripVertical, Upload } from 'lucide-react';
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
  expiryState,
  nextSort,
  packageTone,
  statusKey,
  urgencyDetail,
} from '../../lib/client-directory/table-model';
import {
  clientsTableCopy,
  countUnit,
  fill,
  type ClientsTableCopy,
} from '../../lib/client-directory/table-copy';
import { numberingLocale } from '../../lib/i18n/format';
import { formatCalendarDate, formatPublishedAt } from '../client-portal/format';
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
  MAX_TOKEN_LENGTH,
  activeFilterCount,
  addSearchToken,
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
  countsFrom,
  startsFrom,
  type PageStarts,
} from '../../lib/client-directory/page-starts';
import {
  COLUMN_IDS,
  GRID_GAP,
  PINNED_COLUMN,
  fitColumns,
  fitTemplate,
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
import { useAddPeople } from '../people-in/add/ask';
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
import {
  ListLookContext,
  PLAIN,
  useListLook,
  type ListLook,
} from './list-look';
import { ExportClients } from './ExportClients';
import {
  PoFace,
  PoPackage,
  PoStatus,
  PoTerm,
  PoUrgency,
  PoWorkspace,
} from './po-cells';
import { useListPort } from './port';
import {
  writeListAddress,
  type ListAddress,
} from '../../lib/client-directory/list-address';
import { accessEnd } from '../../lib/client-record/shape';
import { expiryCard } from '../../lib/client-directory/expiry-card';
import { DEFAULT_SORT } from '../../lib/client-directory/table-model';
import { Pager } from './Pager';
import { SearchWords } from './SearchWords';
import { PhoneTools } from './PhoneTools';
import './clients-table.css';

type Sort = { field: DirectorySort; direction: SortDirection };

/** What the list shows, with everything needed to show it again. */
export type ListShown = {
  address: ListAddress;
  rows: ClientDirectoryRow[];
  page: number;
  /** Where this page begins and the next one, to turn from here. */
  start: string | null;
  after: string | null;
  total: number;
  /** This question has no answer: nothing here is a result. */
  failed: boolean;
  /** Somebody the list held a moment ago and no longer does. */
  gone: { id: string; name: string } | null;
};
export type ClientsTableProps = {
  /** The Platform Owner's reading of the same table: names first, quiet facts, rows instead of a clipped table on a phone. */
  look?: 'po';
  /** What the Platform Owner's rows draw. Only with `look`. */
  picture?: ListLook['picture'];
  face?: ListLook['face'];
  leave?: ListLook['leave'];
  aside?: ListLook['aside'];
  pack?: ListLook['pack'];
  sold?: ListLook['sold'];
  /** Columns this list does not have, with their filters. */
  without?: readonly ('trainer' | 'urgency')[];
  /** Said to a reader who cannot add clients when there are none. */
  emptyBody?: string;
  /** Columns that can be narrower in this list than usual, because they say less. */
  narrowest?: Partial<Record<ClientsColumnId, number>>;
  /** The columns as this look first shows them: what Reset layout goes back to. */
  initialLook?: ClientTablePreferencesShape;
  /** The list as its address described it: search, filters and the page it was left on. `rows` is that page. */
  start?: Omit<ListAddress, 'sort'> & {
    total: number;
    start: string | null;
    after: string | null;
  };
  /** Tells who is on the screen now, so their drawings can be read together. */
  onRows?: (ids: string[]) => void;
  /** Tells what the list shows now, so the page can say how many and find it again. */
  onShown?: (shown: ListShown) => void;
  /** An answer takes long enough to be noticed. */
  onSlow?: (slow: boolean) => void;
  /** The rows come from before something was changed on a client: ask again, quietly, and keep the place. */
  recheck?: boolean;
  /** The address belongs to an answer that is still coming: leave it alone. */
  hold?: boolean;
  /** Turns the page from outside; the first or the last client of the new one gets the focus. */
  onSteps?: (turn: ((d: 1 | -1) => boolean) | null) => void;
  /** Clients can be taken out as CSV. */
  canExport?: boolean;
  /** Overview links count "ending soon" over 14 days; the list keeps that window while it is open. */
  expiringHours?: number;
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

/** Who was opened, and how high they stood on the screen. */
/** Writing an address while another page is on its way would call that page off. */
let leaving = 0;
function remember(id: string, from: Element) {
  leaving = Date.now();
  sessionStorage.setItem('clients:last', id);
  sessionStorage.setItem(
    'clients:y',
    String(
      Math.round(
        from.closest('.ct-row')?.getBoundingClientRect().top ?? Number.NaN,
      ),
    ),
  );
}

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
  return MONTH_DATE(locale).format(new Date(value));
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
  ticks,
}: {
  row: ClientDirectoryRow;
  copy: ClientsTableCopy;
  preview: boolean;
  /** Rows can be chosen. */
  ticks: boolean;
  rowFocused: boolean;
  selected: boolean;
  onToggleSelected: () => void;
  showWorkspaceSubtext?: boolean;
}) {
  const flip = useFlip(rowFocused);
  const look = useListLook();
  const router = useRouter();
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
      {ticks ? (
        <span className="ct-select">
          <RowCheckbox
            checked={selected}
            onChange={onToggleSelected}
            label={fill(copy.grid.selectRow, { name })}
          />
        </span>
      ) : null}
      {look.po ? (
        <PoFace
          row={row}
          name={name}
          own={rowIsMine(row) ? look.own?.sign : undefined}
        />
      ) : null}
      <div className="ct-client" data-twin={look.twins.has(name) || undefined}>
        <span className="tw-under">
          {look.many && row.workspaceName && !showWorkspaceSubtext ? (
            <span className="tw-gym" title={row.workspaceName}>
              <i aria-hidden>
                {row.workspaceName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')}
              </i>
              <span className="sr-only">{row.workspaceName}</span>
            </span>
          ) : null}
          {username ? (
            <button
              type="button"
              className="ct-username"
              aria-pressed={flip.pinned}
              onClick={(event) => {
                // detail 0 = keyboard (Enter/Space) or AT activation; pointer keeps hover / tap behaviour.
                if (look.po || event.detail === 0) flip.toggle();
                else flip.tap();
              }}
            >
              <Flip
                /* The username tells two people of one name apart: here it only turns when somebody asks it to. */
                active={look.po ? flip.pinned : flip.active}
                front={
                  <span dir="ltr">
                    {look.po ? inParts(username) : username}
                  </span>
                }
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
                  ? fill(copy.telegramLabel, {
                      name: telegram.replace(/^@/, ''),
                    })
                  : copy.noTelegram}
              </span>
            </button>
          ) : null}
        </span>
        {preview ? (
          <span className="ct-name" title={name}>
            <bdi>{name}</bdi>
          </span>
        ) : (
          <Link
            className="ct-name"
            href={look.client(row.clientId, row.workspaceId)}
            onClick={(event) => {
              if (!look.po) return;
              remember(row.clientId, event.currentTarget);
              if (
                !look.leave ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.button
              )
                return;
              event.preventDefault();
              look.leave(event.currentTarget.closest('.ct-row'), () =>
                router.push(look.client(row.clientId, row.workspaceId)),
              );
            }}
            title={name}
          >
            <bdi>{name}</bdi>
          </Link>
        )}
        {look.own && rowIsMine(row) ? (
          <span className="sr-only">{look.own.sign}</span>
        ) : null}
        {showWorkspaceSubtext && row.workspaceName ? (
          preview || !row.workspaceId ? (
            <span className="ct-client-ws" title={row.workspaceName}>
              <bdi>{row.workspaceName}</bdi>
            </span>
          ) : (
            <Link
              className="ct-client-ws"
              href={look.workspace(row.workspaceId)}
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

/** On a narrow phone a username goes on in a second line after a dot or a dash, not in the middle of a word. */
const inParts = (name: string) =>
  name.split(/(?<=[._-])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));

function WorkspaceCell({
  row,
  preview,
}: {
  row: ClientDirectoryRow;
  preview: boolean;
}) {
  const look = useListLook();
  const label = row.workspaceName?.trim();
  if (look.po && label)
    return (
      <div role="cell" data-col="workspace" className="ct-cell">
        <PoWorkspace
          label={label}
          href={
            preview || !row.workspaceId ? null : look.workspace(row.workspaceId)
          }
        />
      </div>
    );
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
          href={look.workspace(row.workspaceId)}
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
  if (useListLook().po)
    return (
      <div role="cell" data-col="status" className="ct-cell">
        <PoStatus life={row.lifecycleState} label={copy.status[key]} />
      </div>
    );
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
  const { po, pack, sold } = useListLook();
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
      {row.packageName && po ? (
        <span className="tw-two">
          {pack?.(row) ?? (
            <PoPackage name={row.packageName} tier={row.packageTierRank} />
          )}
          <small>{sold ? (sold(row, locale) ?? '—') : durationText}</small>
        </span>
      ) : row.packageName ? (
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
  trainers: TrainerFilterOption[];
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
  const { face, own } = useListLook();
  if (own)
    return (
      <div role="cell" data-col="trainer" className="ct-cell">
        <span
          className={`ct-trainer${rowIsMine(row) ? '' : ' ct-muted'}`}
          data-own={rowIsMine(row) || undefined}
        >
          {rowIsMine(row)
            ? own.you
            : row.hasResponsibleTrainer
              ? own.another
              : own.nobody}
        </span>
      </div>
    );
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
  if (reassign) {
    const here = reassign.trainers.filter(
      (trainer) =>
        !trainer.workspaceIds ||
        !row.workspaceId ||
        trainer.workspaceIds.includes(row.workspaceId),
    );
    return (
      <div role="cell" data-col="trainer" className="ct-cell">
        {face?.(row, 30)}
        <TrainerReassign
          clientName={displayName(row)}
          currentName={row.responsibleTrainerName}
          currentId={
            here.find((trainer) => trainer.name === row.responsibleTrainerName)
              ?.id ?? null
          }
          trainers={here}
          copy={reassign.copy}
          unassignedLabel={copy.unassigned}
          dir={reassign.dir}
          onPick={(trainer) => reassign.onPick(row, trainer)}
        />
      </div>
    );
  }
  return (
    <div role="cell" data-col="trainer" className="ct-cell">
      {face?.(row, 30)}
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
  const po = useListLook().po;
  if (state === 'none' && !po)
    return (
      <div role="cell" data-col="expiry" className="ct-cell">
        <span className="ct-trainer ct-muted">{copy.expiryNone}</span>
      </div>
    );
  if (po)
    return (
      <div role="cell" data-col="expiry" className="ct-cell">
        <PoTerm row={row} locale={locale} />
      </div>
    );
  const card = expiryCard(row, state, copy, locale, (value) =>
    dateOnly(value, locale),
  );
  // The last day with access, as in the client's own file.
  const end = accessEnd(row.effectiveExpiry);
  const date = end ? MONTH_DATE(locale).format(new Date(end.lastDay)) : null;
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
  const po = useListLook().po;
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
  if (po)
    return (
      <div role="cell" data-col="urgency" className="ct-cell">
        <PoUrgency row={row} locale={locale} />
      </div>
    );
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

/** Drawn again only when something of its own changed: a tick or a letter touches one row, not fifteen. */
const Row = memo(function Row({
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
  onToggle,
  showWorkspaceSubtext = false,
  ticks,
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
  onToggle: (id: string) => void;
  showWorkspaceSubtext?: boolean;
  ticks: boolean;
}) {
  const onToggleSelected = () => onToggle(row.clientId);
  const router = useRouter();
  const look = useListLook();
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
        ticks={ticks}
        key="client"
      />
    ),
    workspace: <WorkspaceCell row={row} preview={preview} key="workspace" />,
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
        action={
          rowAction && !showActionsCol ? rowAction(row, onMenuOpenChange) : null
        }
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
        data-life={look.po ? row.lifecycleState : undefined}
        data-client-id={row.clientId}
        data-mine={
          marker && (marker.mineScope || rowIsMine(row)) ? 'true' : undefined
        }
        aria-selected={ticks ? selected : undefined}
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
          if (preview) return;
          if (look.po) remember(row.clientId, event.currentTarget);
          const go = () =>
            router.push(look.client(row.clientId, row.workspaceId));
          if (look.leave) look.leave(event.currentTarget, go);
          else go();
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
            {look.aside?.(row)}
            {rowAction ? rowAction(row, onMenuOpenChange) : null}
          </div>
        ) : null}
      </div>
    </motion.div>
  );
});

type Phase = 'idle' | 'loading' | 'error';

/** What this list calls its columns, its filters and the time that is left. One word for one thing. */
const WAIT = ['Waiting', 'مستني إيه'],
  TERM = ['Subscription', 'الاشتراك'];
const wordsOf = (i: 0 | 1) => ({
  column: { urgency: WAIT[i]!, expiry: TERM[i]! },
  category: { urgency: WAIT[i]!, expiry: TERM[i]! },
  urgency: {
    HIGH: ['Late, or due in 24 hours', 'متأخر، أو خلال 24 ساعة'][i]!,
    MID: ['Due in 3 days', 'خلال 3 أيام'][i]!,
    LOW: ['Later, or nothing', 'بعدين، أو مفيش'][i]!,
  },
});
const WORDS = [wordsOf(0), wordsOf(1)] as const;
const wordsIn = (ar: boolean) => WORDS[ar ? 1 : 0];
/** This list goes without that column. */
const lacks = (without: readonly string[] | undefined, id: string) =>
  !!without?.includes(id);
const PHONE_PARTS = ['status', 'urgency', 'expiry'] as const;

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
  expiringHours: askedHours,
  viewer: given = null,
  initialMine = false,
  preview = false,
  look,
  picture,
  face,
  leave,
  aside,
  pack,
  sold,
  without,
  emptyBody,
  narrowest,
  initialLook,
  start,
  onRows,
  onShown,
  onSlow,
  recheck = false,
  hold = false,
  onSteps,
  canExport = false,
}: ClientsTableProps) {
  const port = useListPort();
  const router = useRouter();
  const own = look === 'po' ? port.own : undefined;
  const exports = port.can.plans !== false;
  const ticks = exports || !!port.chosen;
  const ownId = own?.id;
  const viewer = useMemo(
    () => (ownId ? { role: 'trainer' as const, userId: ownId } : given),
    [given, ownId],
  );
  const baseCopy = clientsTableCopy(locale);
  const trainerViewCopy =
    own?.words ?? (viewer ? clientsTrainerViewCopy(locale) : null);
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
  const ar = locale === 'ar';
  const columnLabels = useMemo(
    () =>
      look === 'po' ? { ...copy.columns, ...wordsIn(ar).column } : copy.columns,
    [ar, copy.columns, look],
  );
  const coarse = useCoarsePointer();
  const narrow = useMediaQuery(NARROW);
  const rowsRef = useRef<ClientDirectoryRow[]>(initialRows);
  const gymOf = useCallback(
    (clientId: string) =>
      rowsRef.current.find((item) => item.clientId === clientId)?.workspaceId,
    [],
  );
  const exporter = useClientExport({
    workspaceId,
    locale,
    resolveWorkspaceId: gymOf,
  });
  /** null where nobody can be added from this list. */
  const adding = useAddPeople();
  const [selectingAll, setSelectingAll] = useState(false);
  const [selectAllNotice, setSelectAllNotice] = useState<string | null>(null);
  const fmt = useCallback(
    (n: number) =>
      new Intl.NumberFormat(numberingLocale(locale), {
        useGrouping: look === 'po',
      }).format(n),
    [locale, look],
  );
  const reducedMotion = useReducedMotion();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const reduced = reducedMotion === true;
  /* Coming back from a client, the rows are simply where they were left. */
  const [returning] = useState(
    () =>
      look === 'po' &&
      typeof window !== 'undefined' &&
      !!sessionStorage.getItem('clients:last'),
  );
  /* The owners' list is opened all day long: its rows are simply there. */
  const allowRowIntro =
    look !== 'po' && hydrated && reducedMotion === false && !returning;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [rows, setRows] = useState(initialRows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const [pageIndex, setPageIndex] = useState(start?.page ?? 0);
  const [pageCursors, setPageCursors] = useState<PageStarts>(() =>
    start ? startsFrom(start) : initialCursor ? [null, initialCursor] : [null],
  );
  const [pageCounts, setPageCounts] = useState<number[]>(() =>
    start ? countsFrom(start.total) : [initialRows.length],
  );
  const [hasMoreBeyond, setHasMoreBeyond] = useState<boolean>(
    start ? false : Boolean(initialCursor),
  );
  const [phase, setPhase] = useState<Phase>('idle');
  /* A page that did not come. The one before it stays: its question is still the same. */
  const [lostPage, setLostPage] = useState<number | null>(null);
  const [gone, setGone] = useState<ListShown['gone']>(null);
  const [exporting, setExporting] = useState(false);
  const exportFrom = useRef<HTMLElement | null>(null);
  const top = useRef<HTMLDivElement>(null);
  /** Who gets the focus once the answer is there. */
  const land = useRef<'first' | 'last' | null>(null);
  const landAt = useRef<number | null>(null);
  const [sort, setSort] = useState<Sort>(initialSort);
  /* Chosen by hand: it holds, also over how well somebody fits the words. */
  const [picked, setPicked] = useState(port.ranks && start?.picked === true);
  const [chips, setChips] = useState<string[]>(start?.tokens ?? []);
  /* What is being typed counts as a word after a short rest. */
  const [typed, setTyped] = useState('');
  const { blank } = port;
  const tokens = useMemo(
    () => addSearchToken(chips, blank?.(typed) ? '' : typed),
    [blank, chips, typed],
  );
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setTokens = useCallback(
    (next: string[]) => {
      if (rest.current) clearTimeout(rest.current);
      setTyped('');
      setChips(blank ? next.filter((word) => !blank(word)) : next);
    },
    [blank],
  );
  /* No order was chosen: whoever fits the words best stands first. */
  const best = !!port.ranks && !picked && tokens.length > 0;
  const onType = useCallback((text: string) => {
    if (rest.current) clearTimeout(rest.current);
    rest.current = setTimeout(() => setTyped(text.trim()), 250);
  }, []);
  useEffect(
    () => () => {
      if (rest.current) clearTimeout(rest.current);
    },
    [],
  );
  const [filters, setFilters] = useState<FilterState>(() =>
    start
      ? start.filters
      : viewer && initialMine
        ? { ...EMPTY_FILTERS, trainerIds: [viewer.userId] }
        : EMPTY_FILTERS,
  );
  /* The longer window belongs to the filter it came with. */
  const expiringHours =
    look !== 'po' || filters.status.includes('expiring')
      ? askedHours
      : undefined;
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => {
    if (
      look !== 'po' ||
      !ticks ||
      typeof window === 'undefined' ||
      !sessionStorage.getItem('clients:last')
    )
      return new Set();
    try {
      return new Set(
        JSON.parse(
          sessionStorage.getItem('clients:ticked') ?? '[]',
        ) as string[],
      );
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    if (look === 'po' && ticks)
      sessionStorage.setItem('clients:ticked', JSON.stringify([...selected]));
  }, [look, selected, ticks]);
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
    plain: look === 'po' ? initialLook : null,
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
    port
      .packages({ workspaceId })
      .then((result) => {
        if (live && result.status === 'ok')
          setOptions({ packages: result.packages, trainers: result.trainers });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [options, port, preview, workspaceId]);

  useEffect(() => {
    if (preview || !workspaceId) return;
    if (trainerState.status === 'ok') return;
    let live = true;
    port
      .coaches({ workspaceId })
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
  }, [port, preview, trainerState.status, workspaceId]);

  useEffect(() => {
    leaving = 0;
  }, []);

  /* One request path for query changes and server page changes; a sequence number drops stale answers. */
  const seq = useRef(0);
  const pageSeq = useRef(0);
  const request = useCallback(
    (cursorValue: string | null) => ({
      /* The Platform Owner asks over every gym and may hold the question to one; everybody else asks about their own. */
      workspaceId: look === 'po' && port.can.gyms ? null : workspaceId,
      searchTokens: tokens,
      filters: {
        ...toRequestFilters(filters, packageGroups),
        ...(expiringHours ? { expiringHours } : {}),
        ...(look === 'po' && port.can.gyms && workspaceId
          ? { workspaceIds: [workspaceId] }
          : {}),
      },
      sort,
      ...(port.ranks ? { ranked: !picked } : {}),
      page: { limit: CLIENTS_PAGE_SIZE, cursor: cursorValue },
    }),
    [
      expiringHours,
      filters,
      look,
      packageGroups,
      picked,
      port,
      sort,
      tokens,
      workspaceId,
    ],
  );

  /* The question the rows answer. For a moment after a letter it is still the one before. */
  const [answered, setAnswered] = useState(() => JSON.stringify(request(null)));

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
          const result = await port.page(request(next));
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
    [port, preview, request],
  );

  useEffect(() => {
    if (preview) return;
    if (!initialCursor || start) return;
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
    setLostPage(null);
    setGone(null);
    setSelectAllNotice(null);
    setPageIndex(0);
    setPageCursors([null]);
    setPageCounts([]);
    setHasMoreBeyond(false);
    try {
      const question = request(null);
      /* The owners' list knows at once how many pages there are; the trainer's looks ahead page by page. */
      const opened = look === 'po' ? await port.open(question, 0) : null,
        place = opened?.status === 'ok' ? opened : null,
        result = !opened
          ? await port.page(question)
          : opened.status === 'ok'
            ? {
                status: opened.status,
                rows: opened.rows,
                nextCursor: opened.after,
              }
            : { status: opened.status };
      if (mine !== seq.current) return;
      setAnswered(JSON.stringify(question));
      if (result.status !== 'ok') {
        setPhase('error');
        return;
      }
      const nextCursors: (string | null)[] = result.nextCursor
        ? [null, result.nextCursor]
        : [null];
      const nextCounts = place ? countsFrom(place.total) : [result.rows.length];
      setRows(result.rows);
      setPageIndex(0);
      setPageCursors(place ? startsFrom(place) : nextCursors);
      setPageCounts(nextCounts);
      setHasMoreBeyond(!place && Boolean(result.nextCursor));
      setPhase('idle');
      const many = place?.total ?? result.rows.length;
      setAnnounce(
        many === 1 && look === 'po'
          ? ar
            ? 'لقينا عميل واحد'
            : '1 client found'
          : fill(copy.grid.resultsUpdated, { n: fmt(many) }),
      );
      if (result.nextCursor && !place) {
        void discoverPages(mine, result.nextCursor, nextCursors, nextCounts);
      }
    } catch {
      if (mine === seq.current) {
        setAnswered(JSON.stringify(request(null)));
        setPhase('error');
      }
    }
  }, [
    ar,
    copy.grid.resultsUpdated,
    discoverPages,
    fmt,
    look,
    port,
    preview,
    request,
  ]);

  /* Asks again only when the question is another one: not on opening, where the page brought its own answer. */
  const asked = useRef(JSON.stringify(request(null)));
  useEffect(() => {
    const question = JSON.stringify(request(null));
    if (asked.current === question) return;
    asked.current = question;
    void loadFirst();
    // loadFirst changes with the query; this effect is the single "query changed" trigger
  }, [loadFirst, request]);

  /* Somebody was added from the window over this list: the same page of the same question again, without a word. What is
     selected, where one stands and where the hand is stay as they are. */
  const came = adding?.came ?? 0;
  const had = useRef(came);
  const reload = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    reload.current = async () => {
      const mine = seq.current,
        page = pageSeq.current;
      const now = await port.open(request(null), pageIndex).catch(() => null);
      if (
        now?.status !== 'ok' ||
        mine !== seq.current ||
        page !== pageSeq.current
      )
        return;
      setRows(now.rows);
      setPageIndex(now.page);
      setPageCursors((prev) => startsFrom(now, prev));
      setPageCounts(countsFrom(now.total));
    };
  });
  useEffect(() => {
    if (had.current === came || preview) return;
    had.current = came;
    void reload.current();
  }, [came, preview]);

  const goToPage = useCallback(
    async (targetIndex: number) => {
      if (preview) return;
      if (phase === 'loading' || targetIndex === pageIndex) return;
      if (targetIndex < 0 || targetIndex >= pageCursors.length) return;
      const targetCursor = pageCursors[targetIndex];
      const queryMine = seq.current;
      const pageMine = ++pageSeq.current;
      const lose = () => {
        land.current = null;
        if (look === 'po') {
          setLostPage(targetIndex);
          setPhase('idle');
        } else setPhase('error');
      };
      setPhase('loading');
      setLostPage(null);
      try {
        /* A page nobody stood beside yet is asked for by its number, and says where it begins. */
        if (targetCursor === undefined) {
          const far = await port.open(request(null), targetIndex);
          if (queryMine !== seq.current || pageMine !== pageSeq.current) return;
          if (far.status !== 'ok') {
            lose();
            return;
          }
          setRows(far.rows);
          setPageIndex(far.page);
          setPageCursors((prev) => startsFrom(far, prev));
          setPageCounts(countsFrom(far.total));
          setPhase('idle');
          return;
        }
        const result = await port.page(request(targetCursor));
        if (queryMine !== seq.current || pageMine !== pageSeq.current) return;
        if (result.status !== 'ok') {
          lose();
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
        if (queryMine === seq.current && pageMine === pageSeq.current) lose();
      }
    },
    [look, pageCursors, pageIndex, phase, port, preview, request],
  );
  /* From under the list to the new page's first client. */
  const turnTo = useCallback(
    (index: number) => {
      void goToPage(index);
      if ((top.current?.getBoundingClientRect().top ?? 0) < 0)
        top.current?.scrollIntoView({ block: 'start' });
    },
    [goToPage],
  );
  useEffect(() => {
    if (!onSteps) return;
    onSteps((d) => {
      const to = pageIndex + d;
      if (phase !== 'idle' || to < 0 || to >= pageCursors.length) return false;
      land.current = d > 0 ? 'first' : 'last';
      void goToPage(to);
      return true;
    });
    return () => onSteps(null);
  }, [goToPage, onSteps, pageCursors.length, pageIndex, phase]);
  const step = useCallback(() => {
    const all = top.current?.querySelectorAll<HTMLElement>(
      '.ct-body .ct-row .ct-name',
    );
    (land.current === 'last' ? all?.[all.length - 1] : all?.[0])?.focus();
    land.current = null;
  }, []);
  const question = JSON.stringify(request(null));
  useEffect(() => {
    const n = landAt.current;
    if (n === null) return;
    landAt.current = null;
    const all = top.current?.querySelectorAll<HTMLElement>('.ct-body .ct-name');
    all?.[Math.min(n, all.length - 1)]?.focus({ preventScroll: true });
  }, [rows]);
  useEffect(() => {
    if (land.current && phase === 'idle' && asked.current === question) step();
  }, [phase, question, rows, step]);

  /* The same page, asked again. Whoever left the list is named, and the focus goes to who stands there now. */
  const again = useCallback(async () => {
    const mine = seq.current,
      pageMine = pageSeq.current,
      was = rowsRef.current;
    /* When the list got shorter than this page, its last one answers. */
    const place = await port.open(request(null), pageIndex).catch(() => null);
    if (
      mine !== seq.current ||
      pageMine !== pageSeq.current ||
      place?.status !== 'ok'
    )
      return;
    const fresh = place.rows,
      at = place.page;
    const marked = document.querySelector<HTMLElement>('.ct-po [data-back]'),
      id = marked?.dataset.clientId,
      n = was.findIndex((x) => x.clientId === id);
    const left = n >= 0 && !fresh.some((x) => x.clientId === id);
    setRows(fresh);
    setPageIndex(at);
    setPageCursors(startsFrom(place));
    setPageCounts(countsFrom(place.total));
    if (left) {
      setGone({ id: id!, name: displayName(was[n]!) });
      landAt.current = n;
    }
  }, [pageIndex, port, request]);
  useEffect(() => {
    if (recheck) void again();
    // Once, on coming back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Everybody seen on this visit, and where they stood in the list. */
  const met = useRef(new Map<string, { row: ClientDirectoryRow; n: number }>());
  useEffect(() => {
    rows.forEach((row, i) =>
      met.current.set(row.clientId, {
        row,
        n: pageIndex * CLIENTS_PAGE_SIZE + i,
      }),
    );
  }, [pageIndex, rows]);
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
        const result = await port.page(request(next));
        if (queryMine !== seq.current) return;
        if (result.status !== 'ok') {
          partial = true;
          break;
        }
        for (const row of result.rows) {
          ids.add(row.clientId);
          met.current.set(row.clientId, { row, n: ids.size });
        }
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
    port,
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
        const result = await port.reassign({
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
    [port, preview, workspaceId],
  );

  const runExport = exporter.run;
  const rowAction = useCallback(
    (row: ClientDirectoryRow, onOpenChange: (open: boolean) => void) =>
      preview ? null : (
        <RowActions
          clientId={row.clientId}
          workspaceId={row.workspaceId ?? null}
          name={displayName(row)}
          locale={locale}
          dir={dir}
          copy={actionsCopy}
          tableCopy={copy}
          onExport={
            exports
              ? (id, kind, format) => void runExport([id], kind, format)
              : undefined
          }
          onOpenChange={onOpenChange}
        />
      ),
    [actionsCopy, copy, dir, exports, locale, preview, runExport],
  );

  const toggleRow = useCallback(
    (id: string) => setSelected((current) => toggleSelected(current, id)),
    [],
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
      if (port.ranks) setPicked(true);
      setSort((current) => {
        const next = best
          ? { field, direction: 'asc' as const }
          : nextSort(current, field);
        if (!preview) {
          if (look === 'po') return next;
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
    [best, look, port.ranks, preview],
  );

  const fits = look === 'po' && !!initialLook;
  const renderedColumns = useMemo(() => {
    const here = without
      ? layout.columns.filter((column) => !lacks(without, column.id))
      : layout.columns;
    const columns =
      narrow && platformMode
        ? here.filter((column) => column.id !== 'workspace')
        : here;
    return fits ? fitColumns(columns, initialLook!, narrowest) : columns;
  }, [
    fits,
    initialLook,
    layout.columns,
    narrow,
    narrowest,
    platformMode,
    without,
  ]);
  const columnIds = useMemo(
    () => renderedColumns.map((column) => column.id),
    [renderedColumns],
  );
  /* The trainer's list opens a row's actions over the day somebody joined; the owners' keeps them in their own place at the end. */
  const showActionsCol = look === 'po' || !columnIds.includes('joined');
  const template = useMemo(() => {
    if (fits) return fitTemplate(renderedColumns, showActionsCol);
    const base = gridTemplate(renderedColumns);
    return showActionsCol ? `${base} minmax(108px, auto)` : base;
  }, [fits, renderedColumns, showActionsCol]);
  const minWidth = useMemo(
    () =>
      tableMinWidth(renderedColumns) + (showActionsCol ? 108 + GRID_GAP : 0),
    [renderedColumns, showActionsCol],
  );
  const rowIds = useMemo(() => rows.map((row) => row.clientId), [rows]);
  const allState = selectAllState(selected, rowIds);
  const filtered = tokens.length > 0 || activeFilterCount(filters) > 0;
  /* Nothing is asked but "mine". */
  const onlyMine =
    !!own &&
    !tokens.length &&
    filters.trainerIds.length > 0 &&
    activeFilterCount(filters) === filters.trainerIds.length;
  const hidden = useMemo<readonly FilterCategory[]>(
    () => [
      ...(own || lacks(without, 'trainer') ? (['trainerIds'] as const) : []),
      ...(lacks(without, 'urgency') ? (['urgency'] as const) : []),
    ],
    [own, without],
  );
  const busy = phase === 'loading';
  useEffect(() => {
    if (!busy) return;
    const wait = setTimeout(() => onSlow?.(true), 350);
    return () => {
      clearTimeout(wait);
      onSlow?.(false);
    };
  }, [busy, onSlow]);
  const loading = useRef(busy);
  useEffect(() => {
    loading.current = busy;
  }, [busy]);
  const totalPages = Math.max(1, pageCursors.length);
  const knownTotal = pageCounts.reduce((sum, n) => sum + (n ?? 0), 0);
  const { start: rangeStart, end: rangeEnd } = clientPageRange(
    pageIndex,
    rows.length,
  );
  const displayTotal = Math.max(knownTotal, rangeEnd);

  /* Whose clients these are is not a filter somebody clears by the way. */
  const clearFilters = useCallback(
    () =>
      setFilters((current) =>
        own
          ? { ...EMPTY_FILTERS, trainerIds: current.trainerIds }
          : EMPTY_FILTERS,
      ),
    [own],
  );
  const clearAll = useCallback(() => {
    setTokens([]);
    clearFilters();
  }, [clearFilters, setTokens]);

  /* TP-PO-1 R1: trainer mode — "My clients" is the self-only Assignment filter, also exposed as a scope switch. */
  const address = useMemo(
    () => ({
      tokens,
      filters,
      sort,
      page: pageIndex,
      within: expiringHours,
      ...(picked ? { picked: true as const } : {}),
    }),
    [expiringHours, filters, pageIndex, picked, sort, tokens],
  );
  useEffect(() => {
    if (look !== 'po' || preview || hold) return;
    if (Date.now() - leaving < 8_000) return;
    const params = writeListAddress(
      new URLSearchParams(window.location.search),
      address,
      DEFAULT_SORT,
    ).toString();
    const next = `${window.location.pathname}${params ? `?${params}` : ''}`;
    if (next !== window.location.pathname + window.location.search)
      window.history.replaceState(null, '', next);
  }, [address, hold, look, preview]);
  useEffect(() => {
    if (phase === 'loading' || hold || answered !== question) return;
    onShown?.({
      failed: phase === 'error',
      address,
      rows,
      page: pageIndex,
      start: pageCursors[pageIndex] ?? null,
      after: pageCursors[pageIndex + 1] ?? null,
      total: pageCounts.reduce((sum, n) => sum + (n ?? 0), 0),
      gone,
    });
  }, [
    address,
    answered,
    gone,
    hold,
    onShown,
    pageCounts,
    pageCursors,
    pageIndex,
    phase,
    question,
    rows,
  ]);
  const links = useMemo<ListLook>(() => {
    if (look !== 'po') return PLAIN;
    const list = writeListAddress(
      new URLSearchParams(workspaceId ? { workspace: workspaceId } : {}),
      address,
      DEFAULT_SORT,
    ).toString();
    const names = rows.map((row) => displayName(row));
    return {
      po: true,
      many: !workspaceId,
      picture,
      face,
      leave,
      ...(aside ? { aside } : {}),
      ...(pack ? { pack } : {}),
      ...(sold ? { sold } : {}),
      ...(port.airy ? { airy: true } : {}),
      ...(own ? { own: own.words } : {}),
      twins: new Set(names.filter((n, i) => names.indexOf(n) !== i)),
      client: (id, ws, target = 'overview') => {
        const q = new URLSearchParams();
        if (target !== 'overview') q.set('tab', target);
        if (ws ?? workspaceId) q.set('workspace', (ws ?? workspaceId)!);
        if (list) q.set('list', list);
        return `/clients/${id}?${q}`;
      },
      /* The same question, asked of that one gym: the search and the filters stay. */
      workspace: (id) => {
        const q = writeListAddress(
          new URLSearchParams({ workspace: id }),
          { ...address, filters: { ...filters, workspaceIds: [] }, page: 0 },
          DEFAULT_SORT,
        );
        return `/clients?${q}`;
      },
    };
  }, [
    address,
    aside,
    face,
    filters,
    leave,
    look,
    own,
    pack,
    picture,
    port.airy,
    rows,
    sold,
    workspaceId,
  ]);
  useEffect(() => {
    if (rows.length) onRows?.(rows.map((row) => row.clientId));
  }, [onRows, rows]);
  /* Back from a client: the row that was opened is where the eyes and the keyboard are. */
  useEffect(() => {
    if (look !== 'po') return;
    const id = sessionStorage.getItem('clients:last');
    if (!id) return;
    sessionStorage.removeItem('clients:last');
    const link = document.querySelector<HTMLElement>(
      `[data-client-id="${CSS.escape(id)}"] .ct-name`,
    );
    link?.closest('.ct-row')?.setAttribute('data-back', '');
    link?.focus({ preventScroll: true });
    const y = Number(sessionStorage.getItem('clients:y') ?? NaN);
    sessionStorage.removeItem('clients:y');
    const row = link?.closest('.ct-row');
    if (row && Number.isFinite(y))
      window.scrollBy(0, row.getBoundingClientRect().top - y);
    link?.scrollIntoView({ block: 'nearest' });
  }, [look]);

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
      /* The owners' look writes the whole address by itself. */
      if (look === 'po') return;
      const params = new URLSearchParams(window.location.search);
      if (mine) params.delete('scope');
      else params.set('scope', 'all');
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}?${params.toString()}`,
      );
    },
    [look, preview, viewer],
  );
  const openChosen = useCallback(() => {
    const at = (id: string) => met.current.get(id)?.n ?? Infinity;
    /* In the order of the list, not of ticking. */
    const who = [...selected]
      .sort((a, b) => at(a) - at(b) || 0)
      .map((id) => {
        const row = met.current.get(id)?.row;
        return {
          id,
          name: row ? displayName(row) : '',
          ws: row?.workspaceId ?? workspaceId,
        };
      });
    if (!who[0] || !port.chosen || preview) return;
    const [path, query] = links.client(who[0].id, who[0].ws).split('?'),
      q = new URLSearchParams(query);
    q.set('list', `${q.get('list') ?? ''}&${port.chosen.keep(who)}`);
    leaving = Date.now();
    sessionStorage.setItem('clients:last', who[0].id);
    router.push(`${path}?${q}`);
  }, [links, port, preview, router, selected, workspaceId]);
  /* The filters in the words of their own chips, for the export's description. */
  const filterLabels = useMemo(
    () => [
      ...filters.workspaceIds.map(
        (id) => workspaces?.find((w) => w.id === id)?.name ?? id,
      ),
      ...filters.status.map((v) => copy.status[v]),
      ...filters.packageIds.map(
        (id) => options?.packages.find((g) => g.key === id)?.name ?? id,
      ),
      ...filters.trainerIds.map(
        (id) =>
          trainerState.trainers.find((t) => t.id === id)?.name ??
          copy.unassigned,
      ),
      ...filters.expiry.map((v) => copy.toolbar.expiryOption[v]),
      ...filters.urgency.map((v) =>
        look === 'po' ? wordsIn(ar).urgency[v] : copy.urgencyLevel[v],
      ),
    ],
    [ar, copy, filters, look, options, trainerState.trainers, workspaces],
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
    <ListLookContext.Provider value={links}>
      <Tooltip.Provider delayDuration={120} skipDelayDuration={300}>
        <div
          className={look === 'po' ? 'ct-po' : 'contents'}
          data-own={own ? '' : undefined}
          ref={top}
        >
          <ClientsToolbar
            copy={copy}
            locale={locale}
            dir={dir}
            tokens={chips}
            onTokensChange={setTokens}
            {...(look === 'po'
              ? {
                  search: (
                    <SearchWords
                      words={chips}
                      onWords={setTokens}
                      onType={onType}
                      onDone={() => {
                        land.current = 'first';
                        /* The answer may be here already. */
                        setTimeout(() => {
                          if (land.current && !loading.current) step();
                        }, 0);
                      }}
                      hint={
                        own?.words.hint ??
                        (ar ? 'اسم أو يوزر' : 'Name or username')
                      }
                      most={own ? MAX_TOKEN_LENGTH : undefined}
                      composed={!!own}
                      copy={copy}
                    />
                  ),
                  words: wordsIn(ar),
                  soonDays: expiringHours && Math.round(expiringHours / 24),
                  phone: (
                    <PhoneTools
                      locale={locale}
                      sort={sort}
                      best={best}
                      onSort={onSort}
                      parts={
                        without
                          ? PHONE_PARTS.filter((id) => !lacks(without, id))
                          : PHONE_PARTS
                      }
                      labels={columnLabels}
                      isVisible={layout.isVisible}
                      onToggle={layout.toggleVisible}
                      onReset={() => void layout.reset()}
                      resetDisabled={layout.isDefault}
                      resetLabel={copy.toolbar.resetLayout}
                      onImport={
                        canAdd && adding && workspaceId && !preview
                          ? (from) => adding?.open('sheet', from)
                          : undefined
                      }
                      onExport={
                        canExport && !preview
                          ? (from) => {
                              exportFrom.current = from;
                              setExporting(true);
                            }
                          : undefined
                      }
                    />
                  ),
                }
              : {})}
            scope={own ? scopeSwitch : undefined}
            without={hidden}
            filters={own ? { ...filters, trainerIds: [] } : filters}
            onToggleFilter={(category: FilterCategory, value: string) =>
              setFilters((current) => toggleFilter(current, category, value))
            }
            onRemoveFilter={(category: FilterCategory, value: string) =>
              setFilters((current) => removeFilter(current, category, value))
            }
            onClearFilters={clearFilters}
            packages={options?.packages ?? []}
            trainers={trainerState.trainers}
            trainerUnassignedCount={trainerState.unassignedCount}
            trainerStatus={trainerState.status}
            workspaces={platformMode ? workspaces : undefined}
            columnIds={
              platformMode
                ? COLUMN_IDS
                : COLUMN_IDS.filter(
                    (id) => id !== 'workspace' && !lacks(without, id),
                  )
            }
            layout={layout}
            actionsExtra={
              (own ? null : scopeSwitch) ?? (
                <>
                  {canAdd && adding && Boolean(workspaceId) && !preview ? (
                    <button
                      type="button"
                      className="ct-tool"
                      aria-haspopup="dialog"
                      onPointerEnter={adding.near}
                      onClick={(e) =>
                        adding.open('sheet', e.currentTarget, !e.detail)
                      }
                    >
                      <Upload size={16} aria-hidden="true" />
                      {actionsCopy.import.button}
                    </button>
                  ) : null}
                  {canExport && !preview ? (
                    <button
                      type="button"
                      className="ct-tool"
                      data-export
                      onClick={(event) => {
                        exportFrom.current = event.currentTarget;
                        setExporting(true);
                      }}
                    >
                      <Download size={16} aria-hidden="true" />
                      {ar ? 'تصدير CSV' : 'Export CSV'}
                    </button>
                  ) : null}
                </>
              )
            }
          />
          <div
            className="ct-scroll"
            data-none={
              rows.length === 0 && phase === 'idle' && !filtered
                ? ''
                : undefined
            }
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
              data-long={
                rows.some((r) => r.lifecycleState === 'awaiting_activation') ||
                undefined
              }
              dir={dir}
              style={
                {
                  '--ct-cols': template,
                  '--ct-min': fits ? 'min-content' : `${minWidth}px`,
                  '--ct-gap': `${GRID_GAP}px`,
                } as CSSProperties
              }
            >
              <div role="rowgroup">
                <div role="row" className="ct-row ct-head">
                  {renderedColumns.map((column, index) => {
                    const label = columnLabels[column.id];
                    const active = !best && column.sort === sort.field;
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
                        {pinned && !ticks ? null : pinned ? (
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
                {busy && !(look === 'po' && rows.length) ? (
                  <SkeletonRows
                    columnIds={columnIds}
                    showActionsCol={showActionsCol}
                  />
                ) : null}
                {((busy && !(look === 'po' && rows.length)) || phase === 'error'
                  ? []
                  : rows
                ).map((row) => (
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
                      onToggle={toggleRow}
                      ticks={ticks}
                    />
                  </Fragment>
                ))}
              </motion.div>
            </div>
            {phase === 'error' ? (
              <div className="ct-state" role="alert" data-testid="table-error">
                <p className="ct-state-title">{copy.fetchErrorTitle}</p>
                <p className="ct-state-body">
                  {look === 'po'
                    ? ar
                      ? 'البحث والفلاتر زي ما هي.'
                      : 'Your search and filters are still here.'
                    : copy.grid.fetchError}
                </p>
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
                body={emptyBody}
              />
            ) : rows.length === 0 && phase === 'idle' && onlyMine ? (
              <div
                className="ct-state"
                role="status"
                data-testid="table-no-own"
              >
                <p className="ct-state-title">{own!.words.none.title}</p>
                <p className="ct-state-body">{own!.words.none.body}</p>
                <button
                  type="button"
                  className="ct-more"
                  onClick={() => setMineScope(false)}
                >
                  {own!.words.none.all}
                </button>
              </div>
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
                    {look !== 'po' || !tokens.length
                      ? copy.toolbar.clearFilters
                      : activeFilterCount(filters) >
                          (own ? filters.trainerIds.length : 0)
                        ? ar
                          ? 'امسح البحث والفلاتر'
                          : 'Clear search and filters'
                        : ar
                          ? 'امسح البحث'
                          : 'Clear the search'}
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
                <span
                  data-testid="selected-count"
                  className="ct-selected-count"
                >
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
            {lostPage !== null ? (
              <span className="ct-lost" role="alert">
                {ar
                  ? `صفحة ${fmt(lostPage + 1)} ما اتحملتش.`
                  : `Page ${fmt(lostPage + 1)} didn’t load.`}
                <button type="button" onClick={() => turnTo(lostPage)}>
                  {copy.retry}
                </button>
              </span>
            ) : null}
            {look === 'po' ? (
              phase !== 'error' && totalPages > 1 ? (
                <Pager
                  page={pageIndex}
                  pages={totalPages}
                  busy={busy}
                  onPage={turnTo}
                  locale={locale}
                />
              ) : null
            ) : phase !== 'error' && totalPages > 1 ? (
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
          {exporting ? (
            <ExportClients
              locale={locale}
              request={request(null)}
              pageIds={rowIds}
              selectedIds={selected}
              chips={filterLabels}
              tokens={tokens}
              scopeName={
                workspaceId
                  ? (workspaces?.find((w) => w.id === workspaceId)?.name ??
                    null)
                  : null
              }
              open
              onOpenChange={setExporting}
              returnTo={exportFrom}
            />
          ) : null}
          <ExportStatus
            state={exporter.state}
            copy={actionsCopy}
            fmt={fmt}
            onDismiss={exporter.dismiss}
          />
          {ticks ? (
            <SelectionBar
              wide={look === 'po'}
              allLabel={fmt(displayTotal)}
              plansLabel={
                look === 'po'
                  ? locale === 'ar'
                    ? 'تصدير الخطط'
                    : 'Export plans'
                  : undefined
              }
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
              act={
                port.chosen && !exports
                  ? {
                      label: port.chosen.label(selected.size),
                      run: openChosen,
                    }
                  : undefined
              }
            />
          ) : null}
          <div className="sr-only" role="status" aria-live="polite">
            {busy ? copy.updating : announce} {layout.message}
            {layout.saveState === 'error' ? copy.toolbar.layoutSaveError : ''}
          </div>
        </div>
      </Tooltip.Provider>
    </ListLookContext.Provider>
  );
}
