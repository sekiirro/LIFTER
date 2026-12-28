/** What the platform owner can know about sending one workout template to other workspaces, as the database tells it. */
export type PlaceState = 'source' | 'has' | 'open' | 'closed';
export type Place = {
  id: string;
  name: string;
  /** `source`: written here. `has`: got one before. `closed`: paused or archived. */
  state: PlaceState;
  /** Never got a workout template that was sent: the first distribution is for these. */ fresh: boolean;
  /** They have changed their copy since. */ changed: boolean;
  archived: boolean;
};
export type LeftKind =
  'plan' | 'title' | 'day' | 'note' | 'about' | 'name' | 'version';
/** Something written in the workspace, which stays there. */
export type Left = {
  kind: LeftKind;
  day: number | null;
  /** The exercise it is about. */ at: string | null;
  said: string;
};
/** Why it can't be sent at all: exercises only this workspace has, exercises that left the library, or a day without exercises. */
export type Trouble = {
  own: string[];
  gone: string[];
  stop: 'no_days' | 'empty_day' | null;
};
export type WorkoutSharing = {
  name: string;
  version: number;
  archived: boolean;
  /** The title to start from. Null: its own has a name in it, or a word that isn't about training. */
  title: string | null;
  left: { count: number; lines: Left[] };
  trouble: Trouble | null;
  places: Place[];
};
export type SharedWorkout = {
  ws: string;
  wsName: string;
  id: string;
  /** The title the copies have. */ name: string;
  /** Its own title, where it was written. */ own: string;
  archived: boolean;
  version: number;
  sentVersion: number;
  days: number;
  copies: {
    ws: string;
    wsName: string;
    id: string;
    changed: boolean;
    archived: boolean;
  }[];
  sends: {
    id: string;
    at: string;
    by: string | null;
    first: boolean;
    sent: number;
  }[];
};

type Raw = Record<string, unknown>;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const maybe = (v: unknown) => (typeof v === 'string' && v ? v : null);
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;
const list = (v: unknown): Raw[] =>
  Array.isArray(v)
    ? v.filter((x): x is Raw => !!x && typeof x === 'object')
    : [];
const names = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const oneOf = <T extends string>(all: readonly T[], v: unknown) =>
  all.find((x) => x === v) ?? null;

export const troubleFrom = (v: unknown): Trouble | null => {
  if (!v || typeof v !== 'object') return null;
  const r = v as Raw;
  return {
    own: names(r.own),
    gone: names(r.gone),
    stop: oneOf(['no_days', 'empty_day'] as const, r.stop),
  };
};

export function workoutSharingFrom(v: unknown): WorkoutSharing | null {
  const r = (v ?? {}) as Raw,
    left = (r.left ?? {}) as Raw;
  if (r.status !== 'ok' || !Array.isArray(r.places)) return null;
  return {
    name: text(r.name),
    version: num(r.version),
    archived: r.archived === true,
    title: maybe(r.title),
    left: {
      count: num(left.count),
      lines: list(left.lines).flatMap((l) => {
        const kind = oneOf(
          ['plan', 'title', 'day', 'note', 'about', 'name', 'version'] as const,
          l.kind,
        );
        return kind
          ? [
              {
                kind,
                day: num(l.day) || null,
                at: maybe(l.at),
                said: text(l.said),
              },
            ]
          : [];
      }),
    },
    trouble: troubleFrom(r.trouble),
    places: list(r.places).flatMap((p) => {
      const state = oneOf(
        ['source', 'has', 'open', 'closed'] as const,
        p.state,
      );
      return state
        ? [
            {
              id: text(p.id),
              name: text(p.name),
              state,
              fresh: p.fresh === true,
              changed: p.changed === true,
              archived: p.archived === true,
            },
          ]
        : [];
    }),
  };
}

export function sharedWorkoutsFrom(v: unknown): SharedWorkout[] | null {
  const r = (v ?? {}) as Raw;
  if (r.status !== 'ok' || !Array.isArray(r.templates)) return null;
  return list(r.templates).map((t) => ({
    ws: text(t.ws),
    wsName: text(t.ws_name),
    id: text(t.id),
    name: text(t.name),
    own: text(t.own),
    archived: t.archived === true,
    version: num(t.version),
    sentVersion: num(t.sent_version),
    days: num(t.days),
    copies: list(t.copies).map((c) => ({
      ws: text(c.ws),
      wsName: text(c.ws_name),
      id: text(c.id),
      changed: c.changed === true,
      archived: c.archived === true,
    })),
    sends: list(t.sends).map((s) => ({
      id: text(s.id),
      at: text(s.at),
      by: maybe(s.by),
      first: s.first === true,
      sent: num(s.sent),
    })),
  }));
}
