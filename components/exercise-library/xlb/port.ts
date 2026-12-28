import type {
  Catalogue,
  Equipment,
  Exercise,
  Muscle,
} from '../../../lib/exercise-catalog/types';
import type { Change } from './model';

/** What a workspace holds of its own over a shared record. Only the fields the database lets it change. */
export type Own = Pick<
  Change,
  'en' | 'ar' | 'notes' | 'video' | 'alternatives' | 'defaults'
>;
export type Scope =
  { kind: 'shared' } | { kind: 'workspace'; id: string; name: string };

export type Answer =
  | { kind: 'equipment'; equipment: Equipment }
  | { kind: 'same'; into: string }
  | { kind: 'different' }
  | { kind: 'muscle'; primary: Muscle; secondary: Muscle[] }
  | { kind: 'setup'; note: string }
  | { kind: 'wait' };

/** What the server holds after a write. Where it says so, it replaces what the page worked out by itself. */
export type Truth = {
  records?: Exercise[];
  own?: Record<string, Own | null>;
  versions?: Record<string, number>;
};
export type SaveResult =
  | ({ ok: true } & Truth)
  | { ok: false; why: 'offline' }
  | {
      ok: false;
      why: 'conflict';
      key: string;
      theirs: Exercise;
      own?: Own | null;
    }
  /** Somebody added this name a moment ago. */
  | { ok: false; why: 'taken'; twin: Exercise };
export type Seen = [
  split: string,
  day: string,
  sets: number | null,
  reps: { min: number; max: number } | [number, number] | null,
  seconds: unknown,
  rir: number[],
  notes: string[],
];

/** One exercise in one workspace: the video it has of its own, if any, and the version to save over. */
export type WorkspaceVideo = {
  id: string;
  name: string;
  version: number;
  video: string | null;
};

/** Everything the page needs from the outside. The showcase answers from memory, the product from its server actions. */
export type LibraryPort = {
  scope: Scope;
  /** May this person change the shared record, or only their workspace's copy? */
  owns: boolean;
  load(): Promise<{
    catalogue: Catalogue;
    own: Record<string, Own>;
    /** On the shared shelf: how many workspaces have their own video of an exercise. */
    videos?: Record<string, number>;
  } | null>;
  /** On the shared shelf: every workspace, and what this exercise shows there. */
  videosOf(key: string): Promise<WorkspaceVideo[] | null>;
  /** One workspace's own video of a shared exercise; null gives the shared one back. */
  saveVideo(
    e: Exercise,
    at: WorkspaceVideo,
    video: string | null,
  ): Promise<'ok' | 'conflict' | 'offline'>;
  /** `now` is the record as the person sees it, with the change on it. */
  save(
    changes: { exercise: Exercise; change: Change; now: Exercise }[],
    force?: boolean,
  ): Promise<SaveResult>;
  /** `movement` is given when it is the first exercise of a movement nobody has written yet. */
  create(
    exercise: Exercise,
    movement?: { code: string; en: string; ar: string },
  ): Promise<SaveResult>;
  settle(key: string, answer: Answer): Promise<SaveResult>;
  /** Puts records back exactly as they were before an answer. */
  restore(before: Exercise[]): Promise<SaveResult>;
  setState(key: string, state: Exercise['state']): Promise<SaveResult>;
  seen(key: string): Promise<{
    rows: Seen[];
    chosen: [string, string, number] | null;
    evidence: { note: string; url: string | null } | null;
  }>;
};
