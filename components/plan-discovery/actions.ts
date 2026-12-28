import type { Goal, PlanEntry } from '../../lib/plan-discovery/types';

export type SaveInput = {
  name: string;
  goal: Goal | null;
  tags: string[];
  from: PlanEntry;
  version: number;
};
/** What the library can do. A press answers at once; if the server says no, it is put back and said. */
export type LibraryActions = {
  favourite: (entry: PlanEntry) => void;
  archive: (entry: PlanEntry) => void;
  restore: (entry: PlanEntry) => void;
  duplicate: (entry: PlanEntry) => void;
  assign: (entry: PlanEntry, from: DOMRect | null) => void;
  /** To other workspaces. Only the platform owner has it. */
  share?: (entry: PlanEntry, from: DOMRect | null) => void;
  /** Where everything sent is listed. */ shared?: string;
  edit: (entry: PlanEntry) => void;
  create: () => void;
  save: (input: SaveInput) => void;
};
