'use client';

import {
  addNoteAction,
  addReadingAction,
  clientAnswersAction,
  correctReadingAction,
  editNoteAction,
  freezeClientAction,
  olderNotesAction,
  olderReadingsAction,
  olderTermsAction,
  pinNoteAction,
  readClientAction,
  recoveryLinkAction,
  renewClientAction,
  reviewCheckinAction,
  searchNotesAction,
  setGoalAction,
  setIntakeAction,
} from '../../../app/(app)/client-file-actions';
import type { Client } from './model';
import type { Done, Port } from './port';

/** RFC 4122 v4; randomUUID alone is missing on plain-HTTP LAN origins. */
function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/**
 * What both owners do with one client, on their real records. Each of them adds what only they may do (LiveClient, GymClient).
 * `key` and `now` are handed out so that what is added keeps to the same rules.
 */
export type Tools = {
  now: () => Client;
  /** One key for one intent: the same press sent again can never do it twice. */
  key: (intent: string) => string;
  /** That intent was written: the same wish again is a new one. */
  spent: (intent: string) => void;
};
export const filePort = (
  ws: string,
  id: string,
  /** Opens the shared upgrade for that subscription. */
  open: (subscription: string) => void,
  more: (tools: Tools) => Partial<Port>,
) => {
  const keys = new Map<string, string>();
  /* A renewal nobody answered for. Until there is an answer every press goes out as that one did: the server gives back the first receipt, or says it is stale. */
  let held: { subscription: string; revision: number } | null = null;
  return (now: () => Client): Port => {
    const t = { ws, id };
    /* One key for one intent: the same press sent again can never do it twice. */
    const key = (intent: string) => {
      const k = keys.get(intent) ?? uuid();
      keys.set(intent, k);
      return k;
    };
    const freeze = (
      what: 'apply' | 'stop' | 'remove',
      more: { days?: number; freeze?: string },
    ) => {
      const s = now().sub;
      return s?.known
        ? freezeClientAction(t, what, {
            subscription: s.id,
            revision: s.freezeRev,
            key: key(
              `${what}:${s.id}:${more.days ?? more.freeze}:${s.freezeRev}`,
            ),
            ...more,
          })
        : Promise.resolve<Done>({ ok: false, why: 'refused' });
    };
    return {
      read: () => readClientAction(t),
      answers: (ids) => clientAnswersAction(t, ids),
      olderTerms: (before, at) => olderTermsAction(t, before, at),
      olderReadings: (before, from) => olderReadingsAction(t, before, from),
      searchNotes: (word) => searchNotesAction(t, word),
      olderNotes: (after) => olderNotesAction(t, after),
      freeze: (days) => freeze('apply', { days }),
      stopFreeze: (f) => freeze('stop', { freeze: f }),
      undoFreeze: (f) => freeze('remove', { freeze: f }),
      renew: async (offer) => {
        const s = now().sub;
        if (!s?.known) return { ok: false, why: 'refused' };
        const at =
          held?.subscription === s.id
            ? held
            : { subscription: s.id, revision: s.renewRev };
        held = at;
        const done = await renewClientAction(t, {
          ...at,
          key: key(`renew:${s.id}:${offer}:${at.revision}`),
          offer,
        });
        /* `failed` also stands for a database that did not answer, so it settles nothing. */
        if (done.ok || !['unsure', 'failed'].includes(done.why)) held = null;
        return done;
      },
      addReading: (type, value, on) => addReadingAction(t, type, value, on),
      correct: (r, value, stamp) => correctReadingAction(t, r, value, stamp),
      reviewed: (x) => reviewCheckinAction(t, x),
      addNote: async (text, pin) => {
        const intent = `note:${text.trim()}`,
          done = await addNoteAction(t, text, key(intent), pin);
        /* Written: the same words again are a new note. */
        if (done.ok) keys.delete(intent);
        return done;
      },
      editNote: editNoteAction,
      pinNote: pinNoteAction,
      goal: (g) => setGoalAction(t, g),
      intake: (f, v) => setIntakeAction(t, f, v),
      recovery: () => recoveryLinkAction(t),
      upgrade: () => {
        const s = now().sub;
        if (s) open(s.id);
      },
      ...more({ now, key, spent: (intent) => keys.delete(intent) }),
    };
  };
};
