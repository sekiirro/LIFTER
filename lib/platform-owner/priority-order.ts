import type { PoPriorityKind } from './priority-types';

/**
 * The owner's order for everything that waits (2026-12-24), in the names the feed uses. A scheduled release is not
 * waiting for anyone, so it always comes after what is.
 */
export const PRIORITY_ORDER = [
  'registration',
  'overdue',
  'smaller',
  'capacity',
  'payroll',
  'fx_pending',
  'release',
] as const satisfies readonly PoPriorityKind[];

/**
 * What the owner has to decide. A missing rate cannot be settled in LIFTER yet and a release waits for no one, so
 * neither is counted: Priorities in the menu and the Priorities page both use this.
 */
export const isOpenDecision = (kind: PoPriorityKind) =>
  kind !== 'fx_pending' && kind !== 'release';

type Waiting = {
  eventKey: string;
  kind: PoPriorityKind;
  createdAt: string;
  waitingSince?: string | null;
};

/**
 * When something started waiting, or null when it is not recorded. A full workspace is dated by its recorded episode;
 * one that was already full when recording began has no start. An item that does not say falls back to its own date,
 * except a full workspace, whose date places it in a list and must never be shown as a wait.
 */
export const waitingSince = (item: Omit<Waiting, 'eventKey'>): string | null =>
  item.waitingSince !== undefined
    ? item.waitingSince
    : item.kind === 'capacity'
      ? null
      : item.createdAt;

/**
 * By kind, then the longest wait first. An unknown start goes last in its own kind instead of passing for the oldest,
 * and equal waits keep a fixed order, so a refresh never shuffles them.
 */
export function inPriorityOrder<T extends Waiting>(items: readonly T[]): T[] {
  const start = (item: T) => {
    const since = waitingSince(item);
    return since === null ? Infinity : Date.parse(since);
  };
  return [...items].sort((a, b) => {
    const kind =
      PRIORITY_ORDER.indexOf(a.kind) - PRIORITY_ORDER.indexOf(b.kind);
    if (kind) return kind;
    const [x, y] = [start(a), start(b)];
    return x === y ? (a.eventKey < b.eventKey ? -1 : 1) : x < y ? -1 : 1;
  });
}
