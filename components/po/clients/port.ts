/** What the page can do. The product asks the server; the preview changes its own made-up people. Both answer the same way. */
import type { Smaller } from '../../../lib/platform-owner/downgrade';
import type { Client } from './model';
import type { Said } from './answers';

/** Why something did not happen. `unsure`: the line broke, so it may have. */
export type Why =
  | 'failed'
  | 'changed'
  | 'denied'
  | 'refused'
  | 'taken'
  | 'closed'
  | 'off'
  | 'limited'
  | 'unsure';
export type Done = { ok: true } | { ok: false; why: Why };
/** What the rule gives back, what really goes back, and why when they differ. */
export type Give = { suggested: number; minor: number; reason: string };
export type Port = {
  /** The file as it is now, or null when it could not be read. */
  read: () => Promise<Client | null>;
  answers: (ids: string[]) => Promise<Record<string, Said> | null>;
  searchNotes: (word: string) => Promise<Client['notes'] | null>;
  olderNotes: (after: {
    on: string;
    id: string;
  }) => Promise<{ notes: Client['notes']; more: boolean } | null>;
  freeze: (days: number) => Promise<Done>;
  stopFreeze: (id: string) => Promise<Done>;
  undoFreeze: (id: string) => Promise<Done>;
  renew: (offer: string) => Promise<Done>;
  /** Every smaller package, and what it would mean from that day on. Null when it could not be read. */
  smaller: (on: string | null) => Promise<Smaller | null>;
  /** An agreement, for the next renewal or a day. Nothing changes now. */
  planDowngrade: (
    offer: { id: string; minor: number; cur: string },
    day?: Give & { on: string },
  ) => Promise<Done>;
  /** The change itself, with the money that went back. `plan`: the agreement it comes from. */
  moveToSmaller: (
    offer: { id: string; minor: number; cur: string },
    what: Give & { on: string; plan: string | null; returned: boolean },
  ) => Promise<Done>;
  dropDowngrade: (id: string) => Promise<Done>;
  addReading: (type: string, value: number, on: string) => Promise<Done>;
  correct: (id: string, value: number, stamp: string) => Promise<Done>;
  reviewed: (checkin: string) => Promise<Done>;
  addNote: (text: string, pin: boolean) => Promise<Done & { id?: string }>;
  editNote: (id: string, text: string) => Promise<Done>;
  pinNote: (id: string, on: boolean) => Promise<Done>;
  dropNote: (id: string) => Promise<Done>;
  goal: (goal: NonNullable<Client['goal']>) => Promise<Done>;
  coach: (id: string) => Promise<Done>;
  intake: (form: string, version: number) => Promise<Done>;
  recovery: () => Promise<{ ok: true; link: string } | { ok: false; why: Why }>;
};
