/** Workspace studio model (P5-2). Shared by the real route and the showcase. */
import type { CommandCenterModel } from './command-center';
import type { FeatureState } from './features';
import type { CapacityState } from './workspaces';

export const STUDIO_SECTIONS = [
  'overview',
  'capacity',
  'features',
  'appearance',
  'people',
] as const;
export type StudioSection = (typeof STUDIO_SECTIONS)[number];

export function parseSection(value: unknown): StudioSection {
  return STUDIO_SECTIONS.includes(value as StudioSection)
    ? (value as StudioSection)
    : 'overview';
}

export type StudioMember = {
  userId: string;
  name: string;
  role: 'workspace_owner' | 'trainer' | 'sales';
  since: string;
};

export type WorkspaceStudio = {
  workspace: {
    id: string;
    name: string;
    slug: string;
    createdAt: string;
    suspended: boolean;
    archived: boolean;
  };
  /** This month's money for the workspace, with the 12-month trend. */
  money: CommandCenterModel;
  allTimeEgp: string;
  allTimePendingFx: number;
  members: StudioMember[];
  brandColor: string | null;
  /** Seats in use today (clients = all clients created with a package; staff = active memberships). */
  used: { clients: number; trainers: number; sales: number };
  capacity: CapacityState;
  features:
    { status: 'waiting_backend' } | { status: 'ready'; state: FeatureState };
};
