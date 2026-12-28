'use client';
/**
 * What the clients list can ask, and what its reader may do. The list never asks who is signed in: each owner gets a port that
 * knows where the answers come from, and a power that is missing is not drawn. Without a provider it is the product's own.
 */
import { createContext, useContext } from 'react';
import {
  clientRowsAction,
  clientsCsvAction,
  countClientsAction,
  placeClientsAction,
} from '../../app/(app)/po-clients';
import {
  exportSelectedClientsAction,
  loadClientFilterOptionsAction,
  loadClientTrainerFacetsAction,
  loadClientsDirectoryAction,
  reassignClientTrainerAction,
  resetClientTablePreferencesAction,
  saveClientTablePreferencesAction,
} from '../../app/(app)/clients/actions';

export type ListPort = {
  /** One page of the list. */
  page: typeof loadClientsDirectoryAction;
  /** How many the question finds, and where each page of the answer begins. */
  place: typeof placeClientsAction;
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
  page: loadClientsDirectoryAction,
  place: placeClientsAction,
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
export const ListPortContext = createContext<ListPort>(SERVER);
export const useListPort = () => useContext(ListPortContext);
