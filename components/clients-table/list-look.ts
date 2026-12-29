'use client';
/** How the Platform Owner's list reads and where its rows lead. Without it the table is exactly what it was. */
import { createContext, useContext, type ReactNode } from 'react';
import type { ClientDirectoryRow } from '../../lib/client-directory/directory-v2';
import type { RowPicture } from '../po/clients/rows';
import {
  rowActionHref,
  type RowActionTarget,
} from '../../lib/client-directory/export-client';

export type ListLook = {
  /** undefined: still being read. null: there is nothing to draw. */
  picture?: (id: string) => RowPicture | null | undefined;
  face?: (row: ClientDirectoryRow, size: number) => ReactNode;
  leave?: (row: Element | null, go: () => void) => void;
  po: boolean;
  /** Clients of more than one gym stand here, so a row says which. */
  many: boolean;
  /** Names on this page that more than one person has. */
  twins: ReadonlySet<string>;
  client: (
    id: string,
    workspaceId?: string | null,
    target?: RowActionTarget,
  ) => string;
  workspace: (id: string) => string;
};
export const PLAIN: ListLook = {
  po: false,
  many: false,
  twins: new Set(),
  client: (id, _ws, target = 'overview') => rowActionHref(id, target),
  workspace: (id) => `/clients?workspace=${id}`,
};
export const ListLookContext = createContext<ListLook>(PLAIN);
export const useListLook = () => useContext(ListLookContext);
