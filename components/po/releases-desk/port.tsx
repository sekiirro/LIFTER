'use client';

/* What the Releases page needs from outside. The live page asks the server; the sample page answers from this window. */
import { createContext, useContext } from 'react';
import type { Reach, Tour } from '../../../lib/platform-owner/releases';
import type { Attempt, Row } from '../../../lib/releases/model';

/** Why something was not kept: no answer, another window was first, it is not a draft any more, it was deleted, or this
 *  window is no longer signed in as the platform owner. */
export type Why =
  'connection' | 'elsewhere' | 'not_draft' | 'gone' | 'signed_out' | 'refused';
export type Saved = { ok: true } | { ok: false; code: Why };
export type Sent =
  | { ok: true; row: Row }
  | {
      ok: false;
      code: 'version';
      taken: { id: string; title: { en: string; ar: string } } | null;
    }
  /** Something it needs went away since the page was opened; the list of what is missing says what. */
  | { ok: false; code: 'blocked' | 'past' | Why }
  | { ok: false; code: 'unknown'; key: string };
/** What became of one press of Publish. `out` and `planned` hold for good, and so does `not_sent`. */
export type Fate = 'out' | 'planned' | 'not_sent' | 'gone' | null;
export type Moved =
  { ok: true; row: Row } | { ok: false; code: Why | 'already_out' };
export type Audience = { total: number; off: number; names: string[] };
export type Event = {
  at: string;
  from: string | null;
  to: string;
  publishAt: string | null;
  reach: Reach | null;
};
export type Picked =
  { ok: true; src: string } | { ok: false; code: 'invalid' | Why };

export type DeskPort = {
  rows: Row[];
  tours: readonly Tour[];
  load: 'ready' | 'loading' | 'error';
  reload: () => void;
  /** Says which update is being written, so nothing read from elsewhere is slipped under the hand that writes. */
  hold: (id: string | null) => void;
  /** `leaving`: the page is closing. */
  save: (r: Row, leaving?: boolean) => Promise<Saved>;
  /** Keeps the words on this device, for this person only. False when that is not possible. */
  shelter: (r: Row) => boolean;
  /** `at` null: now. */
  send: (r: Row, at: string | null) => Promise<Sent>;
  check: (id: string) => Promise<Fate>;
  /** Forgets a press that is known not to have gone out. */
  forget: (id: string) => void;
  move: (r: Row, to: 'draft' | 'archived') => Promise<Moved>;
  remove: (id: string) => Promise<Saved>;
  /** The newest version, instead of the words in this window. */
  take: (id: string) => Promise<Row | null>;
  picture: (file: File) => Promise<Picked>;
  audience: (workspaceIds: string[] | null) => Promise<Audience | null>;
  workspaces: (text: string) => Promise<{ id: string; name: string }[] | null>;
  history: (id: string) => Promise<Event[] | null>;
  /** Words that were not saved the last time this computer had them, by update. */
  kept: Record<string, Row>;
};
export const DeskCtx = createContext<DeskPort | null>(null);
export function useDesk(): DeskPort {
  const port = useContext(DeskCtx);
  if (!port)
    throw new Error('The Releases page needs somewhere to keep its updates');
  return port;
}
export type { Attempt, Row };
