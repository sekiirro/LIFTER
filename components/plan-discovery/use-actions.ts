'use client';

/* What a press does. The page answers at once and the server confirms; if it does not, the change is taken back and said. */
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  archiveNutritionTemplate,
  copyToNutritionTemplate,
  favouriteNutritionTemplate,
  restoreNutritionTemplate,
  saveNutritionTemplateDetails,
  type Refusal,
} from '../../app/(app)/nutrition-template-actions';
import { templatesHref } from '../../lib/food-library/model';
import type { PlanEntry } from '../../lib/plan-discovery/types';
import type { LibraryActions, SaveInput } from './actions';
import { discoveryCopy, type Locale } from './copy';
import { say } from './say';
import { sharedHref } from './ShareWindow';
import type { Library } from './use-library';

export type Notice = {
  id: number;
  text: string;
  bad?: boolean;
  /** The one thing that can be done about it. */ act?: {
    label: string;
    run: () => void;
  };
};
type Reply = { status: 'ok' } | Refusal;
/** The connection broke on the way: nobody knows whether it was done, so the library is read again. */
const lost = (): Refusal => ({ status: 'failed' });

export function useNotices() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const next = useRef(0);
  const tell = useCallback(
    (text: string, more: Omit<Notice, 'id' | 'text'> = {}) =>
      setNotice({ id: (next.current += 1), text, ...more }),
    [],
  );
  return { notice, tell, hush: useCallback(() => setNotice(null), []) };
}

export function useActions({
  workspaceId,
  locale,
  library,
  tell,
  again,
  onAssign,
  onShare,
}: {
  workspaceId: string;
  locale: Locale;
  library: Library;
  tell: ReturnType<typeof useNotices>['tell'];
  /** Asks the open question once more. */ again: () => void;
  onAssign: (entry: PlanEntry, from: DOMRect | null) => void;
  onShare?: (entry: PlanEntry, from: DOMRect | null) => void;
}): LibraryActions {
  const router = useRouter();
  const { patch, reload, onDevice } = library;
  return useMemo((): LibraryActions => {
    const c = discoveryCopy(locale);
    const t = say(locale);
    const refused = (why: Refusal['status']) =>
      tell(t.refused[why], { bad: true });
    const fresh = () =>
      reload('templates').then(
        () => {
          if (!onDevice) again();
        },
        () => undefined,
      );
    /** Shown first, then asked. A refusal puts back only what this press changed. */
    const change = async (
      entry: PlanEntry,
      now: Partial<PlanEntry>,
      ask: () => Promise<Reply>,
    ): Promise<boolean> => {
      const was = Object.fromEntries(
        Object.keys(now).map((key) => [key, entry[key as keyof PlanEntry]]),
      );
      patch(entry.id, (e) => ({ ...e, ...now }));
      const reply = await ask().catch(lost);
      if (reply.status === 'ok') {
        if (!onDevice) void fresh();
        return true;
      }
      patch(entry.id, (e) => ({ ...e, ...was }));
      refused(reply.status);
      void fresh();
      return false;
    };
    const place = (entry: PlanEntry) => ({ workspaceId, templateId: entry.id });
    const archive = async (entry: PlanEntry) => {
      const key = crypto.randomUUID();
      if (
        await change(entry, { archived: true }, () =>
          archiveNutritionTemplate({
            ...place(entry),
            version: entry.versions[0]!.version,
            operationKey: key,
          }),
        )
      )
        tell(c.archivedDone(entry.name), {
          act: {
            label: c.undo,
            run: () =>
              void change(
                { ...entry, archived: true },
                { archived: false },
                () => restoreNutritionTemplate(place(entry)),
              ),
          },
        });
    };
    const restore = async (entry: PlanEntry) => {
      if (
        await change(entry, { archived: false }, () =>
          restoreNutritionTemplate(place(entry)),
        )
      )
        tell(c.restoredDone(entry.name), {
          act: {
            label: c.undo,
            run: () => void archive({ ...entry, archived: false }),
          },
        });
    };
    const copy = async (input: SaveInput, operationKey: string) => {
      const request = {
        workspaceId,
        source: input.from.source,
        plan: input.from.id,
        version: input.version,
        name: input.name,
        goal: input.goal,
        tags: input.tags,
        operationKey,
      };
      // The same request may be sent again: it makes one template. What was typed is not lost with the connection.
      const reply = await copyToNutritionTemplate(request)
        .catch(() => copyToNutritionTemplate(request))
        .catch(lost);
      if (reply.status !== 'ok')
        return tell(t.refused[reply.status], {
          bad: true,
          ...(reply.status === 'failed'
            ? {
                act: {
                  label: t.tryAgain,
                  run: () => void copy(input, operationKey),
                },
              }
            : {}),
        });
      await fresh();
      tell(
        reply.complete
          ? `${c.save.saved}: ${input.name}`
          : t.savedBare(input.name),
        { bad: !reply.complete },
      );
    };
    return {
      favourite: (entry) =>
        void change(entry, { favourite: !entry.favourite }, () =>
          favouriteNutritionTemplate({ ...place(entry), on: !entry.favourite }),
        ),
      archive: (entry) => void archive(entry),
      restore: (entry) => void restore(entry),
      duplicate: (entry) =>
        void copy(
          {
            name: t.copyName(entry.name).slice(0, 200),
            goal: entry.goal,
            tags: entry.tags,
            from: entry,
            version: entry.versions[0]!.version,
          },
          crypto.randomUUID(),
        ),
      assign: onAssign,
      share: onShare,
      shared: onShare && sharedHref(workspaceId),
      edit: (entry) => router.push(templatesHref(workspaceId, entry.id)),
      create: () => router.push(templatesHref(workspaceId, 'new')),
      save: (input) => {
        if (input.from.source === 'clients')
          return void copy(input, crypto.randomUUID());
        const { from: entry, name, goal, tags } = input;
        void change(entry, { name, goal, tags }, async () => {
          const reply = await saveNutritionTemplateDetails({
            ...place(entry),
            revision: entry.rev ?? 0,
            name,
            goal,
            tags,
          });
          if (reply.status === 'ok')
            patch(entry.id, (e) => ({ ...e, rev: reply.revision }));
          return reply;
        }).then((done) => {
          if (done) tell(c.save.saved);
        });
      },
    };
  }, [
    workspaceId,
    locale,
    patch,
    reload,
    onDevice,
    tell,
    again,
    onAssign,
    onShare,
    router,
  ]);
}
