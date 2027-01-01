/** What the page can do. The product asks the server; the preview changes its own made-up people. Both answer the same way. */
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';
import type { Smaller } from '../../../lib/platform-owner/downgrade';
import type { Client, ReadingPage, TermPage } from './model';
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
  /** Looked again: it was never written. The same press is safe. */
  | 'lost'
  /** The link cannot be read again. Another one can be made. */
  | 'nolink'
  | 'unsure';
/** `late`: the answer got lost, and the file shows that it was written. `again`: looks once more, and never writes. */
export type Done =
  | { ok: true; late?: true }
  | { ok: false; why: Why; again?: () => Promise<Done> };
/** What the rule gives back, what really goes back, and why when they differ. */
export type Give = { suggested: number; minor: number; reason: string };
/** Moving somebody to a smaller package, and what goes back. Only the Platform Owner has it. */
export type Less = {
  /** Every smaller package, and what it would mean from that day on. Null when it could not be read. */
  offers: (on: string | null) => Promise<Smaller | null>;
  /** An agreement, for the next renewal or a day. Nothing changes now. */
  plan: (
    offer: { id: string; minor: number; cur: string },
    day?: Give & { on: string },
  ) => Promise<Done>;
  /** The change itself, with the money that went back. `plan`: the agreement it comes from. */
  move: (
    offer: { id: string; minor: number; cur: string },
    what: Give & { on: string; plan: string | null; returned: boolean },
  ) => Promise<Done>;
  drop: (id: string) => Promise<Done>;
};
/**
 * One reader and one client. A power this reader does not have is not here at all, so the page cannot draw it, and nothing in the
 * page asks who is signed in.
 */
/** Where a client stands among others. `chosen`: only among those somebody ticked. */
export type Place = PlaceInList & { chosen?: true };
export type Port = {
  /** The registration of a client who is not approved yet is on a page this reader can open. Absent: yes. */
  approves?: false;
  /** A review somebody else reported can be confirmed. Absent: yes. */
  confirms?: false;
  /** The history of the measurements says who wrote each one and who corrected it, with their face. */
  authors?: true;
  /** Writes down that this reader opened a waiting check-in and had its answers in front of them. */
  open?: (checkin: string) => Promise<Done>;
  /** Judges reviews for the whole platform: a review that was refused is this reader's own decision. */
  judges?: true;
  /** Sees gyms besides the one in the frame, so the page says which one this client is in. */
  abroad?: true;
  /** The file as it is now, or null when it could not be read. */
  read: () => Promise<Client | null>;
  /** Subscriptions before this one, or as far back as the subscription, payment or check-in in `at`. Null when they could not be read. */
  olderTerms: (before: string, at?: string) => Promise<TermPage | null>;
  /** Readings before this day, back to `from` or to the first one. */
  olderReadings: (
    before: string,
    from: string | null,
  ) => Promise<ReadingPage | null>;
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
  less?: Less;
  /** Opens the shared upgrade (W02-D-money) for this client, and comes back here. */
  upgrade?: () => void;
  addReading: (type: string, value: number, on: string) => Promise<Done>;
  correct: (id: string, value: number, stamp: string) => Promise<Done>;
  reviewed: (checkin: string) => Promise<Done>;
  addNote: (text: string, pin: boolean) => Promise<Done & { id?: string }>;
  /** Whose notes this reader may change. Without it: every one. */
  mayEdit?: (note: Client['notes'][number]) => boolean;
  editNote: (id: string, text: string) => Promise<Done>;
  pinNote: (id: string, on: boolean) => Promise<Done>;
  dropNote?: (id: string) => Promise<Done>;
  goal: (goal: NonNullable<Client['goal']>) => Promise<Done>;
  coach?: (id: string) => Promise<Done>;
  intake: (form: string, version: number) => Promise<Done>;
  recovery: () => Promise<{ ok: true; link: string } | { ok: false; why: Why }>;
};
