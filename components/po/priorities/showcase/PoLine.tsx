'use client';

/** The Line as the product runs it, on the prototype's sample data. */
import { useMemo } from 'react';
import type { PoPriorityKind } from '../../../../lib/platform-owner/priority-types';
import { decisionPlace, hrefOf } from '../../deck/core';
import { useDeckContext } from '../../deck/context';
import { PrioritiesContext, type Priorities } from '../context';
import type { Item } from '../model';
import { poPlan } from '../poPlan';
import { TheLine } from '../TheLine';
import type { Item as Sample } from './samples';
import { useLab } from './PoLab';

/** How old the page says it is once a refresh has failed. */
const LATE = 38 * 60_000;
const real = (i: Sample): Item =>
  i.kind === 'capacity'
    ? {
        ...i,
        seats: [{ kind: 'clients', used: i.used, limit: i.limit }],
      }
    : i.kind === 'fx_pending'
      ? {
          ...i,
          currency: 'USD',
          rateDay: i.rates === 1 ? i.rateDay : null,
          inReports: i.lines,
        }
      : i;

export function PoLine() {
  const lab = useLab();
  const shell = useDeckContext()!;
  /* Read earlier, so every wait was that much shorter then: the bars are those of the other samples. */
  const early = lab.stale ? LATE : 0;
  const items = useMemo(
    () =>
      lab.items.map((i) =>
        real(i.since === null ? i : { ...i, since: i.since - early }),
      ),
    [lab.items, early],
  );
  const { last } = lab;
  const sample = (item: Item) => lab.items.find((i) => i.key === item.key);
  const page: Priorities = {
    plan: poPlan,
    now: lab.now - early,
    status: lab.status,
    stale: lab.stale,
    busy: lab.busy,
    items,
    last: useMemo(
      () =>
        last && {
          ...last,
          item: real(last.item),
          missed: last.missed
            ? { name: last.missed, more: 0, reason: 'seats' }
            : undefined,
        },
      [last],
    ),
    dismiss: lab.dismiss,
    retry: lab.retry,
    rowsFailed: lab.rowsFailed,
    retryRows: lab.retryRows,
    settle: async (item, ids) => {
      const s = sample(item);
      if (s) await lab.finish(s, ids);
    },
    seats: async (item, _kind, to) => {
      const s = sample(item);
      if (s) await lab.finish(s, to);
      return !!s;
    },
    seen: (key) => void shell.markRead([key]),
    hrefOf: (item) =>
      hrefOf(
        decisionPlace({
          eventKey: item.key,
          kind: item.kind as PoPriorityKind,
          workspaceId: item.ws,
          workspaceName: '',
          createdAt: '',
          quantity: 1,
          href: '',
          read: true,
        }),
        lab.base,
      ),
  };
  return (
    <PrioritiesContext value={page}>
      <TheLine />
    </PrioritiesContext>
  );
}
