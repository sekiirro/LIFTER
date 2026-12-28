'use client';

/*
 * C06 behaviour for the Clients table engine (column drag-reorder + resize) and C07 persistence (visibility / order / widths per
 * user). The pointer model mirrors beUI motion-table (use-column-reorder.ts / use-column-resize.ts): drop index from the header
 * cell midpoints, a resize snapshot of the measured width, pointer capture, commit on release. P04b additions: RTL-aware
 * geometry, keyboard equivalents (arrow keys on the grip / separator), debounced server persistence, Reset Layout.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ClientsColumnId } from '../../lib/client-directory/table-columns';
import {
  clampWidth,
  defaultLayout,
  isDefaultLayout,
  layoutFromPreferences,
  layoutToPreferences,
  moveColumn,
  resolveColumns,
  setColumnVisible,
  setColumnWidth,
  stepColumn,
  visibleColumns,
  type ClientTablePreferencesShape,
  type LayoutColumn,
} from '../../lib/client-directory/table-layout';
import {
  fill,
  type ClientsTableCopy,
} from '../../lib/client-directory/table-copy';
import {
  resetClientTablePreferencesAction,
  saveClientTablePreferencesAction,
} from '../../app/(app)/clients/actions';

const SAVE_DEBOUNCE_MS = 500;
const KEY_STEP = 16;
const KEY_STEP_LARGE = 48;

export type SaveState = 'idle' | 'saving' | 'error';

export function useColumnLayout({
  workspaceId,
  initialPreferences,
  dir,
  copy,
  preview = false,
  includeWorkspace = false,
  plain = null,
}: {
  workspaceId: string | null;
  initialPreferences: ClientTablePreferencesShape | null;
  dir: 'ltr' | 'rtl';
  copy: ClientsTableCopy;
  preview?: boolean;
  includeWorkspace?: boolean;
  /** What Reset goes back to, when it is not the table's own first layout. */
  plain?: ClientTablePreferencesShape | null;
}) {
  const rtl = dir === 'rtl';
  const [layout, setLayoutState] = useState<LayoutColumn[]>(() =>
    layoutFromPreferences(initialPreferences, includeWorkspace),
  );
  const layoutRef = useRef(layout);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState('');
  const headRefs = useRef<Partial<Record<ClientsColumnId, HTMLElement | null>>>(
    {},
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeq = useRef(0);

  const setLayout = useCallback((next: LayoutColumn[]) => {
    layoutRef.current = next;
    setLayoutState(next);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const persist = useCallback(
    (next: LayoutColumn[]) => {
      if (preview || !workspaceId) return;
      if (timer.current) clearTimeout(timer.current);
      const seq = ++saveSeq.current;
      timer.current = setTimeout(async () => {
        setSaveState('saving');
        try {
          const result = await saveClientTablePreferencesAction({
            workspaceId,
            tableKey: 'clients',
            preferences: layoutToPreferences(next),
          });
          if (seq === saveSeq.current)
            setSaveState(result.status === 'ok' ? 'idle' : 'error');
        } catch {
          if (seq === saveSeq.current) setSaveState('error');
        }
      }, SAVE_DEBOUNCE_MS);
    },
    [preview, workspaceId],
  );

  const commit = useCallback(
    (next: LayoutColumn[]) => {
      setLayout(next);
      persist(next);
    },
    [persist, setLayout],
  );

  const toggleVisible = useCallback(
    (id: ClientsColumnId, visible: boolean) =>
      commit(setColumnVisible(layoutRef.current, id, visible)),
    [commit],
  );

  const reset = useCallback(async () => {
    if (preview) return;
    if (timer.current) clearTimeout(timer.current);
    const seq = ++saveSeq.current;
    setLayout(
      plain
        ? layoutFromPreferences(plain, includeWorkspace)
        : defaultLayout(includeWorkspace),
    );
    if (!workspaceId) {
      setMessage(copy.toolbar.layoutResetDone);
      return;
    }
    setSaveState('saving');
    try {
      const result = await resetClientTablePreferencesAction({
        workspaceId,
        tableKey: 'clients',
      });
      if (seq === saveSeq.current) {
        setSaveState(result.status === 'ok' ? 'idle' : 'error');
        if (result.status === 'ok') setMessage(copy.toolbar.layoutResetDone);
      }
    } catch {
      if (seq === saveSeq.current) setSaveState('error');
    }
  }, [
    copy.toolbar.layoutResetDone,
    includeWorkspace,
    plain,
    preview,
    setLayout,
    workspaceId,
  ]);

  /* ---- reorder (grip) ---- */
  const [dragId, setDragId] = useState<ClientsColumnId | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const dropIndexFor = useCallback(
    (clientX: number) => {
      const cols = visibleColumns(layoutRef.current);
      for (let i = 1; i < cols.length; i += 1) {
        const rect = headRefs.current[cols[i]!.id]?.getBoundingClientRect();
        if (!rect) continue;
        const mid = rect.left + rect.width / 2;
        if (rtl ? clientX > mid : clientX < mid) return i;
      }
      return cols.length;
    },
    [rtl],
  );

  const onGripPointerDown = useCallback(
    (id: ClientsColumnId, event: ReactPointerEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragId(id);
      setDropIndex(null);
    },
    [],
  );
  const onGripPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!dragId) return;
      setDropIndex(dropIndexFor(event.clientX));
    },
    [dragId, dropIndexFor],
  );
  const onGripPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      if (dragId && dropIndex !== null) {
        const next = moveColumn(layoutRef.current, dragId, dropIndex);
        const total = visibleColumns(next);
        commit(next);
        setMessage(
          fill(copy.grid.movedTo, {
            column: copy.columns[dragId],
            n: total.findIndex((c) => c.id === dragId) + 1,
            total: total.length,
          }),
        );
      }
      setDragId(null);
      setDropIndex(null);
    },
    [commit, copy.columns, copy.grid.movedTo, dragId, dropIndex],
  );
  const onGripKeyDown = useCallback(
    (id: ClientsColumnId, event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const forward = (event.key === 'ArrowRight') !== rtl;
      const next = stepColumn(layoutRef.current, id, forward ? 1 : -1);
      const cols = visibleColumns(next);
      commit(next);
      setMessage(
        fill(copy.grid.movedTo, {
          column: copy.columns[id],
          n: cols.findIndex((c) => c.id === id) + 1,
          total: cols.length,
        }),
      );
    },
    [commit, copy.columns, copy.grid.movedTo, rtl],
  );

  /* ---- resize (separator at the inline-end edge) ---- */
  const resizeRef = useRef<{
    id: ClientsColumnId;
    startX: number;
    startWidth: number;
  } | null>(null);
  const [resizingId, setResizingId] = useState<ClientsColumnId | null>(null);

  const onResizePointerDown = useCallback(
    (id: ClientsColumnId, event: ReactPointerEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const measured = headRefs.current[id]?.getBoundingClientRect().width;
      const current = visibleColumns(layoutRef.current).find(
        (c) => c.id === id,
      );
      resizeRef.current = {
        id,
        startX: event.clientX,
        startWidth: measured ? Math.round(measured) : (current?.width ?? 120),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      setResizingId(id);
    },
    [],
  );
  const onResizePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = resizeRef.current;
      if (!state) return;
      const delta = (event.clientX - state.startX) * (rtl ? -1 : 1);
      setLayout(
        setColumnWidth(layoutRef.current, state.id, state.startWidth + delta),
      );
    },
    [rtl, setLayout],
  );
  const onResizePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = resizeRef.current;
      resizeRef.current = null;
      if (event.currentTarget.hasPointerCapture?.(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      setResizingId(null);
      if (state) {
        persist(layoutRef.current);
        const width =
          layoutRef.current.find((c) => c.id === state.id)?.width ?? 0;
        setMessage(
          fill(copy.grid.resizedTo, {
            column: copy.columns[state.id],
            n: width,
          }),
        );
      }
    },
    [copy.columns, copy.grid.resizedTo, persist],
  );
  const onResizeKeyDown = useCallback(
    (id: ClientsColumnId, event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const grow = (event.key === 'ArrowRight') !== rtl;
      const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
      const measured = headRefs.current[id]?.getBoundingClientRect().width;
      const current =
        measured ?? layoutRef.current.find((c) => c.id === id)?.width ?? 120;
      const width = clampWidth(id, current + (grow ? step : -step));
      commit(setColumnWidth(layoutRef.current, id, width));
      setMessage(
        fill(copy.grid.resizedTo, { column: copy.columns[id], n: width }),
      );
    },
    [commit, copy.columns, copy.grid.resizedTo, rtl],
  );

  const columns = useMemo(
    () =>
      resolveColumns(layout).filter(
        (column) => includeWorkspace || column.id !== 'workspace',
      ),
    [includeWorkspace, layout],
  );
  const isVisible = useCallback(
    (id: ClientsColumnId) =>
      layout.find((column) => column.id === id)?.visible ?? true,
    [layout],
  );

  return {
    layout,
    columns,
    isVisible,
    isDefault: plain
      ? JSON.stringify(layout) ===
        JSON.stringify(layoutFromPreferences(plain, includeWorkspace))
      : isDefaultLayout(layout, includeWorkspace),
    toggleVisible,
    reset,
    saveState,
    message,
    headRefs,
    dragId,
    dropIndex,
    resizingId,
    onGripPointerDown,
    onGripPointerMove,
    onGripPointerUp,
    onGripKeyDown,
    onResizePointerDown,
    onResizePointerMove,
    onResizePointerUp,
    onResizeKeyDown,
  };
}
