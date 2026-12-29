/**
 * Whether something was written, told from the file itself. Used only when the answer to a press never came: the file is read
 * again and compared with how it was before. Every one says yes only for what was asked, never for "something changed".
 */
import { currentTerm, type Client } from './model';

export type Proof = (now: Client, was: Client) => boolean;
const freezes = (c: Client) => c.terms.flatMap((t) => t.freezes);
const readings = (c: Client) => c.metrics.flatMap((m) => m.points);

export const froze =
  (days: number): Proof =>
  (now, was) => {
    const old = new Set(freezes(was).map((f) => f.id));
    return freezes(now).some((f) => !old.has(f.id) && f.days === days);
  };
export const thawed =
  (id: string, how: 'stop' | 'undo'): Proof =>
  (now) => {
    const f = freezes(now).find((x) => x.id === id);
    return how === 'undo' ? !f || f.removed : !!f && f.stopped !== null;
  };
/** A renewal is a subscription that was not there before, on the package that was asked for. */
export const renewed =
  (offer: string): Proof =>
  (now, was) => {
    const old = new Set(was.terms.map((t) => t.id));
    return now.terms.some((t) => !old.has(t.id) && t.pack.id === offer);
  };
export const wrote =
  (text: string): Proof =>
  (now, was) => {
    const old = new Set(was.notes.map((n) => n.id));
    return now.notes.some(
      (n) => !old.has(n.id) && n.by === now.me && n.text.trim() === text.trim(),
    );
  };
export const edited =
  (id: string, text: string): Proof =>
  (now) =>
    now.notes.find((n) => n.id === id)?.text.trim() === text.trim();
export const pinned =
  (id: string, on: boolean): Proof =>
  (now) =>
    now.notes.some((n) => n.id === id && !!n.pinned === on);
export const gone =
  (id: string): Proof =>
  (now) =>
    !now.notesFailed && !now.notes.some((n) => n.id === id);
export const measured =
  (type: string, value: number, on: string): Proof =>
  (now) =>
    now.metrics.some(
      (m) =>
        m.type === type &&
        m.points.some((p) => p.on === on && p.value === value),
    );
export const corrected =
  (id: string, value: number): Proof =>
  (now) =>
    readings(now).find((p) => p.id === id)?.value === value;
export const reviewed =
  (id: string): Proof =>
  (now) =>
    now.weeks.some((w) => w.id === id && !!w.seen && w.by === now.me);
export const aimed =
  (goal: Client['goal']): Proof =>
  (now) =>
    now.goal === goal;
export const coached =
  (id: string): Proof =>
  (now) =>
    now.coach === id;
export const formed =
  (title: string): Proof =>
  (now) =>
    now.intake.state !== 'none' && now.intake.form?.en === title;
export const agreed =
  (offer: string, on: string | null): Proof =>
  (now) =>
    now.sub?.next?.offer === offer && (now.sub.next.on ?? null) === on;
export const dropped =
  (id: string): Proof =>
  (now) =>
    !!now.sub?.known && now.sub.next?.id !== id;
export const movedTo =
  (offer: string): Proof =>
  (now, was) =>
    currentTerm(was)?.pack.id !== offer && currentTerm(now)?.pack.id === offer;
