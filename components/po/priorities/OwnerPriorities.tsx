'use client';

/** Priorities of one gym on real data: The Line, with its owner's words, gathering and colour. */
import { use, useMemo } from 'react';
import {
  markReadAction,
  readBoardAction,
  readPeopleAction,
} from '../../../lib/priorities/board-actions';
import { invalidatePriorities } from '../../../lib/priorities/invalidate';
import { listHref } from './owner/live-model';
import { planFor } from './owner/ownerPlan';
import { OwnerBoard, type Board, type BoardPort } from './owner/store';
import { useParts } from './parts';
import { Bones, TheLine } from './TheLine';

export function OwnerPriorities({
  ws,
  first,
}: {
  ws: string;
  /** Streamed by the page, so the names are on their way before this code has loaded. */
  first: Promise<Board | null>;
}) {
  const board = use(first);
  const { locale } = useParts();
  const port = useMemo(
    (): BoardPort => ({
      board: async (q) => {
        const got = await readBoardAction({ ws, ...q });
        /* The menu and the bell count the same things: they are asked again together. */
        if (got && !q.search && !q.fresh) invalidatePriorities(ws);
        return got;
      },
      people: (q) => readPeopleAction({ ws, ...q }),
      read: async (events) => {
        const ok = await markReadAction({ ws, events });
        if (ok) invalidatePriorities(ws);
        return ok;
      },
      hrefOf: (item) => listHref(item, ws),
    }),
    [ws],
  );
  return (
    <OwnerBoard key={locale} ws={ws} first={board} port={port}>
      <TheLine />
    </OwnerBoard>
  );
}

const nobody = planFor(new Map());
export const OwnerBones = () => <Bones plan={nobody} />;
