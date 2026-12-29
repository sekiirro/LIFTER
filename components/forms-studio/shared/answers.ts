'use client';

/** One place that decides who is next, what stands out, and what to compare with. Both readers use it. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StudioForm } from '../../../lib/forms-studio/model';
import {
  standingOf,
  standouts,
  type Entry,
} from '../../../lib/forms-studio/review';
import type { DeliveryClient } from '../../../lib/forms-studio/delivery';
import { useStudio } from './studio';

/** Shown to the client but never answered: notes, and name and age taken from the profile. */
export const SILENT: ReadonlySet<string> = new Set([
  'displayOnly',
  'profileText',
  'computedAge',
]);

export type Person = {
  client: Pick<DeliveryClient, 'id' | 'name'>;
  entries: Entry[];
  last: Entry;
  /** `new` while any of their replies waits to be read. */
  state: Entry['state'];
  loud: number;
};
const RANK: Record<Entry['state'], number> = {
  new: 0,
  missed: 1,
  waiting: 2,
  seen: 3,
};

/** Every reply of theirs that nobody read yet: reading a person reads all of them. */
export const unreadOf = (p: Person) =>
  p.entries.filter((e) => e.state === 'new').map((e) => e.id);

export function useAnswers(form: StudioForm) {
  const {
    entries,
    personOf,
    clientId,
    go,
    markSeen,
    askedIn,
    tally,
    moreUnread,
  } = useStudio();
  const newest = (form.live ?? form.draft).questions;
  const people = useMemo<Person[]>(() => {
    const by = new Map<string, Entry[]>();
    for (const e of entries) {
      if (e.formId !== form.draft.id) continue;
      const list = by.get(e.clientId);
      if (list) list.push(e);
      else by.set(e.clientId, [e]);
    }
    return [...by]
      .flatMap(([id, list]): Person[] => {
        const client = personOf(id);
        if (!client) return [];
        const sorted = list.sort((a, b) => a.sentOn.localeCompare(b.sentOn));
        const last = sorted.at(-1)!;
        const before = sorted.slice(0, -1).findLast((e) => e.answeredOn);
        return [
          {
            client,
            entries: sorted,
            last,
            state: standingOf(sorted),
            loud:
              last.answeredOn && !last.brief
                ? standouts(
                    askedIn(last)?.questions ?? newest,
                    last.answers,
                    before?.answers ?? null,
                  ).length
                : 0,
          },
        ];
      })
      .sort(
        (a, b) =>
          RANK[a.state] - RANK[b.state] ||
          b.loud - a.loud ||
          a.client.name.en.localeCompare(b.client.name.en),
      );
  }, [entries, personOf, form.draft.id, askedIn, newest]);
  // The order is fixed while reading: marking one as read must not shuffle the queue under the coach, and more people
  // arriving stand after those already there.
  const [order, setOrder] = useState<readonly string[]>([]);
  const byId = useMemo(
    () => new Map(people.map((p) => [p.client.id, p])),
    [people],
  );
  const known = new Set(order);
  const late = people.filter((p) => !known.has(p.client.id));
  if (late.length) setOrder([...order, ...late.map((p) => p.client.id)]);
  const queue = useMemo(
    () => order.flatMap((id) => byId.get(id) ?? []),
    [order, byId],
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
  const listed = queue.filter((p) => p.state === 'new').length;
  const left = tally?.new ?? listed;
  /* More people wait than are listed, and those are nearly read: the next ones are fetched before they are needed. */
  const asking = useRef(-1);
  useEffect(() => {
    if (left <= listed || listed > 5 || asking.current === left) return;
    asking.current = left;
    moreUnread();
  }, [left, listed, moreUnread]);
  /** Read, and on to the next one still waiting to be read. */
  const done = useCallback(() => {
    if (!now) return null;
    markSeen(unreadOf(now));
    const next = [...queue.slice(at + 1), ...queue.slice(0, at)].find(
      (p) => p.state === 'new',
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
    /** Clients whose reply waits to be read, also those not listed yet. */
    left,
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
