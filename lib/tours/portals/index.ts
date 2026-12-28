/** Every portal a tour can be about. Each one is a file of its own, so redesigning one never touches another. */
import { PORTALS, type Portal } from '../../platform-owner/releases';
import { client } from './client';
import { sales } from './sales';
import { trainer } from './trainer';
import type { PortalTours } from './types';
import { workspaceOwner } from './workspace-owner';

export const PORTAL_TOURS: Readonly<Record<Portal, PortalTours>> = {
  trainer,
  client,
  workspace_owner: workspaceOwner,
  sales,
};
export const EVERY_PORTAL: readonly PortalTours[] = PORTALS.map(
  (p) => PORTAL_TOURS[p],
);
export type { Place, PortalPage, PortalTours, Press } from './types';
