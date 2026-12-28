'use client';

/** What every part of the Team page can see and do. The live page fills it from the server (LiveTeam.tsx). */
import { createContext, useContext } from 'react';
import type { Look } from '../../../lib/platform-owner/look';
import type {
  DisputeWhy,
  Gone,
  Person,
  PersonPoints,
  PointEvent,
  Role,
  Workspace,
} from '../../../lib/platform-owner/people';
import type { Words } from './copy';

export type Draft = {
  /** Their drawing is settled before the first letter, so it needs a name of its own. */
  key: string;
  name: string;
  email: string;
  role: Role | null;
  places: string[];
  market: 'Egypt' | 'International';
  currency: string;
  amount: string;
};
export const EMPTY: Draft = {
  key: 'new',
  name: '',
  email: '',
  role: null,
  places: [],
  market: 'Egypt',
  currency: 'EGP',
  amount: '',
};
export type Note = { id: number; text: string; bad?: boolean };
/** `null` while it is read for the first time, `failed` when it could not be. */
export type PointsState = PersonPoints | 'failed' | null;

export type Space = Workspace & {
  /** The colours of its card in the shell. */
  finish: number;
};
export type Team = {
  t: Words;
  locale: 'ar' | 'en';
  rtl: boolean;
  now: number;
  /** Who is looking. */
  me: string;
  status: 'loading' | 'ready' | 'failed' | 'denied';
  people: Person[];
  workspaces: Space[];
  gone: Gone[];
  wsOf: (id: string) => Space;
  personOf: (id: string) => Person | undefined;
  retry: () => void;
  /** Whoever opened their link while the page was open. */
  arrived: string | null;
  send: (ids: string[]) => Promise<boolean>;
  /** Seconds until another email may go to them. */
  /** Everybody there is. The page reads the newest 500 at once. */
  total: number;
  waitFor: (id: string) => number;
  grant: (id: string, ws: string) => Promise<boolean>;
  revoke: (id: string, ws: string) => Promise<boolean>;
  rename: (id: string, name: string) => Promise<boolean>;
  create: (d: Draft, look: Look) => Promise<Person | null>;
  /** How many clients each coach was really given. False when nothing happened. */
  remove: (
    id: string,
    keep: boolean,
  ) => Promise<Record<string, number> | false>;
  saveLook: (id: string, look: Look) => void;
  /** First drawings of people who have none yet. */
  keepLooks: (looks: Record<string, Look>) => void;
  note: Note | null;
  say: (n: Omit<Note, 'id'>) => void;
  hush: () => void;
  points: {
    of: (id: string) => PointsState;
    load: (id: string, again?: boolean) => void;
    hand: (
      p: Person,
      x: {
        ws: string;
        c: number;
        month: string;
        why: string;
        /** The review it ends, when more is taken off for a late check-in. */
        ends?: PointEvent;
      },
    ) => Promise<boolean>;
    results: (
      p: Person,
      x: {
        ws: string;
        month: string;
        changes: number;
        good: number;
        bad: number;
      },
    ) => Promise<boolean>;
    review: (p: Person, e: PointEvent, why: DisputeWhy) => Promise<boolean>;
    settle: (
      p: Person,
      e: PointEvent,
      how: 'valid' | 'falseFollowUp',
    ) => Promise<boolean>;
    move: (
      p: Person,
      e: PointEvent,
      to: Person,
      why: string,
    ) => Promise<boolean>;
    value: (
      p: Person,
      x: { month: string; minor: number; currency: string },
    ) => Promise<boolean>;
  };
};

export const TeamContext = createContext<Team | null>(null);
export function useTeam(): Team {
  const team = useContext(TeamContext);
  if (!team) throw new Error('The Team page is missing its data');
  return team;
}
