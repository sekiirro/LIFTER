/**
 * S91 P04b Clients table layout engine (pure): column visibility, order and width, the per-user
 * persistence shape (client_table_preferences) and the CSS grid tracks. No React, no I/O.
 *
 * Decision (PO-DECISION-NEEDED P04b-1): the Client column is the row identity and stays pinned
 * (always visible, always first). Every other column can be hidden, reordered and resized.
 */
import {
  CLIENT_COLUMNS,
  type ClientsColumnId,
  type ColumnDef,
} from './table-columns';

export type LayoutColumn = {
  id: ClientsColumnId;
  visible: boolean;
  width: number;
  order: number;
};
export type ClientTablePreferencesShape = {
  columns: { id: string; visible: boolean; width: number; order: number }[];
};

/** Backend column ids (lib/client-directory/preferences.ts COLUMN_IDS) differ for the identity column. */
export const PREF_ID: Record<ClientsColumnId, string> = {
  client: 'name',
  workspace: 'workspace',
  status: 'status',
  package: 'package',
  trainer: 'trainer',
  expiry: 'expiry',
  urgency: 'urgency',
  joined: 'joined',
};
const FROM_PREF_ID = Object.fromEntries(
  Object.entries(PREF_ID).map(([id, pref]) => [pref, id]),
) as Record<string, ClientsColumnId>;

export const PINNED_COLUMN: ClientsColumnId = 'client';
/** Backend accepts 48..720; the UI never goes below a readable minimum. */
export const MAX_WIDTH = 720;
export const MIN_WIDTH: Record<ClientsColumnId, number> = {
  client: 140,
  workspace: 108,
  status: 96,
  package: 96,
  trainer: 96,
  expiry: 120,
  urgency: 96,
  joined: 88,
};
/** Default width = the flexible track's minimum (a column at its default width stays fluid). */
export const DEFAULT_WIDTH: Record<ClientsColumnId, number> =
  Object.fromEntries(
    CLIENT_COLUMNS.map((column) => [column.id, column.min]),
  ) as Record<ClientsColumnId, number>;

export const COLUMN_IDS: readonly ClientsColumnId[] = CLIENT_COLUMNS.map(
  (column) => column.id,
);

export function defaultLayout(includeWorkspace = false): LayoutColumn[] {
  return COLUMN_IDS.filter((id) => includeWorkspace || id !== 'workspace').map(
    (id, order) => ({
      id,
      visible: true,
      width: DEFAULT_WIDTH[id],
      order,
    }),
  );
}

export function clampWidth(id: ClientsColumnId, width: number): number {
  const value = Number.isFinite(width) ? Math.round(width) : DEFAULT_WIDTH[id];
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH[id], value));
}

/** Layout sorted by `order`, with the pinned column forced first and visible. */
function sorted(layout: readonly LayoutColumn[]): LayoutColumn[] {
  const rest = [...layout]
    .filter((column) => column.id !== PINNED_COLUMN)
    .sort((a, b) => a.order - b.order);
  const pinned = layout.find((column) => column.id === PINNED_COLUMN);
  const ordered = [
    { ...(pinned ?? defaultLayout()[0]!), visible: true },
    ...rest,
  ];
  return ordered.map((column, order) => ({ ...column, order }));
}

/** Server preferences -> layout. Anything missing or invalid falls back to the default for that column. */
export function layoutFromPreferences(
  prefs: ClientTablePreferencesShape | null | undefined,
  includeWorkspace = false,
): LayoutColumn[] {
  if (!prefs || !Array.isArray(prefs.columns))
    return defaultLayout(includeWorkspace);
  const base = defaultLayout(includeWorkspace);
  const byId = new Map<ClientsColumnId, LayoutColumn>();
  for (const stored of prefs.columns) {
    const id = FROM_PREF_ID[stored?.id as string];
    if (!id || typeof stored.visible !== 'boolean') continue;
    byId.set(id, {
      id,
      visible: stored.visible,
      width: clampWidth(id, stored.width),
      order: Number.isFinite(stored.order) ? stored.order : base.length,
    });
  }
  return sorted(base.map((column) => byId.get(column.id) ?? column));
}

export function layoutToPreferences(
  layout: readonly LayoutColumn[],
): ClientTablePreferencesShape {
  return {
    columns: sorted(layout)
      .filter((column) => column.id !== 'workspace')
      .map((column, order) => ({
        id: PREF_ID[column.id],
        visible: column.visible,
        width: clampWidth(column.id, column.width),
        order,
      })),
  };
}

export function visibleColumns(
  layout: readonly LayoutColumn[],
): LayoutColumn[] {
  return sorted(layout).filter((column) => column.visible);
}

export function isDefaultLayout(
  layout: readonly LayoutColumn[],
  includeWorkspace = false,
): boolean {
  const base = defaultLayout(includeWorkspace);
  const current = sorted(layout);
  return base.every((column, index) => {
    const other = current[index];
    return (
      other?.id === column.id &&
      other.visible === column.visible &&
      other.width === column.width
    );
  });
}

export function setColumnVisible(
  layout: readonly LayoutColumn[],
  id: ClientsColumnId,
  visible: boolean,
): LayoutColumn[] {
  if (id === PINNED_COLUMN) return sorted(layout);
  return sorted(layout.map((c) => (c.id === id ? { ...c, visible } : c)));
}

export function setColumnWidth(
  layout: readonly LayoutColumn[],
  id: ClientsColumnId,
  width: number,
): LayoutColumn[] {
  return sorted(
    layout.map((c) =>
      c.id === id ? { ...c, width: clampWidth(id, width) } : c,
    ),
  );
}

/**
 * Moves `id` so it sits at `toVisibleIndex` among the VISIBLE columns (0 = first). The pinned column
 * cannot move and nothing can move before it. Hidden columns keep their relative position.
 */
export function moveColumn(
  layout: readonly LayoutColumn[],
  id: ClientsColumnId,
  toVisibleIndex: number,
): LayoutColumn[] {
  const current = sorted(layout);
  if (id === PINNED_COLUMN) return current;
  const visible = current.filter((c) => c.visible);
  const from = visible.findIndex((c) => c.id === id);
  if (from === -1) return current;
  const target = Math.max(1, Math.min(visible.length, toVisibleIndex));
  const without = visible.filter((c) => c.id !== id);
  const insertAt = from < target ? target - 1 : target;
  const ahead = without[Math.max(0, insertAt - 1)];
  const behind = without[insertAt];
  // Rebuild the full order: take the full list without `id`, then insert before `behind`
  // (or after `ahead` when appended at the end).
  const full = current.filter((c) => c.id !== id);
  const moving = current.find((c) => c.id === id)!;
  let index: number;
  if (behind) index = full.findIndex((c) => c.id === behind.id);
  else index = full.findIndex((c) => c.id === ahead!.id) + 1;
  full.splice(index, 0, moving);
  return full.map((c, order) => ({ ...c, order }));
}

/** Keyboard / drag helper: move one visible position toward the start (-1) or end (+1). */
export function stepColumn(
  layout: readonly LayoutColumn[],
  id: ClientsColumnId,
  delta: -1 | 1,
): LayoutColumn[] {
  const visible = visibleColumns(layout);
  const from = visible.findIndex((c) => c.id === id);
  if (from === -1) return sorted(layout);
  return moveColumn(layout, id, delta === -1 ? from - 1 : from + 2);
}

/* ---- grid ---- */

export type ResolvedColumn = ColumnDef & { width: number; fluid: boolean };

const BY_ID = new Map(CLIENT_COLUMNS.map((column) => [column.id, column]));

/** A column at its default width stays fluid (`minmax(min, fr)`); a resized one is a fixed pixel track. */
export function resolveColumns(
  layout: readonly LayoutColumn[],
): ResolvedColumn[] {
  return visibleColumns(layout).map((column) => {
    const def = BY_ID.get(column.id)!;
    const fluid = column.width === DEFAULT_WIDTH[column.id];
    return {
      ...def,
      width: column.width,
      fluid,
      track: fluid ? def.track : `${column.width}px`,
      min: fluid ? def.min : column.width,
    };
  });
}

/** The narrowest a first look still reads at. The styles lower these on a small laptop (`--fit-*`, by the list's own width). */
const FIT_WIDTH: Record<ClientsColumnId, number> = {
  client: 256,
  workspace: 130,
  status: 104,
  package: 140,
  trainer: 140,
  expiry: 270,
  urgency: 156,
  joined: 88,
};

/** Columns still at the first look's width give way together on a smaller screen. One the person sized stays as sized. */
export function fitColumns(
  columns: readonly ResolvedColumn[],
  first: ClientTablePreferencesShape,
  /** Columns that can be narrower here than usual. */
  narrow: Partial<Record<ClientsColumnId, number>> = {},
): ResolvedColumn[] {
  const own = new Map(first.columns.map((c) => [c.id, c.width]));
  return columns.map((column) => {
    const least = narrow[column.id] ?? FIT_WIDTH[column.id];
    return own.get(PREF_ID[column.id]) === column.width && least < column.width
      ? {
          ...column,
          track: `minmax(var(--fit-${column.id}, ${least}px), ${column.width}px)`,
          min: least,
        }
      : column;
  });
}

/** The first look's grid: what is over goes to the row's own actions, at its end. */
export function fitTemplate(
  columns: readonly ResolvedColumn[],
  actions: boolean,
): string {
  return [
    ...columns.map((column) => column.track),
    actions ? 'minmax(var(--fit-actions, 92px), 1fr)' : 'minmax(0, 1fr)',
  ].join(' ');
}

/** Template for the grid: when no column is fluid a trailing spacer absorbs the free space. */
export function gridTemplate(columns: readonly ResolvedColumn[]): string {
  const tracks = columns.map((column) => column.track);
  if (!columns.some((column) => column.fluid)) tracks.push('minmax(0, 1fr)');
  return tracks.join(' ');
}

export const GRID_GAP = 12;
export const GRID_PADDING = 40;

export function tableMinWidth(columns: readonly ResolvedColumn[]): number {
  const gaps = Math.max(0, columns.length - 1) * GRID_GAP;
  return (
    columns.reduce((sum, column) => sum + column.min, 0) + gaps + GRID_PADDING
  );
}
