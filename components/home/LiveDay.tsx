'use client';

/** The first page on the gym's own data. */
import { useMemo } from 'react';
import {
  approveFromHomeAction,
  lookHomeAction,
  readHomeAction,
  readHomeAfterAction,
  recordFromHomeAction,
} from '../../app/(app)/wo-home-actions';
import { invalidatePriorities } from '../../lib/priorities/invalidate';
import type { Day } from './day/model';
import { DayProvider, type DayPort } from './day/store';
import { Line } from './light/Line';

/** Older than this, the page came out of the browser's memory. */
const KEPT_MS = 20_000;

export function LiveDay({ first, who }: { first: Day; who: string }) {
  const ws = first.gym.id;
  const port = useMemo(
    (): DayPort => ({
      again: () => readHomeAction(who, ws),
      after: () => readHomeAfterAction(who, ws),
      look: async (item) => {
        const got = await lookHomeAction(who, ws, item);
        if (!got.known) throw new Error('unknown');
        return got.item;
      },
      approve: (item, on, key) => approveFromHomeAction(who, ws, item, on, key),
      record: (item, on, key) => recordFromHomeAction(who, ws, item, on, key),
      count: () => invalidatePriorities(ws),
      old: (d) => Date.now() - Date.parse(d.asOf) > KEPT_MS,
    }),
    [who, ws],
  );
  return (
    <DayProvider first={first} port={port} who={who}>
      <Line />
    </DayProvider>
  );
}
