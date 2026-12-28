'use client';

/** One place that decides who is next, what stands out, and what to compare with. Both readers use it. */
import { useCallback, useEffect, useMemo } from 'react';
import type { StudioForm } from '../../../lib/forms-studio/model';
import { standouts, type Entry } from '../../../lib/forms-studio/review';
import type { DeliveryClient } from '../../../lib/forms-studio/delivery';
import { useStudio } from './studio';

/** Shown to the client but never answered: notes, and name and age taken from the profile. */
export const SILENT: ReadonlySet<string> = new Set([
  'displayOnly',
  'profileText',
  'computedAge',
]);

export type Person = {
  client: DeliveryClient;
  entries: Entry[];
  last: Entry;
  loud: number;
};
const RANK: Record<Entry['state'], number> = {
  new: 0,
  missed: 1,
  waiting: 2,
  seen: 3,
};

export function useAnswers(form: StudioForm) {
  const { entries, clients, clientId, go, markSeen, askedIn } = useStudio();
  const newest = (form.live ?? form.draft).questions;
  const people = useMemo<Person[]>(() => {
    const by = new Map<string, Entry[]>();
    for (const e of entries)
      if (e.formId === form.draft.id)
        by.set(e.clientId, [...(by.get(e.clientId) ?? []), e]);
    return [...by]
      .map(([id, list]) => {
        const sorted = list.sort((a, b) => a.sentOn.localeCompare(b.sentOn));
        const last = sorted.at(-1)!;
        const before = sorted.slice(0, -1).findLast((e) => e.answeredOn);
        return {
          client: clients.find((c) => c.id === id)!,
          entries: sorted,
          last,
          loud: last.answeredOn
            ? standouts(
                askedIn(last)?.questions ?? newest,
                last.answers,
                before?.answers ?? null,
              ).length
            : 0,
        };
      })
      .sort(
        (a, b) =>
          RANK[a.last.state] - RANK[b.last.state] ||
          b.loud - a.loud ||
          a.client.name.en.localeCompare(b.client.name.en),
      );
  }, [entries, clients, form.draft.id, askedIn, newest]);
  // The order is fixed while reading: marking one as read must not shuffle the queue under the coach.
  const order = useMemo(() => people.map((p) => p.client.id), [people.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const queue = useMemo(
    () => order.flatMap((id) => people.find((p) => p.client.id === id) ?? []),
    [order, people],
  );
  const now = queue.find((p) => p.client.id === clientId) ?? null;
  // A reply is read beside the questions it answered, whatever the form asks today.
  const shown = now
    ? now.last.answeredOn
      ? now.last
      : now.entries.findLast((e) => e.answeredOn)
    : undefined;
  const asked = (shown && askedIn(shown)?.questions) || newest;
  const at = now ? queue.indexOf(now) : -1;
  const show = useCallback(
    (id: string | null, replace = true) => go({ client: id }, replace),
    [go],
  );
  const step = useCallback(
    (d: -1 | 1) => {
      const next = queue[at + d];
      if (next) show(next.client.id);
    },
    [at, queue, show],
  );
  /** Read, and on to the next one still waiting to be read. */
  const done = useCallback(() => {
    if (!now) return null;
    markSeen(now.last.id);
    const next = [...queue.slice(at + 1), ...queue.slice(0, at)].find(
      (p) => p.last.state === 'new',
    );
    if (next) show(next.client.id);
    return next ?? null;
  }, [at, markSeen, now, queue, show]);
  return {
    asked,
    queue,
    now,
    at,
    show,
    step,
    done,
    left: queue.filter((p) => p.last.state === 'new').length,
  };
}
export function useOpenFirst(
  ready: boolean,
  first: string | undefined,
  now: string | null,
  show: (id: string) => void,
) {
  useEffect(() => {
    if (ready && !now && first) show(first);
  }, [ready, now, first, show]);
}
