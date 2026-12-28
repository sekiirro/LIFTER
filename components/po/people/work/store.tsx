'use client';

/** What the Performance view can see and do. LiveWork.tsx fills it from the server. */
import { createContext, useContext } from 'react';
import type {
  DisputeWhy,
  Settled,
} from '../../../../lib/platform-owner/people';
import type {
  Book,
  CheckIn,
  Refund,
  Revision,
  Spot,
  Strike,
  Why,
} from '../../../../lib/platform-owner/performance';

export type Written = {
  /** Null: nothing is written about it. */
  change: number | null;
  changeEach: number;
  good: number | null;
  goodEach: number;
  bad: number | null;
  badEach: number;
};
export type Work = {
  /** What stands on the page. While another month is on its way, the one before it stays. */
  book: Book | null;
  status: 'loading' | 'ready' | 'failed' | 'denied' | 'gone';
  /** Another month or workspace is being read. */
  moving: boolean;
  retry: () => void;
  /** Quietly, after something outside this view changed the same facts. */
  refresh: () => void;
  /** Where the page is. Workspace and month are the ones of `book`. */
  spot: Spot;
  /** Where it is going, at once, for the heading. */
  want: { ws: string; month: string };
  /** `step`: a new place, so the browser's own Back leads here again. */
  go: (to: Partial<Spot>, step?: boolean) => void;
  back: () => void;
  /** From everyone to the team's work. */
  enter: () => void;
  leave: (person?: string) => void;
  /** Another month of this workspace, read when it is first asked for. */
  bookOf: (month: string) => Book | 'failed' | null;
  yes: (l: CheckIn[]) => Promise<boolean>;
  no: (c: CheckIn, why: string) => Promise<boolean>;
  mark: (c: CheckIn) => Promise<boolean>;
  doubt: (c: CheckIn, why: DisputeWhy) => Promise<boolean>;
  settle: (
    c: CheckIn,
    how: Settled,
    more?: { c: number; why: string },
  ) => Promise<boolean>;
  write: (
    coach: string,
    was: { transformation?: Revision; feedback?: Revision },
    now: Written,
  ) => Promise<boolean>;
  strike: (
    s: Strike,
    did: 'void' | 'reinstate' | 'reattribute',
    why: Why,
    to?: string,
  ) => Promise<boolean>;
  refund: (r: Refund, off: { person: string; c: number }[]) => Promise<boolean>;
  close: () => Promise<boolean>;
};
export const WorkContext = createContext<Work | null>(null);
export function useWork(): Work {
  const w = useContext(WorkContext);
  if (!w) throw new Error('The Performance view is missing its data');
  return w;
}
/** For the places that only exist once the records have been read. */
export function useBook(): Book {
  return useWork().book!;
}
