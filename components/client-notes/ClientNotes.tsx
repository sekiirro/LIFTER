'use client';

import { Pin, PinOff, Plus, Search } from 'lucide-react';
import type { ComponentProps } from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { Alert } from '../ui/Alert';
import { Bidi } from '../ui/Bidi';
import { ActionButton } from '../client-record/ActionButton';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { AlertConfirm } from '../client-record/AlertConfirm';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '../ds/Overlays';
import { getMessages } from '../../lib/i18n';
import type { Locale } from '../../lib/design/preferences';
import { dirFor } from '../../lib/design/preferences';
import {
  normalizeClientNoteBody,
  trimClientNoteBody,
} from '../../lib/client-notes/validation';
import {
  clearClientNotesRequestSequences,
  clientNotesHasUnsavedWork,
  clientNotesReducer,
  createClientNotesState,
  createRequestSequences,
  nextClientNotesRequestSequence,
  transitionClientNotesState,
  type ClientNote as ClientNoteState,
  type PendingCreate,
  type PendingEdit,
} from '../../lib/client-notes/state';
import styles from './ClientNotes.module.css';

/** C41 loading button for every note action; `busy` drives the pending face while a server action runs. */
function Button({
  variant = 'primary',
  busy = false,
  children,
  ...rest
}: Omit<ComponentProps<typeof ActionButton>, 'tone' | 'status' | 'children'> & {
  variant?: 'primary' | 'secondary' | 'destructive';
  busy?: boolean;
  children: string;
}) {
  return (
    <ActionButton
      {...rest}
      tone={
        variant === 'secondary'
          ? 'gray'
          : variant === 'destructive'
            ? 'destructive'
            : 'filled'
      }
      status={busy ? 'pending' : 'idle'}
    >
      {children}
    </ActionButton>
  );
}

export type ClientNote = ClientNoteState;

export type ClientNotesStatus = 'idle' | 'loading' | 'error' | 'ready';
export type ClientNoteCursor = Pick<ClientNote, 'created_at' | 'id'>;

export type ClientNotesProps = {
  clientId?: string;
  workspaceId?: string;
  locale?: Locale;
  messages?: ReturnType<typeof getMessages>;
  notes?: readonly ClientNote[];
  hasMore?: boolean;
  status?: ClientNotesStatus;
  error?: string | null;
  actorId?: string | null;
  role?: string | null;
  canCreate?: boolean;
  /** S92 P05: `record` = C37 quick-add popover + C34 alert dialogs; default keeps the legacy inline form. */
  variant?: 'default' | 'record';
  onSuccess?: (action: 'created' | 'edited' | 'deleted') => void;
  onRetryLoad?: () => void;
  onLoadMore?: (cursor: ClientNoteCursor) => Promise<{
    status: string;
    notes?: ClientNote[];
    hasMore?: boolean;
  }>;
  onCreate?: (
    body: string,
    idempotencyKey: string,
  ) => Promise<{ status: string; note?: ClientNote; error?: string }>;
  onUpdate?: (
    noteId: string,
    body: string,
  ) => Promise<{ status: string; note?: ClientNote; error?: string }>;
  onDelete?: (noteId: string) => Promise<{ status: string; error?: string }>;
  /** Server-side search across the client's whole authorised note set. */
  onSearch?: (
    query: string,
  ) => Promise<{ status: string; notes?: ClientNote[] }>;
  onPin?: (
    noteId: string,
    pinned: boolean,
  ) => Promise<{ status: string; pinnedAt?: string | null }>;
};

const EMPTY_NOTES: readonly ClientNote[] = [];

function mergePageNotes(
  firstPage: readonly ClientNote[],
  loadedPages: readonly ClientNote[],
): ClientNote[] {
  const seen = new Set(firstPage.map((note) => note.id));
  return [
    ...firstPage,
    ...loadedPages.filter((note) => {
      if (seen.has(note.id)) return false;
      seen.add(note.id);
      return true;
    }),
  ].sort((left, right) => {
    const createdAtOrder =
      Date.parse(right.created_at) - Date.parse(left.created_at);
    if (Number.isFinite(createdAtOrder) && createdAtOrder !== 0)
      return createdAtOrder;
    return (
      right.created_at.localeCompare(left.created_at) ||
      right.id.localeCompare(left.id)
    );
  });
}

const PLATFORM_OWNER = 'platform_owner';
const PENDING_CREATE_PREFIX = 'lifter-client-notes-pending-create:v1:';
const TAB_NAME_PREFIX = 'lifter-client-notes-tab:v1:';

function pendingCreateIdentity(record: PendingCreate) {
  return `${record.tabId}:${record.actorId}:${record.workspaceId}:${record.clientId}`;
}

function samePendingCreate(left: PendingCreate, right: PendingCreate) {
  return (
    left.tabId === right.tabId &&
    left.actorId === right.actorId &&
    left.clientId === right.clientId &&
    left.workspaceId === right.workspaceId &&
    left.text === right.text &&
    left.body === right.body &&
    left.idempotencyKey === right.idempotencyKey &&
    left.retrySent === right.retrySent
  );
}

function pendingStorageKey(workspaceId: string, clientId: string) {
  return `${PENDING_CREATE_PREFIX}${workspaceId}:${clientId}`;
}

function currentTabId() {
  if (window.name.startsWith(TAB_NAME_PREFIX))
    return window.name.slice(TAB_NAME_PREFIX.length);
  const id = newIdempotencyKey();
  window.name = `${TAB_NAME_PREFIX}${id}`;
  return id;
}

function canEditNote(
  note: ClientNote,
  actorId: string | null,
  role: string | null,
) {
  if (role === PLATFORM_OWNER) return true;
  return !!actorId && note.author_user_id === actorId;
}

function canDeleteNote(_note: ClientNote, role: string | null) {
  return role === PLATFORM_OWNER;
}

function newIdempotencyKey() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `cn-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function ClientNotes(props: ClientNotesProps) {
  const locale = props.locale ?? 'ar';
  const m = props.messages ?? getMessages(locale);
  const dir = dirFor(locale);
  const sourceNotes = props.notes ?? EMPTY_NOTES;
  const [recoveryState, dispatchRecovery] = useReducer(
    clientNotesReducer,
    props.actorId ?? null,
    createClientNotesState,
  );
  const sessionGeneration = useRef(0);
  const mounted = useRef(true);
  const priorActorId = useRef(props.actorId ?? null);
  const isCurrentSession = useCallback(
    (generation: number) =>
      mounted.current && sessionGeneration.current === generation,
    [],
  );
  const pageScope = JSON.stringify([
    props.workspaceId ?? null,
    props.clientId ?? null,
    props.actorId ?? null,
    props.role ?? null,
  ]);
  const [pageState, setPageState] = useState({
    scope: pageScope,
    source: sourceNotes,
    extra: [] as readonly ClientNote[],
    deletedIds: [] as readonly string[],
    cursor: sourceNotes.at(-1) ?? null,
    hasMore: props.hasMore ?? false,
    failed: false,
  });
  const pageStateIsForScope = pageState.scope === pageScope;
  const pageStateIsCurrent =
    pageStateIsForScope && pageState.source === sourceNotes;
  const pageNotes = pageStateIsCurrent
    ? mergePageNotes(sourceNotes, pageState.extra)
    : sourceNotes;
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMoreInFlight = useRef(false);
  const status = props.status ?? 'ready';
  const actorId = props.actorId ?? null;
  const role = props.role ?? null;
  const canCreate = props.canCreate ?? true;

  const [draft, setDraft] = useState('');
  const record = props.variant === 'record';
  // P05 record surface uses C34 AlertConfirm unconditionally (R2/S17); legacy default variant kept only for pre-rebuild unit tests.
  const Confirm = record ? AlertConfirm : ConfirmDialog;
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => sourceNotes[0]?.id ?? null,
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ClientNote[] | null>(null);
  const [authorFilter, setAuthorFilter] = useState('all');
  const [searchError, setSearchError] = useState(false);
  const [pinOverrides, setPinOverrides] = useState<
    Record<string, string | null>
  >({});
  const [pinError, setPinError] = useState(false);
  const searchSeq = useRef(0);
  const searchTimer = useRef<number | undefined>(undefined);
  const [createEditorClosed, setCreateEditorClosed] = useState(record);
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNoteSnapshot, setEditingNoteSnapshot] =
    useState<ClientNote | null>(null);
  const editedSnapshots =
    recoveryState.editedSnapshotScope === pageScope
      ? recoveryState.editedSnapshots.filter(
          (note) =>
            props.hasMore !== false ||
            sourceNotes.some((n) => n.id === note.id),
        )
      : [];
  const editorGeneration = useRef(0);
  const activeEditorId = useRef<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const saveInFlightNoteIdRef = useRef<string | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingNoteIds, setDeletingNoteIds] = useState<string[]>([]);
  const deletingNoteIdsRef = useRef(new Set<string>());
  const createRequestSequence = useRef(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [unknownCreate, setUnknownCreate] = useState(false);
  const [unknownEdit, setUnknownEdit] = useState(false);
  const pendingEdits = recoveryState.pendingEdits;
  const pendingCreate = recoveryState.pendingCreate;
  const setPendingCreate = useCallback(
    (record: PendingCreate | null) =>
      dispatchRecovery(
        record
          ? { type: 'pending-create-set', record }
          : { type: 'pending-create-cleared' },
      ),
    [],
  );
  const storageAvailable = useRef(true);
  const tabId = useRef<string | null>(null);
  const recoveryIdentity =
    props.actorId && props.clientId && props.workspaceId
      ? `${props.actorId}:${props.workspaceId}:${props.clientId}`
      : null;
  const [recoveryReadyFor, setRecoveryReadyFor] = useState<string | null>(null);
  const recoveryReady =
    recoveryIdentity === null || recoveryReadyFor === recoveryIdentity;
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [exitOpen, setExitOpen] = useState(false);
  const [exitMode, setExitMode] = useState<'unsaved' | 'inflight' | 'unknown'>(
    'unsaved',
  );
  const exitTarget = recoveryState.exitTarget;

  const notesWithEditedSnapshots = mergePageNotes(pageNotes, editedSnapshots);
  const notes =
    editingId &&
    editingNoteSnapshot &&
    editingNoteSnapshot.id === editingId &&
    !notesWithEditedSnapshots.some((note) => note.id === editingId)
      ? [...notesWithEditedSnapshots, editingNoteSnapshot]
      : notesWithEditedSnapshots;
  const hasMore = pageStateIsCurrent
    ? pageState.hasMore
    : (props.hasMore ?? false);
  const pendingNavigation = useRef<HTMLAnchorElement | null>(null);
  const allowNavigationClick = useRef(false);
  /* Stays true for the whole replayed click, which allowNavigationClick does not: its capture handler clears it first. */
  const followingLink = useRef(false);
  const stayGuard = useRef(false);

  const openExitWarning = useCallback(
    (
      mode: 'unsaved' | 'inflight' | 'unknown',
      switchTo: string | null = null,
      navigation = false,
    ) => {
      const noteId = activeEditorId.current;
      dispatchRecovery({
        type: 'exit-target-set',
        target: noteId
          ? {
              kind: 'edit',
              noteId,
              generation: editorGeneration.current,
              body: editDraft,
              switchTo,
              navigation,
            }
          : draft.length > 0 || pendingCreate !== null
            ? { kind: 'create', body: draft, navigation }
            : pendingEdits.length > 0
              ? {
                  kind: 'pending',
                  noteIds: pendingEdits.map((pending) => pending.noteId),
                  navigation,
                }
              : { kind: 'create', body: draft, navigation },
      });
      setExitMode(mode);
      setExitOpen(true);
    },
    [draft, editDraft, pendingCreate, pendingEdits],
  );

  const setActiveEditor = (noteId: string | null) => {
    editorGeneration.current += 1;
    activeEditorId.current = noteId;
    setEditingId(noteId);
  };

  const setPendingEdit = (pending: PendingEdit) => {
    dispatchRecovery({ type: 'pending-edit-set', pending });
  };

  const clearPendingEdit = (noteId: string) => {
    dispatchRecovery({ type: 'pending-edit-cleared', noteId });
  };

  useLayoutEffect(() => {
    mounted.current = true;
    sessionGeneration.current += 1;
    dispatchRecovery({
      type: 'session-mounted',
      actorId: priorActorId.current,
    });
    return () => {
      mounted.current = false;
      sessionGeneration.current += 1;
      const transition = transitionClientNotesState(
        createClientNotesState(priorActorId.current),
        { type: 'session-unmounted' },
      );
      for (const effect of transition.effects) {
        if (effect.type === 'clear-request-sequences')
          clearClientNotesRequestSequences();
      }
    };
  }, []);

  useLayoutEffect(() => {
    const actorId = props.actorId ?? null;
    if (priorActorId.current === actorId) return;
    const previousActorId = priorActorId.current;
    const actorStorageKey =
      props.clientId && props.workspaceId
        ? pendingStorageKey(props.workspaceId, props.clientId)
        : null;
    priorActorId.current = actorId;
    sessionGeneration.current += 1;
    const transition = {
      type: 'session-changed',
      actorId,
    } as const;
    const result = transitionClientNotesState(
      createClientNotesState(previousActorId),
      transition,
    );
    dispatchRecovery(transition);
    for (const effect of result.effects) {
      if (effect.type === 'clear-request-sequences')
        clearClientNotesRequestSequences();
      if (effect.type === 'clear-recovery-storage' && actorStorageKey) {
        try {
          window.sessionStorage.removeItem(actorStorageKey);
        } catch {
          storageAvailable.current = false;
        }
      }
    }
    setDraft('');
    setIdempotencyKey(null);
    setUnknownCreate(false);
    setUnknownEdit(false);
    setActiveEditor(null);
    setEditingNoteSnapshot(null);
    setEditDraft('');
    saveInFlight.current = false;
    saveInFlightNoteIdRef.current = null;
    setSaving(false);
    setSavingNoteId(null);
    loadMoreInFlight.current = false;
    setLoadingMore(false);
    deletingNoteIdsRef.current.clear();
    setDeletingNoteIds([]);
    setExitOpen(false);
    pendingNavigation.current = null;
  }, [props.actorId, props.clientId, props.workspaceId]);

  useEffect(() => {
    dispatchRecovery({
      type: 'first-page-refreshed',
      scope: pageScope,
      notes: sourceNotes,
      complete: props.hasMore !== true,
    });
  }, [pageScope, props.hasMore, sourceNotes]);

  const loadMore = async () => {
    const last = pageStateIsCurrent ? pageState.cursor : sourceNotes.at(-1);
    if (
      !last ||
      !hasMore ||
      loadingMore ||
      loadMoreInFlight.current ||
      !props.onLoadMore
    )
      return;
    loadMoreInFlight.current = true;
    const requestGeneration = sessionGeneration.current;
    setLoadingMore(true);
    setPageState((current) => ({
      scope: pageScope,
      source: sourceNotes,
      extra:
        current.scope === pageScope && current.source === sourceNotes
          ? current.extra
          : [],
      deletedIds:
        current.scope === pageScope && current.source === sourceNotes
          ? current.deletedIds
          : [],
      cursor: last,
      hasMore,
      failed: false,
    }));
    try {
      const result = await props.onLoadMore({
        created_at: last.created_at,
        id: last.id,
      });
      if (!isCurrentSession(requestGeneration)) return;
      if (result.status !== 'ok' || !result.notes) {
        setPageState((current) => ({ ...current, failed: true }));
        return;
      }
      setPageState((current) => {
        const samePage =
          current.scope === pageScope && current.source === sourceNotes;
        const extra = samePage ? current.extra : [];
        const deletedIds = samePage ? current.deletedIds : [];
        const seen = new Set([
          ...sourceNotes.map((note) => note.id),
          ...extra.map((note) => note.id),
          ...deletedIds,
        ]);
        return {
          scope: pageScope,
          source: sourceNotes,
          deletedIds,
          extra: [
            ...extra,
            ...result.notes!.filter((note) => !seen.has(note.id)),
          ],
          cursor: result.notes!.at(-1) ?? last,
          hasMore: result.hasMore === true,
          failed: false,
        };
      });
    } catch {
      if (isCurrentSession(requestGeneration))
        setPageState((current) => ({ ...current, failed: true }));
    } finally {
      if (isCurrentSession(requestGeneration)) {
        loadMoreInFlight.current = false;
        setLoadingMore(false);
      }
    }
  };

  const moreLoadFailed = pageStateIsCurrent && pageState.failed;

  const storageKey =
    props.clientId && props.workspaceId
      ? pendingStorageKey(props.workspaceId, props.clientId)
      : null;

  const removePendingCreate = useCallback(
    (expected: PendingCreate) => {
      if (!storageKey || !storageAvailable.current) return;
      try {
        const raw = window.sessionStorage.getItem(storageKey);
        if (!raw) return;
        const current = JSON.parse(raw) as PendingCreate;
        if (!samePendingCreate(current, expected)) return;
        window.sessionStorage.removeItem(storageKey);
      } catch {
        storageAvailable.current = false;
      }
    },
    [storageKey],
  );

  const writePendingCreate = useCallback(
    (record: PendingCreate) => {
      setPendingCreate(record);
      if (!storageKey || !storageAvailable.current) return;
      try {
        window.sessionStorage.setItem(storageKey, JSON.stringify(record));
      } catch {
        // Storage is optional; the create must still be sent and tracked in memory.
        storageAvailable.current = false;
      }
    },
    [setPendingCreate, storageKey],
  );

  useEffect(() => {
    if (
      !storageKey ||
      !props.actorId ||
      !props.clientId ||
      !props.workspaceId ||
      !recoveryIdentity
    )
      return;
    let active = true;
    let recordToRestore: PendingCreate | null = null;
    try {
      const currentId = currentTabId();
      tabId.current = currentId;
      const sessionKeys = Array.from(
        { length: window.sessionStorage.length },
        (_, index) => window.sessionStorage.key(index),
      );
      for (const key of sessionKeys) {
        if (!key?.startsWith(PENDING_CREATE_PREFIX)) continue;
        const stored = window.sessionStorage.getItem(key);
        if (!stored) continue;
        try {
          const record = JSON.parse(stored) as Partial<PendingCreate>;
          if (record.actorId !== props.actorId)
            window.sessionStorage.removeItem(key);
        } catch {
          window.sessionStorage.removeItem(key);
        }
      }
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const stored = JSON.parse(raw) as Partial<PendingCreate>;
        if (
          stored.tabId !== currentId ||
          stored.actorId !== props.actorId ||
          stored.clientId !== props.clientId ||
          stored.workspaceId !== props.workspaceId ||
          typeof stored.text !== 'string' ||
          typeof stored.body !== 'string' ||
          typeof stored.idempotencyKey !== 'string' ||
          typeof stored.retrySent !== 'boolean'
        ) {
          window.sessionStorage.removeItem(storageKey);
        } else {
          recordToRestore = stored as PendingCreate;
        }
      }
    } catch {
      // Treat unavailable or malformed session storage as page-memory only.
      storageAvailable.current = false;
    }
    queueMicrotask(() => {
      if (!active) return;
      if (recordToRestore) {
        const record = recordToRestore;
        setPendingCreate(record);
        setDraft(record.text);
        setIdempotencyKey(record.idempotencyKey);
        setUnknownCreate(true);
        setSaveError(m['clientNotes.saveError']);
      }
      setRecoveryReadyFor(recoveryIdentity);
    });
    return () => {
      active = false;
    };
  }, [
    m,
    props.actorId,
    props.clientId,
    props.workspaceId,
    recoveryIdentity,
    setPendingCreate,
    storageKey,
  ]);

  const editedNote = editingId
    ? notes.find((note) => note.id === editingId)
    : undefined;
  const hasUnsavedChanges = clientNotesHasUnsavedWork({
    createDraft: draft,
    activeEdit: editedNote
      ? { original: editedNote.body, body: editDraft }
      : null,
    pendingCreateBody: pendingCreate?.body ?? (unknownCreate ? draft : null),
    pendingEdits,
    inFlight: saving || deletingNoteIds.length > 0 ? [true] : [],
  });

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      /* The person already chose to discard: the frame, asking the same question while the link is followed, gets no
         second one (T02-C-frame). */
      if (followingLink.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const warnBeforeNavigation = (event: MouseEvent) => {
      if (allowNavigationClick.current) {
        allowNavigationClick.current = false;
        return;
      }
      if (exitOpen) {
        // Clicks inside the warning itself must stay un-prevented: Radix skips
        // the Stay/Cancel close handler when defaultPrevented is set.
        const inDialog = (event.target as Element | null)?.closest?.(
          '[role="alertdialog"]',
        );
        if (!inDialog) {
          event.preventDefault();
          /* A link pressed meanwhile is not heard by the frame either: one question, not two (W01, 2026-12-31). */
          if ((event.target as Element | null)?.closest?.('a[href]'))
            event.stopPropagation();
        }
        return;
      }
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const target = event.target as {
        closest?: (selector: string) => HTMLAnchorElement | null;
      } | null;
      const link = target?.closest?.('a[href]');
      if (
        !link ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self')
      )
        return;
      /* A link in a window over the page (the frame's phone menu, its search) belongs to that window: its owner closes it
         and asks through beforeunload, below. Asked here, the question would open under the window, out of reach. */
      if (link.closest('dialog, [role="dialog"]')) return;
      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        (destination.pathname === window.location.pathname &&
          destination.search === window.location.search)
      )
        return;
      event.preventDefault();
      /* Captured on the document, before the frame's link: it never hears the press, so only this question is asked. */
      event.stopPropagation();
      pendingNavigation.current = link;
      openExitWarning(
        saving
          ? 'inflight'
          : unknownCreate || unknownEdit || pendingEdits.length > 0
            ? 'unknown'
            : 'unsaved',
        null,
        true,
      );
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', warnBeforeNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', warnBeforeNavigation, true);
    };
  }, [
    exitOpen,
    hasUnsavedChanges,
    draft,
    editDraft,
    openExitWarning,
    pendingEdits.length,
    saving,
    unknownCreate,
    unknownEdit,
  ]);

  const formatTimestamp = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const parts = new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-u-nu-latn' : 'en-u-nu-latn',
      {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        ...(hydrated ? {} : { timeZone: 'UTC' }),
      },
    ).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((item) => item.type === type)?.value ?? '';
    const dateText = `${part('day')} ${part('month')} ${part('year')}`;
    const timeText = `${part('hour')}:${part('minute')} ${part('dayPeriod')}`;
    // Arabic: isolate the whole stamp as one RTL run so the neighbouring Latin
    // author name cannot reorder day / month / year / time.
    return locale === 'ar'
      ? `\u2067${dateText}، ${timeText}\u2069`
      : `${dateText}, ${timeText}`;
  };

  const handleCreate = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      if (saveInFlight.current) return;
      saveInFlightNoteIdRef.current = null;
      setSavingNoteId(null);
      const retryingUnknown = unknownCreate && pendingCreate !== null;
      const rawBody = retryingUnknown ? pendingCreate.body : draft;
      const body = normalizeClientNoteBody(rawBody);
      if (body === null) {
        if (rawBody.includes('\u0000'))
          setSaveError(m['clientNotes.saveError']);
        else if (trimClientNoteBody(rawBody).length === 0)
          setSaveError(m['clientNotes.blankError']);
        else setSaveError(m['clientNotes.tooLongError']);
        return;
      }
      const key = retryingUnknown
        ? pendingCreate.idempotencyKey
        : (idempotencyKey ?? newIdempotencyKey());
      if (!idempotencyKey) setIdempotencyKey(key);
      const record: PendingCreate = {
        tabId: tabId.current ?? currentTabId(),
        actorId: props.actorId ?? '',
        clientId: props.clientId ?? '',
        workspaceId: props.workspaceId ?? '',
        text: retryingUnknown ? pendingCreate.text : draft,
        body,
        idempotencyKey: key,
        retrySent: retryingUnknown ? true : (pendingCreate?.retrySent ?? false),
      };
      const requestIdentity = pendingCreateIdentity(record);
      const requestSequence = nextClientNotesRequestSequence();
      createRequestSequences.set(requestIdentity, requestSequence);
      const localSequence = ++createRequestSequence.current;
      const requestGeneration = sessionGeneration.current;
      saveInFlight.current = true;
      // Persist before dispatch so a same-tab reload can reconcile an unknown result.
      writePendingCreate(record);
      setSaving(true);
      setSaveError(null);
      try {
        const res = await props.onCreate?.(body, key);
        if (!isCurrentSession(requestGeneration)) return;
        if (createRequestSequences.get(requestIdentity) !== requestSequence)
          return;
        if (res?.status === 'ok') {
          props.onSuccess?.('created');
          if (props.variant === 'record') {
            setCreateEditorClosed(true);
            const created = res.note;
            if (created) {
              setPageState((previous) => ({
                scope: pageScope,
                source: sourceNotes,
                extra: mergePageNotes(
                  [created],
                  previous.scope === pageScope &&
                    previous.source === sourceNotes
                    ? previous.extra
                    : [],
                ),
                deletedIds:
                  previous.scope === pageScope ? previous.deletedIds : [],
                cursor:
                  previous.scope === pageScope
                    ? previous.cursor
                    : (sourceNotes.at(-1) ?? null),
                hasMore:
                  previous.scope === pageScope
                    ? previous.hasMore
                    : (props.hasMore ?? false),
                failed: false,
              }));
              setSelectedNoteId(created.id);
            }
          }
          removePendingCreate(record);
          setDraft('');
          setIdempotencyKey(null);
          setPendingCreate(null);
          setUnknownCreate(false);
        } else {
          setSaveError(
            res?.status === 'denied' && !retryingUnknown
              ? m['clientNotes.permissionRefused']
              : m['clientNotes.saveError'],
          );
          if (res?.status === 'not_found' && retryingUnknown) {
            removePendingCreate(record);
            setIdempotencyKey(null);
            setPendingCreate(null);
            setUnknownCreate(false);
            setCreateEditorClosed(false);
            return;
          }
          const definiteRefusal =
            res?.status === 'denied' ||
            res?.status === 'invalid_input' ||
            res?.status === 'not_found';
          if (!definiteRefusal || retryingUnknown) {
            setUnknownCreate(true);
            setPendingCreate(record);
            // The identical recovery record was written before dispatch.
          } else {
            // A definite refusal before any retry resolves this create attempt.
            removePendingCreate(record);
            setIdempotencyKey(null);
            setPendingCreate(null);
            setUnknownCreate(false);
          }
        }
      } catch {
        if (
          isCurrentSession(requestGeneration) &&
          createRequestSequences.get(requestIdentity) === requestSequence
        ) {
          setSaveError(m['clientNotes.saveError']);
          setUnknownCreate(true);
          setPendingCreate(record);
        }
      } finally {
        if (!isCurrentSession(requestGeneration)) return;
        saveInFlight.current = false;
        saveInFlightNoteIdRef.current = null;
        setSavingNoteId(null);
        if (createRequestSequence.current === localSequence) setSaving(false);
        if (createRequestSequences.get(requestIdentity) === requestSequence)
          createRequestSequences.delete(requestIdentity);
      }
    },
    [
      pageScope,
      sourceNotes,
      draft,
      idempotencyKey,
      m,
      pendingCreate,
      props,
      removePendingCreate,
      setPendingCreate,
      unknownCreate,
      writePendingCreate,
      isCurrentSession,
    ],
  );

  const handleUpdate = async (noteId: string, retryBody?: string) => {
    if (saveInFlight.current || deletingNoteIdsRef.current.has(noteId)) return;
    const rawBody = retryBody ?? editDraft;
    const body = normalizeClientNoteBody(rawBody);
    const requestGeneration = editorGeneration.current;
    const sessionRequestGeneration = sessionGeneration.current;
    const ownsEditor = () =>
      activeEditorId.current === noteId &&
      editorGeneration.current === requestGeneration;
    if (body === null) {
      if (ownsEditor()) {
        if (rawBody.includes('\u0000'))
          setSaveError(m['clientNotes.saveError']);
        else if (trimClientNoteBody(rawBody).length === 0)
          setSaveError(m['clientNotes.blankError']);
        else setSaveError(m['clientNotes.tooLongError']);
      }
      return;
    }
    saveInFlight.current = true;
    saveInFlightNoteIdRef.current = noteId;
    setSavingNoteId(noteId);
    setSaving(true);
    if (ownsEditor()) setSaveError(null);
    try {
      const res = await props.onUpdate?.(noteId, body);
      if (!isCurrentSession(sessionRequestGeneration)) return;
      if (res?.status === 'ok') {
        if (res.note?.id === noteId) {
          dispatchRecovery({
            type: 'edit-snapshot-upserted',
            scope: pageScope,
            note: res.note,
          });
        }
        props.onSuccess?.('edited');
        if (res.note?.id === noteId) {
          setPageState((current) => {
            if (current.scope !== pageScope) return current;
            const index = current.extra.findIndex((note) => note.id === noteId);
            if (index < 0) return current;
            const extra = [...current.extra];
            extra[index] = res.note!;
            return { ...current, extra };
          });
        }
        clearPendingEdit(noteId);
        if (ownsEditor()) {
          setActiveEditor(null);
          setEditingNoteSnapshot(null);
          setEditDraft('');
          setUnknownEdit(false);
          setSaveError(null);
        }
      } else {
        const unknown =
          res?.status !== 'denied' &&
          res?.status !== 'invalid_input' &&
          res?.status !== 'not_found';
        if (unknown) setPendingEdit({ noteId, body, status: 'unknown' });
        else if (retryBody !== undefined && res?.status === 'denied')
          setPendingEdit({ noteId, body, status: 'denied' });
        else clearPendingEdit(noteId);
        if (ownsEditor()) {
          setSaveError(
            res?.status === 'denied'
              ? m['clientNotes.permissionRefused']
              : m['clientNotes.saveError'],
          );
          setUnknownEdit(unknown);
        }
      }
    } catch {
      if (isCurrentSession(sessionRequestGeneration))
        setPendingEdit({ noteId, body, status: 'unknown' });
      if (isCurrentSession(sessionRequestGeneration) && ownsEditor()) {
        setSaveError(m['clientNotes.saveError']);
        setUnknownEdit(true);
      }
    } finally {
      if (!isCurrentSession(sessionRequestGeneration)) return;
      saveInFlight.current = false;
      saveInFlightNoteIdRef.current = null;
      setSavingNoteId(null);
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    if (
      deletingNoteIdsRef.current.has(noteId) ||
      saveInFlightNoteIdRef.current === noteId
    )
      return;
    deletingNoteIdsRef.current.add(noteId);
    const requestGeneration = sessionGeneration.current;
    setDeletingNoteIds((current) =>
      current.includes(noteId) ? current : [...current, noteId],
    );
    setDeleteTargetId(null);
    setDeleteError(null);
    try {
      const res = await props.onDelete?.(noteId);
      if (!isCurrentSession(requestGeneration)) return;
      if (res?.status === 'ok') {
        props.onSuccess?.('deleted');
        clearPendingEdit(noteId);
        if (activeEditorId.current === noteId) {
          setActiveEditor(null);
          setEditingNoteSnapshot(null);
          setEditDraft('');
          setUnknownEdit(false);
          setSaveError(null);
        }
        dispatchRecovery({ type: 'note-deleted', scope: pageScope, noteId });
        setPageState((current) => {
          if (current.scope !== pageScope) return current;
          return {
            ...current,
            extra: current.extra.filter((note) => note.id !== noteId),
            deletedIds: current.deletedIds.includes(noteId)
              ? current.deletedIds
              : [...current.deletedIds, noteId],
          };
        });
      } else {
        setDeleteError(
          res?.status === 'denied'
            ? m['clientNotes.permissionRefused']
            : m['clientNotes.deleteError'],
        );
      }
    } catch {
      if (isCurrentSession(requestGeneration))
        setDeleteError(m['clientNotes.deleteError']);
    } finally {
      if (isCurrentSession(requestGeneration)) {
        deletingNoteIdsRef.current.delete(noteId);
        setDeletingNoteIds((current) => current.filter((id) => id !== noteId));
      }
    }
  };

  const startEdit = (note: ClientNote) => {
    if (deletingNoteIdsRef.current.has(note.id)) return;
    if (
      editingId &&
      editingId !== note.id &&
      (saving || unknownEdit || editDraft !== editedNote?.body)
    ) {
      openExitWarning(
        saving ? 'inflight' : unknownEdit ? 'unknown' : 'unsaved',
        note.id,
      );
      return;
    }
    setActiveEditor(note.id);
    setEditingNoteSnapshot(note);
    setEditDraft(note.body);
    setSaveError(null);
    setUnknownEdit(false);
  };

  const cancelEdit = () => {
    if (saving || unknownEdit) {
      openExitWarning(saving ? 'inflight' : 'unknown');
      return;
    }
    if (editedNote && editDraft !== editedNote.body) {
      openExitWarning('unsaved');
      return;
    }
    setActiveEditor(null);
    setEditingNoteSnapshot(null);
    setEditDraft('');
    setUnknownEdit(false);
  };

  const confirmDiscard = () => {
    setExitOpen(false);
    const target = exitTarget;
    dispatchRecovery({ type: 'exit-target-cleared' });
    const continueNavigation = () => {
      const link = pendingNavigation.current;
      pendingNavigation.current = null;
      if (!link?.isConnected) return;
      allowNavigationClick.current = true;
      followingLink.current = true;
      try {
        link.click();
      } finally {
        allowNavigationClick.current = false;
        followingLink.current = false;
      }
    };
    if (!target) {
      pendingNavigation.current = null;
      return;
    }
    if (target.kind === 'edit') {
      const stillOwnsTarget =
        editingId === target.noteId &&
        activeEditorId.current === target.noteId &&
        editorGeneration.current === target.generation &&
        editDraft === target.body;
      const currentEditNeedsDiscard =
        saving || unknownEdit || editDraft !== editedNote?.body;
      if (!stillOwnsTarget || !currentEditNeedsDiscard) {
        // The captured edit resolved itself while the warning was open
        // (for example it saved): the navigation it captured is stale,
        // so cancel it instead of replaying. When the edit is still
        // owned and simply unchanged, Discard still settles the
        // navigation the user attempted.
        if (stillOwnsTarget && target.navigation) continueNavigation();
        else pendingNavigation.current = null;
        return;
      }
      if (target.switchTo) {
        const nextEditor = notes.find((note) => note.id === target.switchTo);
        if (!nextEditor) {
          return;
        }
        if (unknownEdit)
          setPendingEdit({
            noteId: target.noteId,
            body: editDraft,
            status: 'unknown',
          });
        setActiveEditor(nextEditor.id);
        setEditingNoteSnapshot(nextEditor);
        setEditDraft(nextEditor.body);
        setUnknownEdit(false);
        setSaveError(null);
        return;
      }
      if (unknownEdit)
        setPendingEdit({
          noteId: target.noteId,
          body: editDraft,
          status: 'unknown',
        });
      setActiveEditor(null);
      setEditingNoteSnapshot(null);
      setEditDraft('');
      setUnknownEdit(false);
      if (target.navigation) continueNavigation();
      return;
    }
    if (target.kind === 'pending') {
      const retainedIds = target.noteIds.filter((noteId) =>
        pendingEdits.some((pending) => pending.noteId === noteId),
      );
      for (const noteId of retainedIds) clearPendingEdit(noteId);
      if (target.navigation) continueNavigation();
      return;
    }
    const sameCreateDraft = draft === target.body;
    const createStillNeedsDiscard =
      sameCreateDraft &&
      (saving || unknownCreate || draft.length > 0 || pendingCreate !== null);
    if (!createStillNeedsDiscard) {
      // The create draft is exactly as captured (a delete in flight is
      // the only reason the warning opened): Discard still settles the
      // navigation the user attempted. When the draft changed or the
      // create resolved itself while the warning was open, the captured
      // navigation is stale, so cancel it instead of replaying.
      if (sameCreateDraft && target.navigation) continueNavigation();
      else pendingNavigation.current = null;
      return;
    }
    if (unknownCreate && pendingCreate) {
      setCreateEditorClosed(true);
      if (target.navigation) continueNavigation();
      return;
    }
    if (saving) {
      setCreateEditorClosed(true);
    } else {
      setDraft('');
      setIdempotencyKey(null);
      setCreateEditorClosed(true);
    }
    if (target.navigation) continueNavigation();
  };

  const stay = () => {
    // Closing the warning commits synchronously, and the create dialog's
    // dismissable layer can report that same interaction (focus or pointer
    // landing outside it) as a dismissal. exitOpen is already false by then,
    // so without this guard the dismissal re-runs cancelCreate and reopens
    // the warning. Cleared next task so real dismissals still work.
    stayGuard.current = true;
    setTimeout(() => {
      stayGuard.current = false;
    }, 0);
    setExitOpen(false);
    dispatchRecovery({ type: 'exit-target-cleared' });
    pendingNavigation.current = null;
  };

  const cancelCreate = () => {
    if (saving) {
      openExitWarning('inflight');
      return;
    }
    if (unknownCreate) {
      openExitWarning('unknown');
      return;
    }
    if (draft.trim().length > 0) {
      openExitWarning('unsaved');
      return;
    }
    setDraft('');
    setIdempotencyKey(null);
    setCreateEditorClosed(true);
  };

  const counterText = (value: string) =>
    m['clientNotes.charCounter'].replace(
      '{count}',
      String(Array.from(value).length),
    );

  const withPins = (list: readonly ClientNote[]) =>
    list
      .map((note) =>
        note.id in pinOverrides
          ? { ...note, pinned_at: pinOverrides[note.id] }
          : note,
      )
      .sort(
        (a, b) =>
          Number(Boolean(b.pinned_at)) - Number(Boolean(a.pinned_at)) ||
          (b.pinned_at ?? '').localeCompare(a.pinned_at ?? ''),
      );
  const listNotes = withPins(searchResults ?? notes).filter(
    (n) => authorFilter === 'all' || n.author_user_id === authorFilter,
  );
  const noteAuthors = [
    ...new Map(
      notes.map((n) => [
        n.author_user_id,
        n.author_display_name ?? m['clientNotes.unavailableAuthor'],
      ]),
    ),
  ];
  const activeRecordNote =
    record && notes.length > 0
      ? (withPins([...listNotes, ...notes]).find(
          (n) => n.id === (editingId ?? selectedNoteId),
        ) ??
        listNotes[0] ??
        notes[0]!)
      : null;
  const monthFormat = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    { month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' },
  );
  const noteGroups: { key: string; label: string; notes: ClientNote[] }[] = [];
  for (const note of listNotes) {
    const key = note.pinned_at
      ? 'pinned'
      : searchResults
        ? 'results'
        : monthFormat.format(new Date(note.created_at));
    const label =
      key === 'pinned'
        ? m['s100.cl.notesPinned']
        : key === 'results'
          ? m['s100.cl.notesResults']
          : key;
    const last = noteGroups[noteGroups.length - 1];
    if (last && last.key === key) last.notes.push(note);
    else noteGroups.push({ key, label, notes: [note] });
  }
  const runSearch = (value: string) => {
    setQuery(value);
    const trimmed = value.trim();
    const seq = ++searchSeq.current;
    if (!trimmed || !props.onSearch) {
      setSearchResults(null);
      setSearchError(false);
      return;
    }
    window.clearTimeout(searchTimer.current);
    const timer = window.setTimeout(async () => {
      const result = await props.onSearch!(trimmed);
      if (seq !== searchSeq.current) return;
      if (result.status === 'ok' && result.notes) {
        setSearchResults(result.notes);
        setSearchError(false);
      } else setSearchError(true);
    }, 220);
    searchTimer.current = timer;
  };
  const togglePin = async (note: ClientNote) => {
    if (!props.onPin) return;
    const next = !note.pinned_at;
    const result = await props.onPin(note.id, next);
    if (result.status === 'ok') {
      setPinError(false);
      setPinOverrides((current) => ({
        ...current,
        [note.id]: next ? (result.pinnedAt ?? new Date().toISOString()) : null,
      }));
    } else setPinError(true);
  };
  const authorFor = (note: ClientNote) =>
    note.author_display_name
      ? `${note.author_display_name}${note.author_deactivated ? (locale === 'ar' ? ' (متوقف)' : ' (deactivated)') : ''}`
      : m['clientNotes.unavailableAuthor'];

  const createForm = (
    <form className={styles.form} onSubmit={handleCreate}>
      {record ? (
        <DialogTitle className={styles.createTitle}>
          {m['clientNotes.create']}
        </DialogTitle>
      ) : (
        <h3 className={styles.createTitle}>{m['clientNotes.create']}</h3>
      )}
      <label className={styles.field}>
        {m['clientNotes.noteLabel']}
        <textarea
          className={styles.textarea}
          rows={5}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setIdempotencyKey(null);
          }}
          aria-label={m['clientNotes.noteLabel']}
          readOnly={saving || unknownCreate || !recoveryReady}
        />
      </label>
      <span className={styles.counter}>{counterText(draft)}</span>
      {saveError && <Alert tone="error" title={saveError} />}
      <div className={styles.actions}>
        <Button type="submit" busy={saving} disabled={saving || !recoveryReady}>
          {saving
            ? m['clientNotes.saving']
            : unknownCreate
              ? m['clientNotes.retry']
              : m['clientNotes.saveNote']}
        </Button>
        <Button type="button" variant="secondary" onClick={cancelCreate}>
          {m['clientNotes.cancel']}
        </Button>
      </div>
    </form>
  );

  return (
    <section
      className={styles.root}
      dir={dir}
      lang={locale === 'ar' ? 'ar' : 'en'}
      data-testid="client-notes"
    >
      <div className={styles.header}>
        <h2 className={styles.title}>{m['clientNotes.tab']}</h2>
        {record && status === 'ready' && (
          <span className={styles.count}>{notes.length}</span>
        )}
        {record && status === 'ready' && canCreate && !editingId && (
          <Dialog
            open={!createEditorClosed}
            onOpenChange={(next) => {
              if (next) setCreateEditorClosed(false);
              else if (!exitOpen && !stayGuard.current) cancelCreate();
            }}
          >
            <DialogTrigger asChild>
              <button
                type="button"
                className={styles.addTrigger}
                data-testid="add-client-note"
              >
                <Plus size={14} aria-hidden />
                {m['clientNotes.create']}
              </button>
            </DialogTrigger>
            <DialogContent aria-describedby={undefined}>
              {createForm}
            </DialogContent>
          </Dialog>
        )}
      </div>

      {status === 'loading' && (
        <p role="status" aria-live="polite">
          {m['clientNotes.loading']}
        </p>
      )}

      {status === 'error' && (
        <Alert tone="error" title={m['clientNotes.loadError']}>
          <Button type="button" onClick={props.onRetryLoad}>
            {m['clientNotes.retry']}
          </Button>
        </Alert>
      )}

      {deleteError && <Alert tone="error" title={deleteError} />}

      {status === 'ready' && (
        <>
          {notes.length === 0 && (
            <p className={styles.empty}>{m['clientNotes.empty']}</p>
          )}

          {activeRecordNote && (
            <div
              className={styles.split}
              data-mobile-detail={
                mobileDetailOpen ||
                editingId === activeRecordNote.id ||
                undefined
              }
            >
              <div
                className={styles.splitList}
                aria-label={m['s92.rec.notes.list']}
              >
                {props.onSearch && (
                  <div className={styles.searchRow}>
                    <Search
                      className={styles.searchIcon}
                      size={15}
                      aria-hidden
                    />
                    <input
                      type="search"
                      className={styles.search}
                      value={query}
                      placeholder={m['s100.cl.notesSearch']}
                      aria-label={m['s100.cl.notesSearch']}
                      onChange={(event) => runSearch(event.target.value)}
                    />
                    {noteAuthors.length > 0 && (
                      <select
                        className={styles.authorSelect}
                        value={authorFilter}
                        aria-label={m['s100.cl.notesAllAuthors']}
                        onChange={(event) =>
                          setAuthorFilter(event.target.value)
                        }
                      >
                        <option value="all">
                          {m['s100.cl.notesAllAuthors']}
                        </option>
                        {noteAuthors.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                {searchError && (
                  <p className={styles.searchNote} role="status">
                    {m['s100.cl.notesSearchFailed']}
                  </p>
                )}
                {searchResults && searchResults.length === 0 && (
                  <p className={styles.searchNote} role="status">
                    {m['s100.cl.notesNoMatch']}
                  </p>
                )}
                {noteGroups.map((group) => (
                  <section key={group.key} className={styles.group}>
                    <h3
                      className={styles.groupTitle}
                      data-pinned={group.key === 'pinned' || undefined}
                    >
                      {group.key === 'pinned' && <Pin aria-hidden size={12} />}
                      {group.label}
                      <span className={styles.groupCount}>
                        {group.notes.length}
                      </span>
                    </h3>
                    <ul className={styles.browseList}>
                      {group.notes.map((note) => {
                        const isSelected = note.id === activeRecordNote.id;
                        return (
                          <li key={note.id}>
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              className={styles.browseItem}
                              onClick={() => {
                                if (editingId && editingId !== note.id) {
                                  startEdit(note);
                                  return;
                                }
                                setSelectedNoteId(note.id);
                                setMobileDetailOpen(true);
                              }}
                            >
                              <span className={styles.browsePreview}>
                                {note.pinned_at && (
                                  <Pin
                                    aria-label={m['s100.cl.notesPinned']}
                                    role="img"
                                    size={12}
                                    className={styles.pinMark}
                                  />
                                )}
                                <Bidi>{note.body}</Bidi>
                              </span>
                              <span className={styles.browseMeta}>
                                <Bidi>
                                  {m['clientNotes.byline']
                                    .replace('{author}', authorFor(note))
                                    .replace(
                                      '{time}',
                                      formatTimestamp(note.created_at),
                                    )}
                                </Bidi>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
              <article className={styles.splitPane}>
                <button
                  type="button"
                  className={styles.backToList}
                  onClick={() => setMobileDetailOpen(false)}
                >
                  {m['s92.rec.notes.backToList']}
                </button>
                <header className={styles.readerHeader}>
                  {pinError && (
                    <p className={styles.searchNote} role="alert">
                      {m['s100.cl.notesPinFailed']}
                    </p>
                  )}
                  <div className={`${styles.metadata} ${styles.readerMeta}`}>
                    <span className={styles.avatar} aria-hidden>
                      {(activeRecordNote.author_display_name ?? '?')
                        .split(/\s+/)
                        .map((part) => part.charAt(0))
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <div className={styles.readerByline}>
                      <strong>
                        <Bidi>{authorFor(activeRecordNote)}</Bidi>
                      </strong>
                      <time dateTime={activeRecordNote.created_at}>
                        <Bidi>
                          {formatTimestamp(activeRecordNote.created_at)}
                        </Bidi>
                      </time>
                    </div>
                  </div>
                  {activeRecordNote.edited_at && (
                    <div className={styles.metadata}>
                      {m['clientNotes.editedMarker'].replace(
                        '{time}',
                        formatTimestamp(activeRecordNote.edited_at as string),
                      )}
                    </div>
                  )}
                  {editingId !== activeRecordNote.id && (
                    <div className={styles.readerActions}>
                      {props.onPin && (
                        <button
                          type="button"
                          className={styles.pinButton}
                          aria-pressed={Boolean(activeRecordNote.pinned_at)}
                          onClick={() => togglePin(activeRecordNote)}
                        >
                          {activeRecordNote.pinned_at ? (
                            <PinOff aria-hidden size={14} />
                          ) : (
                            <Pin aria-hidden size={14} />
                          )}
                          {activeRecordNote.pinned_at
                            ? m['s100.cl.notesUnpin']
                            : m['s100.cl.notesPin']}
                        </button>
                      )}
                      {canEditNote(activeRecordNote, actorId, role) &&
                        pendingEdits.length === 0 && (
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={
                              deletingNoteIds.includes(activeRecordNote.id) ||
                              savingNoteId === activeRecordNote.id
                            }
                            onClick={() => startEdit(activeRecordNote)}
                          >
                            {m['clientNotes.edit']}
                          </Button>
                        )}
                      {!canEditNote(activeRecordNote, actorId, role) && (
                        <span className={styles.metadata}>
                          {m['s100.cl.notesLocked']}
                        </span>
                      )}
                      {canDeleteNote(activeRecordNote, role) && (
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={
                            deletingNoteIds.includes(activeRecordNote.id) ||
                            savingNoteId === activeRecordNote.id
                          }
                          onClick={() => setDeleteTargetId(activeRecordNote.id)}
                        >
                          {m['clientNotes.delete']}
                        </Button>
                      )}
                    </div>
                  )}
                </header>
                {editingId === activeRecordNote.id ? (
                  <div className={styles.editor}>
                    <label className={styles.field}>
                      {m['clientNotes.noteLabel']}
                      <textarea
                        className={styles.textarea}
                        rows={6}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        aria-label={m['clientNotes.noteLabel']}
                        readOnly={saving || unknownEdit}
                      />
                    </label>
                    <span className={styles.counter}>
                      {counterText(editDraft)}
                    </span>
                    {saveError && <Alert tone="error" title={saveError} />}
                    <div className={styles.actions}>
                      <Button
                        type="button"
                        onClick={() => handleUpdate(activeRecordNote.id)}
                        busy={saving}
                        disabled={saving}
                      >
                        {saving
                          ? m['clientNotes.saving']
                          : unknownEdit
                            ? m['clientNotes.retry']
                            : m['clientNotes.saveChanges']}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={cancelEdit}
                      >
                        {m['clientNotes.cancel']}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={styles.body}>
                      <Bidi>{activeRecordNote.body}</Bidi>
                    </div>
                  </>
                )}
              </article>
            </div>
          )}

          {notes.length > 0 && !record && (
            <ul className={styles.list}>
              {notes.map((note) => {
                const editing = editingId === note.id;
                const authorLabel = note.author_display_name
                  ? `${note.author_display_name}${note.author_deactivated ? (locale === 'ar' ? ' (متوقف)' : ' (deactivated)') : ''}`
                  : m['clientNotes.unavailableAuthor'];
                return (
                  <li key={note.id} className={styles.note}>
                    <div className={styles.metadata}>
                      <Bidi>
                        {m['clientNotes.byline']
                          .replace('{author}', authorLabel)
                          .replace('{time}', formatTimestamp(note.created_at))}
                      </Bidi>
                    </div>
                    {note.edited_at && (
                      <div className={styles.metadata}>
                        {m['clientNotes.editedMarker'].replace(
                          '{time}',
                          formatTimestamp(note.edited_at as string),
                        )}
                      </div>
                    )}
                    {editing ? (
                      <div className={styles.editor}>
                        <label className={styles.field}>
                          {m['clientNotes.noteLabel']}
                          <textarea
                            className={styles.textarea}
                            rows={5}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            aria-label={m['clientNotes.noteLabel']}
                            readOnly={saving || unknownEdit}
                          />
                        </label>
                        <span className={styles.counter}>
                          {counterText(editDraft)}
                        </span>
                        {saveError && <Alert tone="error" title={saveError} />}
                        <div className={styles.actions}>
                          <Button
                            type="button"
                            onClick={() => handleUpdate(note.id)}
                            busy={saving}
                            disabled={saving}
                          >
                            {saving
                              ? m['clientNotes.saving']
                              : unknownEdit
                                ? m['clientNotes.retry']
                                : m['clientNotes.saveChanges']}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={cancelEdit}
                          >
                            {m['clientNotes.cancel']}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className={styles.body}>
                          <Bidi>{note.body}</Bidi>
                        </div>
                        <div className={styles.actions}>
                          {canEditNote(note, actorId, role) &&
                            pendingEdits.length === 0 && (
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={
                                  deletingNoteIds.includes(note.id) ||
                                  savingNoteId === note.id
                                }
                                onClick={() => startEdit(note)}
                              >
                                {m['clientNotes.edit']}
                              </Button>
                            )}
                          {canDeleteNote(note, role) && (
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={
                                deletingNoteIds.includes(note.id) ||
                                savingNoteId === note.id
                              }
                              onClick={() => setDeleteTargetId(note.id)}
                            >
                              {m['clientNotes.delete']}
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {canCreate &&
            !editingId &&
            !record &&
            !createEditorClosed &&
            createForm}

          {canCreate && !editingId && createEditorClosed && unknownCreate && (
            <Alert tone="error" title={m['clientNotes.saveError']}>
              <Button
                type="button"
                disabled={saving}
                onClick={() => void handleCreate()}
              >
                {m['clientNotes.retry']}
              </Button>
            </Alert>
          )}

          {canCreate &&
            !editingId &&
            !record &&
            createEditorClosed &&
            !unknownCreate && (
              <Button
                type="button"
                onClick={() => setCreateEditorClosed(false)}
              >
                {m['clientNotes.create']}
              </Button>
            )}

          {pendingEdits
            .filter((pending) => pending.noteId !== editingId)
            .map((pending) => (
              <Alert
                key={pending.noteId}
                tone="error"
                title={
                  pending.status === 'denied'
                    ? m['clientNotes.permissionRefused']
                    : m['clientNotes.saveError']
                }
              >
                <Button
                  type="button"
                  disabled={saving || deletingNoteIds.includes(pending.noteId)}
                  onClick={() =>
                    void handleUpdate(pending.noteId, pending.body)
                  }
                >
                  {m['clientNotes.retry']}
                </Button>
              </Alert>
            ))}

          {moreLoadFailed && (
            <Alert tone="error" title={m['clientNotes.loadError']}>
              <Button type="button" onClick={() => void loadMore()}>
                {m['clientNotes.retry']}
              </Button>
            </Alert>
          )}

          {hasMore && (
            <Button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore
                ? m['clientNotes.loading']
                : m['clientNotes.loadMore']}
            </Button>
          )}

          {exitOpen && (
            <Confirm
              open
              title={m['clientNotes.exitWarning.title']}
              description={
                exitMode === 'inflight'
                  ? m['clientNotes.exitWarning.bodyInFlight']
                  : exitMode === 'unknown'
                    ? m['clientNotes.saveError']
                    : m['clientNotes.exitWarning.body']
              }
              confirmLabel={m['clientNotes.exitWarning.discard']}
              cancelLabel={m['clientNotes.exitWarning.stay']}
              onConfirm={confirmDiscard}
              onCancel={stay}
            />
          )}
          {deleteTargetId !== null && (
            <Confirm
              open
              title={m['clientNotes.deleteDialogTitle']}
              description={m['clientNotes.deleteDialogBody']}
              confirmLabel={m['clientNotes.deleteDialogConfirm']}
              cancelLabel={m['clientNotes.cancel']}
              tone="destructive"
              onConfirm={() => void handleDelete(deleteTargetId)}
              onCancel={() => setDeleteTargetId(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

export default ClientNotes;

// Aliases for common naming
export { ClientNotes as ClientNotesTab };
export { ClientNotes as ClientNotesPanel };
