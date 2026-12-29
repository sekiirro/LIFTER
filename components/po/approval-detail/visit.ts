'use client';

/**
 * What this visit already knows about a workspace's registrations, shared by the list and the review: the stories, which
 * request went out for a decision, and the lists that were shown. Sending again from either page is the same request.
 */
import {
  usualSort,
  type About,
  type Query,
  type Reading,
  type Room,
} from '../../../lib/platform-owner/registration-approvals';
import { Stories, type ApprovalsPort } from '../approvals/store';

export type ReviewPort = ApprovalsPort & {
  about(id: string): Promise<About | null>;
  room(): Promise<Room | null>;
};
export type Visit = {
  port: ReviewPort;
  stories: Stories;
  list(query: Query): Reading | null;
  keep(query: Query, reading: Reading | null): void;
};

export function visitTo(port: ReviewPort, sent?: Map<string, string>): Visit {
  const lists = new Map<string, Reading>();
  const key = (q: Query) =>
    JSON.stringify([q.tab, q.q, q.pkg, q.currency, q.sort, q.page]);
  const keep = (query: Query, reading: Reading | null) => {
    if (!reading) return;
    const { tab, page } = reading.list;
    /* A link to one person is answered with the list they are in, which may not be the one that was asked for. */
    lists.set(
      key(
        tab === query.tab
          ? { ...query, page }
          : { tab, q: '', pkg: '', currency: '', sort: usualSort(tab), page },
      ),
      reading,
    );
  };
  const fresh = <T>(answer: Promise<T>) => {
    lists.clear();
    return answer.finally(() => lists.clear());
  };
  const knowing: ReviewPort = {
    ...port,
    list: async (query) => {
      const got = await port.list(query);
      keep(query, got);
      return got;
    },
    /* Whatever a decision does, the lists from before it are no longer true. Nor is one that was read while it was on its way. */
    approve: (a) => fresh(port.approve(a)),
    reject: (id, k) => fresh(port.reject(id, k)),
  };
  return {
    port: knowing,
    stories: new Stories(knowing, sent),
    list: (query) => lists.get(key(query)) ?? null,
    keep,
  };
}
