'use client';
/**
 * What the clients list can ask, and what its reader may do. The list never asks who is signed in: each owner gets a port that
 * knows where the answers come from, and a power that is missing is not drawn. Without a provider it is the product's own.
 */
import { createContext, useContext } from 'react';
import type { ClientsTrainerViewCopy } from '../../lib/client-directory/table-trainer-copy';
import {
  clientsCsvAction,
  countClientsAction,
} from '../../app/(app)/po-clients';
import {
  clientRowsAction,
  exportSelectedClientsAction,
  loadClientFilterOptionsAction,
  loadClientTrainerFacetsAction,
  loadClientsDirectoryAction,
  openClientsAction,
  reassignClientTrainerAction,
  resetClientTablePreferencesAction,
  saveClientTablePreferencesAction,
} from '../../app/(app)/clients/actions';

export type OwnWords = ClientsTrainerViewCopy & {
  /** The sign on the reader's own clients. */
  sign: string;
  /** Somebody else coaches them. */
  another: string;
  /** Nobody does. */
  nobody: string;
  /** How many of them, around the usual "5 clients". */
  count: (many: string) => string;
  /** What this reader can look for, in the empty search field. */
  hint: string;
  /** Asked for their own clients, and there are none. */
  none: { title: string; body: string; all: string };
};
export type ListPort = {
  /** What this reader may do here. A missing power is not drawn; the server refuses it as well. */
  can: {
    /** Ask over more than one gym. Without it every question names the one gym it is about. */
    gyms: boolean;
    /** Give a client another coach. */
    reassign: boolean;
    /** Take the clients' data out as a file. */
    data: boolean;
    /** Take the plans of chosen clients out. Absent: yes. Without it rows can be chosen only where `chosen` does something with them. */
    plans?: false;
    /** Bring clients in. Absent: yes. */
    add?: false;
  };
  /**
   * The reader has clients of their own among these: they carry a sign and can be asked for alone. No other coach is named to
   * this reader, so the rows hold no name, and the page brings the words for what may be said instead.
   */
  own?: { id: string; words: OwnWords };
  /** What is done with chosen clients in place of taking plans out. `keep` holds who they are, in the order given, and says what the list's address then carries. */
  chosen?: {
    label: (many: number) => string;
    keep: (who: { id: string; name: string; ws: string | null }[]) => string;
  };
  /** Its answers put whoever fits the words best first, while no order was chosen. */
  ranks?: true;
  /** Typed, but nothing to look for yet, such as a lone `@`. */
  blank?: (text: string) => boolean;
  /** The weekly circles stand further apart, and a late one's ring stays clear of its neighbours. */
  airy?: true;
  /** One page of the list. */
  page: typeof loadClientsDirectoryAction;
  /** A new question: how many it finds and one page of the answer, together. */
  open: typeof openClientsAction;
  /** What the rows on the screen draw. */
  facts: typeof clientRowsAction;
  packages: typeof loadClientFilterOptionsAction;
  coaches: typeof loadClientTrainerFacetsAction;
  count: typeof countClientsAction;
  csv: typeof clientsCsvAction;
  plans: typeof exportSelectedClientsAction;
  reassign: typeof reassignClientTrainerAction;
  keepLayout: typeof saveClientTablePreferencesAction;
  resetLayout: typeof resetClientTablePreferencesAction;
};
export const SERVER: ListPort = {
  can: { gyms: true, reassign: true, data: true },
  page: loadClientsDirectoryAction,
  open: openClientsAction,
  facts: clientRowsAction,
  packages: loadClientFilterOptionsAction,
  coaches: loadClientTrainerFacetsAction,
  count: countClientsAction,
  csv: clientsCsvAction,
  plans: exportSelectedClientsAction,
  reassign: reassignClientTrainerAction,
  keepLayout: saveClientTablePreferencesAction,
  resetLayout: resetClientTablePreferencesAction,
};
/** A Workspace Owner: one gym, no change of coach and no data file. The server refuses both as well. */
export const GYM: ListPort = {
  ...SERVER,
  can: { gyms: false, reassign: false, data: false },
};
export const ListPortContext = createContext<ListPort>(SERVER);
export const useListPort = () => useContext(ListPortContext);
