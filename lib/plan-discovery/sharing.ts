/** What the platform owner can know about sending one nutrition template to other workspaces, as the database tells it. */
export type PlaceState = 'source' | 'has' | 'open' | 'closed' | 'foods';
export type Place = {
  id: string;
  name: string;
  /** `source`: written here. `has`: got one before. `closed`: paused or archived. `foods`: one of its foods is not theirs to use. */
  state: PlaceState;
  copy: string | null;
  /** They have changed their copy since. */ changed: boolean;
  archived: boolean;
  at: string | null;
  foods: number;
};
export type Sharing = {
  name: string;
  version: number;
  archived: boolean;
  places: Place[];
};
export type SharedTemplate = {
  ws: string;
  wsName: string;
  id: string;
  name: string;
  archived: boolean;
  version: number;
  /** The version the last copies were made from. */ sentVersion: number;
  at: string;
  kcal: number | null;
  days: number;
  copies: {
    ws: string;
    wsName: string;
    id: string;
    called: string;
    changed: boolean;
    archived: boolean;
    at: string;
  }[];
};
type Raw = Record<string, unknown>;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const maybe = (v: unknown) => (typeof v === 'string' && v ? v : null);
const list = (v: unknown): Raw[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [];
const STATES: readonly unknown[] = [
  'source',
  'has',
  'open',
  'closed',
  'foods',
] satisfies PlaceState[];

export function sharingFrom(v: unknown): Sharing | null {
  const r = (v ?? {}) as Raw;
  if (r.status !== 'ok' || !Number.isSafeInteger(r.version)) return null;
  return {
    name: text(r.name),
    version: r.version as number,
    archived: r.archived === true,
    places: list(r.places)
      /* A state this page does not know is never something to press. */
      .filter((p) => STATES.includes(p.state))
      .map((p) => ({
        id: text(p.id),
        name: text(p.name),
        state: p.state as PlaceState,
        copy: maybe(p.copy),
        changed: p.changed === true,
        archived: p.archived === true,
        at: maybe(p.at),
        foods: Number(p.foods) || 0,
      })),
  };
}
export function sharedFrom(v: unknown): SharedTemplate[] | null {
  const r = (v ?? {}) as Raw;
  if (r.status !== 'ok' || !Array.isArray(r.templates)) return null;
  return list(r.templates).map((t) => ({
    ws: text(t.ws),
    wsName: text(t.ws_name),
    id: text(t.id),
    name: text(t.name),
    archived: t.archived === true,
    version: Number(t.version) || 1,
    sentVersion: Number(t.sent_version) || 1,
    at: text(t.at),
    kcal: Number.isFinite(t.kcal) ? (t.kcal as number) : null,
    days: Number(t.days) || 0,
    copies: list(t.copies).map((c) => ({
      ws: text(c.ws),
      wsName: text(c.ws_name),
      id: text(c.id),
      called: text(c.called),
      changed: c.changed === true,
      archived: c.archived === true,
      at: text(c.at),
    })),
  }));
}
