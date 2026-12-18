'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { templatesHref } from '../../../lib/food-library/model';
import type { NutritionDocumentV1 } from '../../../lib/plans/nutrition/types';
import { writeNutritionLab } from './nutrition-lab-actions';

export type NutritionLabStatus =
  'idle' | 'success' | 'failure' | 'stale' | 'blocked';

/**
 * Draft autosave / publish / template write loop shared by the client Nutrition
 * Lab and the template editor. Extracted verbatim from NutritionLab (S92 P06):
 * same server action, same idempotency keys, same stale-version handling.
 */
export function useNutritionLabWrite({
  initial,
  workspaceId,
  id,
  version,
  published,
  publishedDraftVersion,
  templateName,
}: {
  initial: NutritionDocumentV1;
  workspaceId: string;
  id?: string;
  version: number;
  published?: number;
  /** Draft version the latest published revision was made from. */
  publishedDraftVersion?: number;
  templateName?: string;
}) {
  const router = useRouter();
  const isTemplate = templateName !== undefined;
  const [document, setDocument] = useState(initial);
  const [name, setName] = useState(templateName ?? '');
  const [last, setLast] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [draftVersion, setDraftVersion] = useState(version);
  const [publishedFrom, setPublishedFrom] = useState(publishedDraftVersion);
  const [status, setStatus] = useState<NutritionLabStatus>('idle');
  const receipt = useRef({ id, version, published: published ?? 0 });
  const pending = useRef(false);
  const request = useRef<{
    kind: string;
    document: NutritionDocumentV1;
    title: string;
    key: string;
  } | null>(null);
  const dirty = document !== last;
  const write = useCallback(
    async (mode: 'draft' | 'publish' | 'template'): Promise<boolean> => {
      if (pending.current || status === 'stale' || (mode === 'draft' && !dirty))
        return false;
      pending.current = true;
      setBusy(true);
      setStatus('idle');
      const current = request.current;
      const key =
        current?.document === document &&
        current.title === name &&
        current.kind === mode
          ? current.key
          : crypto.randomUUID();
      request.current = { kind: mode, document, title: name, key };
      try {
        const result = await writeNutritionLab({
          mode,
          workspaceId,
          ...receipt.current,
          operationKey: key,
          document,
          title: name,
        });
        if (result.status !== 'ok') {
          setStatus(
            result.status === 'stale_version'
              ? 'stale'
              : result.status === 'publish_blocked'
                ? 'blocked'
                : 'failure',
          );
          return false;
        }
        request.current = null;
        if (mode === 'publish') {
          receipt.current.published = result.version;
          setPublishedFrom(receipt.current.version);
          router.refresh();
        } else {
          receipt.current.version = result.version;
          setDraftVersion(result.version);
          setLast(document);
          if ('id' in result && result.id) {
            receipt.current.id = result.id;
            router.replace(templatesHref(workspaceId), { scroll: false });
          }
        }
        setStatus('success');
        return true;
      } catch {
        setStatus('failure');
        return false;
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [dirty, document, name, router, status, workspaceId],
  );
  /** Continue from a draft the server wrote outside this loop (request approval). */
  const adopt = useCallback(
    (next: NutritionDocumentV1, nextVersion: number) => {
      receipt.current.version = nextVersion;
      setDraftVersion(nextVersion);
      setDocument(next);
      setLast(next);
      setStatus('idle');
    },
    [],
  );
  useEffect(() => {
    if (
      isTemplate ||
      !dirty ||
      busy ||
      status === 'failure' ||
      status === 'stale'
    )
      return;
    const timer = window.setTimeout(() => void write('draft'), 600);
    return () => window.clearTimeout(timer);
  }, [busy, dirty, isTemplate, status, write]);
  useEffect(() => {
    if (!dirty && !busy && name === (templateName ?? '')) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [busy, dirty, name, templateName]);
  return {
    document,
    setDocument,
    name,
    setName,
    dirty,
    busy,
    status,
    isPublished: !dirty && draftVersion === publishedFrom,
    write,
    isTemplate,
    draftVersion,
    adopt,
  };
}
