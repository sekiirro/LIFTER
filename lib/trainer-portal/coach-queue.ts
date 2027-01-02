/** The check-in queue and one item's state (20270331011100): the frame of each answer, checked. */
import { count, raw, text, type Raw } from './coach-today';

export function queueFrom(x: unknown): Raw | null {
  const d = raw(x);
  return d &&
    d.status === 'ok' &&
    text(d.ws) &&
    raw(d.totals) &&
    count(d.total) &&
    count(d.matched) &&
    raw(d.clients) &&
    Array.isArray(d.rows) &&
    (d.next === null || text(d.next))
    ? d
    : null;
}

const STATES = [
  'open',
  'prepared',
  'published',
  'declined',
  'withdrawn',
  'taken',
  'done_by_me',
  'gone',
] as const;
export type ItemState = {
  status: 'ok';
  state: (typeof STATES)[number];
  client: string | null;
  mine: boolean;
  /** Of this one opened thing only; no list carries a phone. */
  phone: string | null;
};
export function stateFrom(x: unknown): ItemState | null {
  const d = raw(x);
  return d &&
    d.status === 'ok' &&
    STATES.some((s) => s === d.state) &&
    (d.client === null || text(d.client)) &&
    typeof d.mine === 'boolean'
    ? (d as unknown as ItemState)
    : null;
}
