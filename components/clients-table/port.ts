'use client';
/**
 * What the clients list can ask, and what its reader may do. The list never asks who is signed in: each owner gets a port that
 * knows where the answers come from, and a power that is missing is not drawn. Without a provider it is the product's own.
 */
import { createContext, useContext } from 'react';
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

export type ListPort = {
  /** What this reader may do here. A missing power is not drawn; the server refuses it as well. */
  can: {
    /** Ask over more than one gym. Without it every question names the one gym it is about. */
    gyms: boolean;
    /** Give a client another coach. */
    reassign: boolean;
    /** Take the clients' data out as a file. */
    data: boolean;
  };
  /** One page of the list. */
  page: typeof loadClientsDirectoryAction;
  /** A new question: how many it finds, where each page begins and one page of it, in one answer. */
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
