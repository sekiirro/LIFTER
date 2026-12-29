'use client';

/* The workspace's own programs behind the page: its library, its templates, and the actions that change them. */
import { useRouter } from 'next/navigation';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { Locale } from '../../lib/design/preferences';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';
import {
  EXERCISE_BY_ID,
  refOf,
  stock,
  type StoredExercise,
} from '../workout-lab/data/library';
import { writeWorkoutLabTemplate } from '../workout-planner/workout-lab-actions';
import {
  assignTemplateAction,
  readAssignContextAction,
  retireTemplateAction,
  searchAssignClientsAction,
} from './actions';
import type { Api } from './find/api';
import { Discover } from './find/Discover';
import type { Rec } from './find/program';
import { sharedHref } from './find/Share';

const never = () => () => undefined;
/** An answer that got lost is an answer that says no. */
const asked = <T,>(p: Promise<T>) =>
  p.catch(() => ({ status: 'unavailable' as const }));
const links = (workspaceId: string) => {
  const base = `/workout-templates?workspace=${encodeURIComponent(workspaceId)}`;
  return {
    fresh: `${base}&template=new`,
    one: (id: string) => `${base}&template=${id}`,
    draft: (client: string, draft: string) =>
      `/clients/${client}?workspace=${encodeURIComponent(workspaceId)}&tab=workout&plan=${draft}`,
  };
};

export function Templates({
  workspaceId,
  packed: served,
  library,
  unreadable,
  me,
  person,
  now,
  locale: initial,
  sharing = false,
}: {
  workspaceId: string;
  /** The programs, as one text: a thousand of them travel and open much faster than as objects. null: they could not be
      read. */
  packed: string | null;
  library: StoredExercise[];
  unreadable: number;
  /** The signed-in person's own name, for what they save from here. */ me:
    string | null;
  /** Their id: what is kept in this browser is theirs alone. */ person: string;
  now: number;
  locale: Locale;
  /** Only the platform owner sends templates to other workspaces. */ sharing?: boolean;
}) {
  const { locale } = useLocaleMessages(initial);
  const router = useRouter();
  /* The library belongs to the workspace and lives in the browser: the server never holds one between two people. */
  const here = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const [changed, setChanged] = useState<{ of: string; list: Rec[] } | null>(
    null,
  );
  const records = useMemo(() => {
    if (!here || !served) return null;
    stock(library, workspaceId);
    /* What was just saved is there at once; the server's own answer takes its place when it arrives. */
    return changed?.of === served
      ? changed.list
      : (JSON.parse(served) as Rec[]);
  }, [here, served, library, workspaceId, changed]);

  const latest = useRef<{ served: string | null; records: Rec[] | null }>({
    served,
    records,
  });
  useLayoutEffect(() => {
    latest.current = { served, records };
  });
  const names = useRef(new Map<string, string>());
  /** One key for one wish: the same thing sent twice, after an answer that got lost, is done once. */
  const keys = useRef(new Map<string, string>());

  const api = useMemo((): Api => {
    const find = (id: string) =>
      latest.current.records?.find((r) => r.id === id);
    const put = (f: (was: Rec[]) => Rec[]) => {
      const { served, records } = latest.current;
      if (served && records) setChanged({ of: served, list: f(records) });
      router.refresh();
    };
    const keyed = async <T extends { status: string }>(
      wish: string,
      act: (key: string) => Promise<T>,
    ) => {
      const key = keys.current.get(wish) ?? crypto.randomUUID();
      keys.current.set(wish, key);
      const r = await act(key);
      if (r.status !== 'unavailable') keys.current.delete(wish);
      return r;
    };
    const version = async (
      rec: Rec,
      title: string,
      document: WorkoutDocumentV1,
      wish: string,
    ) => {
      const r = await keyed(
        `${wish}.${rec.id}.${rec.version}.${title}`,
        (operationKey) =>
          asked(
            writeWorkoutLabTemplate({
              workspaceId,
              templateId: rec.id,
              version: rec.version,
              title,
              document,
              operationKey,
            }),
          ),
      );
      if (r.status === 'ok') {
        put((was) =>
          was.map((x) =>
            x.id === rec.id
              ? {
                  ...x,
                  title: title.trim(),
                  document,
                  version: r.version,
                  savedAt: new Date().toISOString(),
                  by: me,
                }
              : x,
          ),
        );
        return 'ok' as const;
      }
      if (r.status !== 'stale_version') return 'failed' as const;
      router.refresh();
      return 'stale' as const;
    };
    return {
      async rename(id, title) {
        const rec = find(id);
        return rec ? version(rec, title, rec.document, 'name') : 'failed';
      },
      async replace(id, item, exercise) {
        const rec = find(id),
          e = EXERCISE_BY_ID.get(exercise),
          ref = refOf(exercise);
        if (!rec || !e || !ref) return 'failed';
        const document = {
          ...rec.document,
          days: rec.document.days.map((d) => ({
            ...d,
            items: d.items.map((i) =>
              i.id === item
                ? {
                    ...i,
                    name: e.en,
                    exercise: ref,
                    /* The one that stands here now is not its own substitute. */
                    alternatives: (
                      i.alternatives as { identity_id: string }[]
                    ).filter((a) => a.identity_id !== exercise),
                  }
                : i,
            ),
          })),
        } as WorkoutDocumentV1;
        return version(rec, rec.title, document, `swap.${item}.${exercise}`);
      },
      async duplicate(id, title) {
        const rec = find(id);
        if (!rec) return null;
        const name = title.slice(0, 200);
        const r = await keyed(`copy.${id}.${rec.version}`, (operationKey) =>
          asked(
            writeWorkoutLabTemplate({
              workspaceId,
              title: name,
              document: rec.document,
              operationKey,
            }),
          ),
        );
        if (r.status !== 'ok') return null;
        put((was) => [
          ...was,
          {
            ...rec,
            id: r.id,
            version: r.version,
            title: name,
            savedAt: new Date().toISOString(),
            by: me,
          },
        ]);
        return r.id;
      },
      async remove(id) {
        const rec = find(id);
        if (!rec) return false;
        const r = await keyed(`away.${id}.${rec.version}`, (operationKey) =>
          asked(
            retireTemplateAction({
              workspaceId,
              templateId: id,
              version: rec.version,
              operationKey,
            }),
          ),
        );
        if (r.status === 'ok') put((was) => was.filter((x) => x.id !== id));
        else if (r.status === 'stale_version') router.refresh();
        return r.status === 'ok';
      },
      async people(query, page) {
        const r = await asked(
          searchAssignClientsAction({ workspaceId, query, page }),
        );
        if (r.status !== 'ok') return null;
        for (const c of r.clients) names.current.set(c.clientId, c.name);
        return {
          list: r.clients.map((c) => ({
            id: c.clientId,
            name: c.name,
            code: c.code,
          })),
          more: r.hasMore,
        };
      },
      async person(id) {
        const r = await asked(
          readAssignContextAction({
            workspaceId,
            clientId: id,
            name: names.current.get(id) ?? '',
          }),
        );
        return r.status === 'ok'
          ? { coach: r.trainer, now: r.activePlan, others: r.drafts }
          : null;
      },
      async assign({ template, client, title, key }) {
        const rec = find(template);
        if (!rec) return null;
        const r = await asked(
          assignTemplateAction({
            workspaceId,
            clientId: client,
            templateId: template,
            version: rec.version,
            title,
            operationKey: key,
          }),
        );
        return r.status === 'ok' ? r.planId : null;
      },
    };
  }, [workspaceId, router, me]);
  const to = useMemo(
    () => ({
      ...links(workspaceId),
      ...(sharing ? { sent: sharedHref(workspaceId) } : {}),
    }),
    [workspaceId, sharing],
  );

  return (
    <Discover
      records={records}
      failed={!served}
      unread={unreadable}
      now={now}
      locale={locale}
      links={to}
      api={api}
      retry={() => router.refresh()}
      sendFrom={sharing ? workspaceId : undefined}
      person={person}
      gym={workspaceId}
    />
  );
}
