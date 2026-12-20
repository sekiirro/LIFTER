'use client';
/**
 * Forms Studio session (T8): load / open / edit / undo / autosave / save / publish / retire / copy /
 * set onboarding default against the existing FormsStaffAdapter (same server actions as the WO
 * studio). No engine logic lives here — edits go through lib/forms/builder-model.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { scheduleDraftAutosave } from '../../../lib/forms/autosave-timing';
import {
  blankDraft,
  findInvalidDependencies,
  titleIsValid,
} from '../../../lib/forms/builder-model';
import type {
  FormsStaffAdapter,
  FormsStaffResult,
  FormsStaffRole,
  FormsStaffSnapshot,
  LocalizedFormsCopy,
  StaffFormDraft,
} from '../../../lib/forms/staff-contracts';

export type SessionIssue =
  | null
  | 'title'
  | 'conflict'
  | 'invalid'
  | 'forbidden'
  | 'missing'
  | 'weekly_selected'
  | 'default_selected'
  | 'invalid_translation'
  | 'cycle'
  | 'dependency'
  | 'error';

/** Problems only a reload can fix; every other one clears on the next edit so autosave resumes. */
export const needsReload = (issue: SessionIssue) =>
  issue === 'conflict' || issue === 'missing';

const snap = (form: StaffFormDraft | null) =>
  form
    ? JSON.stringify({
        t: form.title,
        s: form.sections,
        q: form.questions,
        d: form.deadlineDays,
      })
    : '';

export type StudioSession = ReturnType<typeof useStudioSession>;

export function useStudioSession(
  adapter: FormsStaffAdapter,
  role: FormsStaffRole,
) {
  const [snapshot, setSnapshot] = useState<
    FormsStaffSnapshot | 'loading' | 'error'
  >('loading');
  const [form, setFormState] = useState<StaffFormDraft | null>(null);
  const [savedSnap, setSavedSnap] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<SessionIssue>(null);
  const [history, setHistory] = useState<{
    past: StaffFormDraft[];
    future: StaffFormDraft[];
  }>({ past: [], future: [] });
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const firstDirtyAt = useRef<number | null>(null);
  const saveIntent = useRef<{ payload: string; id: string } | null>(null);
  const mutation = useRef(false);
  const latest = useRef<StaffFormDraft | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    adapter
      .load()
      .then((s) => live && setSnapshot(s))
      .catch(() => live && setSnapshot('error'));
    return () => {
      live = false;
    };
  }, [adapter, reload]);

  const dirty = form !== null && snap(form) !== savedSnap;
  const editable = form?.status === 'draft';

  // Warn before the tab closes with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = useCallback((next: StaffFormDraft) => {
    const prev = latest.current;
    if (prev)
      setHistory((h) => ({ past: [...h.past.slice(-49), prev], future: [] }));
    setFormState(next);
    latest.current = next;
    setIssue((current) => (needsReload(current) ? current : null));
    if (firstDirtyAt.current === null) firstDirtyAt.current = Date.now();
  }, []);

  /** Undo/redo restore content only: id, revision and status stay what the server last said. */
  const restore = (content: StaffFormDraft, current: StaffFormDraft) => {
    const restored = {
      ...content,
      id: current.id,
      revision: current.revision,
      status: current.status,
    };
    setFormState(restored);
    latest.current = restored;
    setIssue((value) => (needsReload(value) ? value : null));
    if (firstDirtyAt.current === null) firstDirtyAt.current = Date.now();
  };
  const undo = () => {
    const prev = history.past.at(-1);
    const current = latest.current;
    if (!prev || !current || busy) return;
    setHistory({
      past: history.past.slice(0, -1),
      future: [current, ...history.future],
    });
    restore(prev, current);
  };
  const redo = () => {
    const next = history.future[0];
    const current = latest.current;
    if (!next || !current || busy) return;
    setHistory({
      past: [...history.past, current],
      future: history.future.slice(1),
    });
    restore(next, current);
  };

  const open = (next: StaffFormDraft) => {
    setFormState(next);
    latest.current = next;
    setSavedSnap(snap(next));
    setIsNew(false);
    setIssue(null);
    setSavedAt(null);
    setHistory({ past: [], future: [] });
    firstDirtyAt.current = null;
  };
  const close = () => {
    setFormState(null);
    latest.current = null;
    setIssue(null);
  };

  const upsert = (saved: StaffFormDraft) =>
    setSnapshot((current) =>
      typeof current === 'string'
        ? current
        : {
            ...current,
            forms: [...current.forms.filter((f) => f.id !== saved.id), saved],
          },
    );

  const accept = (
    result: FormsStaffResult,
    submitted?: StaffFormDraft,
  ): StaffFormDraft | null => {
    if (result.status !== 'ok') {
      setIssue(result.status);
      return null;
    }
    setIssue(null);
    const pending = latest.current;
    const changedWhileSaving =
      submitted &&
      pending &&
      pending.id === submitted.id &&
      snap(pending) !== snap(submitted);
    const next = changedWhileSaving
      ? {
          ...pending!,
          revision: result.form.revision,
          status: result.form.status,
        }
      : result.form;
    latest.current = next;
    if (!changedWhileSaving) firstDirtyAt.current = null;
    setFormState(next);
    setSavedSnap(snap(result.form));
    setIsNew(false);
    setSavedAt(Date.now());
    upsert(result.form);
    return result.form;
  };

  async function guarded<T>(run: () => Promise<T>): Promise<T | null> {
    if (mutation.current) return null;
    mutation.current = true;
    setBusy(true);
    try {
      return await run();
    } catch {
      setIssue('error');
      return null;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  async function save(): Promise<StaffFormDraft | null> {
    const current = latest.current;
    if (!current || current.status !== 'draft') return null;
    if (!titleIsValid(current)) {
      setIssue('title');
      return null;
    }
    const depIssues = findInvalidDependencies(current);
    if (depIssues.length) {
      setIssue(
        depIssues.some((d) => d.code === 'condition_cycle')
          ? 'cycle'
          : 'dependency',
      );
      return null;
    }
    return guarded(async () => {
      const payload = snap(current);
      if (saveIntent.current?.payload !== payload)
        saveIntent.current = { payload, id: globalThis.crypto.randomUUID() };
      const result = await adapter.saveDraft(
        role,
        current,
        saveIntent.current.id,
      );
      const ok = accept(result, current);
      if (ok) saveIntent.current = null;
      return ok;
    });
  }

  // Autosave with the WO studio's timing (1.5 s debounce, 10 s max unsaved).
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const changedAt = firstDirtyAt.current;
    if (
      !form ||
      !editable ||
      !dirty ||
      busy ||
      issue ||
      changedAt === null ||
      !titleIsValid(form)
    )
      return;
    return scheduleDraftAutosave(() => void saveRef.current(), changedAt);
  }, [form, editable, dirty, busy, issue]);

  /** Blank draft, or a copy of `sourceId` under the given title. Rejects when the copy fails. */
  const create = async (
    title: LocalizedFormsCopy,
    firstSection: LocalizedFormsCopy,
    sourceId: string | null = null,
  ) => {
    if (sourceId) {
      const copied = await guarded(async () =>
        accept(await adapter.copy(role, sourceId)),
      );
      if (!copied) throw new Error('copy');
      const next = { ...copied, title };
      latest.current = next;
      firstDirtyAt.current = Date.now();
      setFormState(next);
      setHistory({ past: [], future: [] });
      return;
    }
    const draft: StaffFormDraft = {
      ...blankDraft(globalThis.crypto.randomUUID()),
      title,
      sections: [{ id: 'section-1', title: firstSection }],
    };
    setFormState(draft);
    latest.current = draft;
    setSavedSnap('');
    setIsNew(true);
    setIssue(null);
    setHistory({ past: [], future: [] });
    firstDirtyAt.current = Date.now();
  };

  /** Published form → editable draft of the next version (server creates it on save). */
  const startEditing = () =>
    guarded(async () => {
      const current = latest.current;
      if (!current || current.status !== 'published') return null;
      const result = accept(await adapter.saveDraft(role, current));
      if (result) setHistory({ past: [], future: [] });
      return result;
    });

  const publish = () =>
    guarded(async () => {
      let draft = latest.current;
      if (!draft) return null;
      if (!titleIsValid(draft)) {
        setIssue('title');
        return null;
      }
      const depIssues = findInvalidDependencies(draft);
      if (depIssues.length) {
        setIssue(
          depIssues.some((d) => d.code === 'condition_cycle')
            ? 'cycle'
            : 'dependency',
        );
        return null;
      }
      if (snap(draft) !== savedSnap || isNew) {
        const saved = accept(await adapter.saveDraft(role, draft), draft);
        if (!saved) return null;
        draft = saved;
      }
      return accept(await adapter.publish(role, draft.id));
    });

  const retire = () =>
    guarded(async () => {
      const current = latest.current;
      if (!current) return null;
      return accept(await adapter.retire(role, current.id));
    });

  /** Re-reads from the server and reopens the current form, dropping local edits. */
  const reloadOpen = () =>
    guarded(async () => {
      const id = latest.current?.id;
      const loaded = await adapter.load();
      setSnapshot(loaded);
      const found = loaded.forms.find((f) => f.id === id);
      if (found) open(found);
      else close();
      return true;
    });

  const copy = (formId: string) =>
    guarded(async () => {
      const result = accept(await adapter.copy(role, formId));
      if (result) setHistory({ past: [], future: [] });
      return result;
    });

  const selectDefault = (formId: string) =>
    guarded(async () => {
      const result = await adapter.selectDefaultOnboardingForm(role, formId);
      if (result.status !== 'ok') {
        setIssue(result.status === 'unavailable' ? 'error' : result.status);
        return null;
      }
      setSnapshot((current) =>
        typeof current === 'string'
          ? current
          : { ...current, defaultOnboardingFormId: formId },
      );
      return formId;
    });

  return {
    snapshot,
    refresh: () => setReload((n) => n + 1),
    reloadOpen,
    /** True when the latest edits are not what the server holds (safe to read after an await). */
    hasUnsaved: (saved: StaffFormDraft) => snap(latest.current) !== snap(saved),
    form,
    open,
    close,
    create,
    edit,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    dirty,
    isNew,
    editable,
    busy,
    issue,
    clearIssue: () => setIssue(null),
    savedAt,
    save,
    startEditing,
    publish,
    retire,
    copy,
    selectDefault,
  };
}
