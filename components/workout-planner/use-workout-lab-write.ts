'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { publishWorkoutPlanAction } from '../../app/(app)/plans/publish-actions';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';
import { saveWorkoutLabDraft } from './workout-lab-actions';

export type WorkoutLabStatus = 'idle' | 'success' | 'failure' | 'stale';

/**
 * Client Workout Lab draft write loop (S92 P07). Same server actions, request
 * shape, idempotency-key reuse, 600 ms autosave and stale-version handling as
 * the WorkoutLab client mode it replaces (saveWorkoutLabDraft /
 * publishWorkoutPlanAction); only the presentation changed.
 */
export function useWorkoutLabWrite({
  initial,
  planId,
  version,
  published,
}: {
  initial: WorkoutDocumentV1;
  planId: string;
  version: number;
  published: number;
}) {
  const router = useRouter();
  const [document, setDocument] = useState(initial);
  const [last, setLast] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState<WorkoutLabStatus>('idle');
  const [publishedRevision, setPublishedRevision] = useState(published);
  const busyRef = useRef(false);
  const draftVersion = useRef(version);
  const pendingKey = useRef<{
    snapshot: WorkoutDocumentV1;
    key: string;
  } | null>(null);
  const dirty = document !== last;

  const saveDraft = useCallback(
    async (intent: 'autosave' | 'save_draft') => {
      if (busyRef.current || !dirty || status === 'stale') return;
      busyRef.current = true;
      setBusy(true);
      const snapshot = document;
      const current = pendingKey.current;
      const key =
        current?.snapshot === snapshot ? current.key : crypto.randomUUID();
      pendingKey.current = { snapshot, key };
      try {
        const result = await saveWorkoutLabDraft({
          planId,
          expectedDraftVersion: draftVersion.current,
          content: { kind: 'workout', schemaVersion: 1, document: snapshot },
          operationKey: key,
          intent,
        });
        if (result.status === 'ok') {
          draftVersion.current = result.receipt.draftVersion;
          pendingKey.current = null;
          setLast(snapshot);
          setStatus('success');
        } else
          setStatus(result.status === 'stale_version' ? 'stale' : 'failure');
      } catch {
        setStatus('failure');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [dirty, document, planId, status],
  );

  useEffect(() => {
    if (
      !dirty ||
      busy ||
      publishing ||
      (status !== 'idle' && status !== 'success')
    )
      return;
    const timer = window.setTimeout(() => void saveDraft('autosave'), 600);
    return () => window.clearTimeout(timer);
  }, [dirty, busy, publishing, status, saveDraft]);

  useEffect(() => {
    if (!dirty && !busy && !publishing) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty, busy, publishing]);

  /** Resolves true once the server confirms the publish. */
  const publish = useCallback(async (): Promise<boolean> => {
    if (dirty || busyRef.current || status === 'stale') return false;
    busyRef.current = true;
    setPublishing(true);
    try {
      const result = await publishWorkoutPlanAction({
        planId,
        expectedDraftVersion: draftVersion.current,
        expectedPublishedRevision: publishedRevision,
        operationKey: crypto.randomUUID(),
      });
      if (result.status === 'ok') {
        setPublishedRevision(result.receipt.revisionNumber);
        setStatus('success');
        router.refresh();
        return true;
      }
      setStatus(result.status === 'stale_version' ? 'stale' : 'failure');
      return false;
    } catch {
      setStatus('failure');
      return false;
    } finally {
      busyRef.current = false;
      setPublishing(false);
    }
  }, [dirty, planId, publishedRevision, router, status]);

  return {
    document,
    setDocument,
    dirty,
    busy,
    publishing,
    status,
    publishedRevision,
    saveDraft,
    publish,
  };
}
