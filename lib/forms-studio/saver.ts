/**
 * Saves drafts while they are being written. One request at a time for each form, always the newest words, the same
 * request number when a request is tried again, and nothing thrown away when two people write in the same form.
 */
import {
  nextAutosaveRetryDelay,
  withAutosaveTimeout,
} from '../forms/autosave-timing';
import type { StaffFormDraft } from '../forms/staff-contracts';
import { same } from './same';
import { definitionOf } from './wire';

export type SaveAnswer =
  | { status: 'ok'; revision: number }
  | { status: 'conflict' | 'invalid' | 'forbidden' | 'missing' };
export type SaverState = 'saved' | 'saving' | 'failed';
export type SaverPort = {
  send: (
    draft: StaffFormDraft,
    revision: number,
    requestId: string,
  ) => Promise<SaveAnswer>;
  /** What the server holds now, or null when the form is gone. */
  read: (id: string) => Promise<StaffFormDraft | null>;
  onState: (state: SaverState) => void;
};
/** Someone else's version is kept from here on; `mine` is what it replaced. */
export type HearOthers = (theirs: StaffFormDraft, mine: StaffFormDraft) => void;
/** The form is not there any more: deleted or archived somewhere else. `mine` is what was being written in it. */
export type HearGone = (mine: StaffFormDraft) => void;
type Slot = {
  want: StaffFormDraft;
  /** What the server holds, or null for a form it has never seen. */
  saved: StaffFormDraft | null;
  revision: number;
  timer?: ReturnType<typeof setTimeout>;
  firstAt: number | null;
  tries: number;
  stuck: boolean;
  request: { draft: StaffFormDraft; id: string } | null;
  running: Promise<boolean> | null;
};
export const SAVE_WAIT = 900;
export const SAVE_WAIT_MOST = 6_000;

const alike = (a: StaffFormDraft, b: StaffFormDraft | null) =>
  b !== null && (a === b || same(definitionOf(a), definitionOf(b)));

export function createSaver(port: SaverPort) {
  const slots = new Map<string, Slot>();
  let closed = false;
  let others: HearOthers = () => {};
  let gone: HearGone | null = null;
  let told: SaverState = 'saved';
  const tell = () => {
    const all = [...slots.values()];
    const state: SaverState = all.some((s) => s.stuck)
      ? 'failed'
      : all.some((s) => s.running || !alike(s.want, s.saved))
        ? 'saving'
        : 'saved';
    if (state !== told && !closed) port.onState((told = state));
  };
  const pending = (s: Slot) => !alike(s.want, s.saved);

  async function work(id: string, s: Slot): Promise<boolean> {
    while (pending(s)) {
      const draft = s.want;
      if (!s.request || !alike(draft, s.request.draft))
        s.request = { draft, id: globalThis.crypto.randomUUID() };
      let answer: SaveAnswer;
      try {
        answer = await withAutosaveTimeout(
          port.send(draft, s.revision, s.request.id),
        );
        if (answer.status === 'conflict') {
          const theirs = await withAutosaveTimeout(port.read(id));
          if (!theirs) answer = { status: 'missing' };
          else if (alike(theirs, s.saved)) {
            // Only the number moved, for example because the form was published elsewhere.
            s.revision = theirs.revision;
            s.request = null;
            continue;
          } else {
            const mine = s.want;
            s.saved = theirs;
            s.want = theirs;
            s.revision = theirs.revision;
            s.request = null;
            s.stuck = false;
            others(theirs, mine);
            continue;
          }
        }
      } catch {
        s.tries += 1;
        s.stuck = true;
        clearTimeout(s.timer);
        s.timer = setTimeout(
          () => void run(id),
          nextAutosaveRetryDelay(s.tries),
        );
        return false;
      }
      if (answer.status === 'missing' && gone) {
        slots.delete(id);
        gone(s.want);
        return false;
      }
      if (answer.status !== 'ok') {
        s.stuck = true;
        return false;
      }
      s.saved = draft;
      s.revision = answer.revision;
      s.tries = 0;
      s.stuck = false;
      s.request = null;
      s.firstAt = pending(s) ? Date.now() : null;
    }
    return true;
  }
  function run(id: string): Promise<boolean> {
    const s = slots.get(id);
    if (!s) return Promise.resolve(true);
    clearTimeout(s.timer);
    if (s.running)
      return s.running.then((ok) => ok && (!pending(s) || run(id)));
    if (!pending(s)) {
      s.stuck = false;
      tell();
      return Promise.resolve(true);
    }
    s.running = work(id, s).finally(() => {
      s.running = null;
      tell();
    });
    tell();
    return s.running;
  }
  return {
    /** A form as it was read, or a new one the server has never seen (`stored` false). */
    hold(draft: StaffFormDraft, stored = true) {
      const s = slots.get(draft.id);
      if (s && (s.running || pending(s))) return;
      slots.set(draft.id, {
        want: draft,
        saved: stored ? draft : null,
        revision: stored ? draft.revision : 0,
        firstAt: null,
        tries: 0,
        stuck: false,
        request: null,
        running: null,
      });
    },
    /** A new form is only worth a row once there is something in it. */
    holdBlank(draft: StaffFormDraft) {
      this.hold(draft, true);
      slots.get(draft.id)!.revision = 0;
    },
    write(draft: StaffFormDraft, wait = SAVE_WAIT) {
      const s = slots.get(draft.id);
      if (!s) return;
      s.want = draft;
      s.firstAt ??= Date.now();
      clearTimeout(s.timer);
      const most = Math.max(0, SAVE_WAIT_MOST - (Date.now() - s.firstAt));
      s.timer = setTimeout(() => void run(draft.id), Math.min(wait, most));
    },
    /** The server holds something else than what is shown, though nobody wrote: all of it goes with the next request. */
    whole(draft: StaffFormDraft) {
      const s = slots.get(draft.id);
      if (!s) return;
      s.want = draft;
      s.saved = null;
    },
    flush: (id: string) => run(id),
    flushAll: () => Promise.all([...slots.keys()].map((id) => run(id))),
    /** The server moved this form on by another way: it was published, or brought back. */
    moved(draft: StaffFormDraft, revision: number) {
      const s = slots.get(draft.id);
      if (!s) return;
      s.saved = draft;
      s.revision = revision;
      s.request = null;
    },
    stored: (id: string) => (slots.get(id)?.revision ?? 0) > 0,
    revision: (id: string) => slots.get(id)?.revision ?? 0,
    waiting: () => [...slots.values()].some(pending),
    forget(id: string) {
      clearTimeout(slots.get(id)?.timer);
      slots.delete(id);
    },
    /** The page is going away: what is waiting is still sent, and nobody is told. */
    close() {
      closed = true;
      const last = [...slots.keys()].map((id) => run(id));
      return Promise.all(last);
    },
    open() {
      closed = false;
    },
    onOthers(hear: HearOthers) {
      others = hear;
    },
    onGone(hear: HearGone) {
      gone = hear;
    },
  };
}
export type Saver = ReturnType<typeof createSaver>;
