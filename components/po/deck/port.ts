/**
 * Everything the shell asks of the outside world. The portal answers with its server actions; previews and tests
 * answer with fixtures. `null` always means "could not be read", never "nothing there".
 */
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import type { WaitingTally } from '../../../lib/priorities/waiting';
import type { DeckClient, DeckWorkspace } from './core';
import type { DeckNews, NewsAsk } from './decisions';

export type DeckDecisions = {
  items: PoPriority[];
  unread: number;
  /** The moment it was read. Left out, it is the moment it arrives. */
  asOf?: string;
};
export type DeckFacts = {
  decisions: DeckDecisions | null;
  /** Clients per workspace. */
  clients: Record<string, number> | null;
  /** What waits per workspace, where the items themselves are not all sent. */
  tally?: DeckTally;
};
export type DeckTally = Readonly<Record<string, WaitingTally>>;
export type DeckPrefs = { rail: boolean; slots: string[]; pins: string[] };

/** What the server already knows when the first page is painted. */
export type DeckBoot = {
  userId: string;
  profile: { name: string; email?: string };
  /** The first page of workspaces by name, plus any the address or the wallet refers to. null: not readable. */
  workspaces: readonly DeckWorkspace[] | null;
  total: number;
  /** The workspace an address without one means. Left out where such an address means the whole platform. */
  home?: string;
  prefs: DeckPrefs;
  /** Follows the page; the shell never waits for it. */
  facts: Promise<DeckFacts>;
};
export type DeckPort = {
  decisions(): Promise<DeckDecisions | null>;
  /** A portal whose items live in a store of its own brings the hook that reads it. The same one for the Deck's life. */
  useNews?: (ask: NewsAsk) => DeckNews;
  markRead(eventKey: string): Promise<boolean>;
  findWorkspaces(term: string): Promise<DeckWorkspace[] | null>;
  resolveWorkspace(id: string): Promise<DeckWorkspace | 'missing' | null>;
  findClients(workspaceId: string, term: string): Promise<DeckClient[] | null>;
  /** True once the session is really over. */
  signOut(): Promise<boolean>;
};

/** One cookie per person, ids only: the server paints the right rail and cards first time. */
export const prefsCookie = (userId: string) => `lifter_po_deck_${userId}`;
export const DECK_SIZE = 5;
const ID = /^[\w-]{1,64}$/;

export function parsePrefs(raw: string | undefined): DeckPrefs {
  const prefs: DeckPrefs = { rail: false, slots: [], pins: [] };
  try {
    const v = JSON.parse(raw ? decodeURIComponent(raw) : '{}') as Record<
      string,
      unknown
    > | null;
    const ids = (x: unknown) =>
      Array.isArray(x)
        ? [
            ...new Set(
              x.filter(
                (id): id is string => typeof id === 'string' && ID.test(id),
              ),
            ),
          ].slice(0, DECK_SIZE)
        : [];
    prefs.rail = v?.r === 1;
    prefs.slots = ids(v?.s);
    prefs.pins = ids(v?.p).slice(0, DECK_SIZE - 1);
  } catch {
    // A damaged preference is no preference.
  }
  return prefs;
}
export function serializePrefs({ rail, slots, pins }: DeckPrefs) {
  return encodeURIComponent(
    JSON.stringify({ r: rail ? 1 : 0, s: slots, p: pins }),
  );
}
