'use client';

/**
 * The coach's port to the client page (T02-B defines it, T02-E draws on it). The owners' `Port` in shape, with the coach's own
 * answers, and without what a coach may not do: no `less`, `upgrade`, `coach`, `judges`, `abroad` or `dropNote` (only the Platform Owner deletes a note).
 */
import {
  coachAddNoteAction,
  coachAddReadingAction,
  coachAnswersAction,
  coachCorrectReadingAction,
  coachEditNoteAction,
  coachFreezeAction,
  coachGoalAction,
  coachIntakeAction,
  coachOlderNotesAction,
  coachOpenCheckinAction,
  coachPinNoteAction,
  coachReadingsAction,
  coachRecoveryLinkAction,
  coachRenewAction,
  coachReviewedAction,
  coachSearchNotesAction,
  coachTermsAction,
  readCoachClientAction,
} from '../../../app/(app)/coach-file-actions';
import type {
  CoachClient,
  CoachReadingPage,
  CoachTermPage,
} from '../../../lib/client-file/coach';
import type { Done, Port } from '../../po/clients/port';

export type CoachPort = Omit<
  Port,
  | 'judges'
  | 'abroad'
  | 'less'
  | 'upgrade'
  | 'coach'
  | 'dropNote'
  | 'read'
  | 'olderTerms'
  | 'olderReadings'
> & {
  /** Call before any review of a waiting check-in, whether or not it covers a colleague; a list that shows answers never does. */
  open: (checkin: string) => Promise<Done>;
  read: () => Promise<CoachClient | null>;
  olderTerms: (before: string, at?: string) => Promise<CoachTermPage | null>;
  olderReadings: (
    before: string,
    from: string | null,
  ) => Promise<CoachReadingPage | null>;
};

/** RFC 4122 v4; randomUUID alone is missing on plain-HTTP LAN origins. */
function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const coachFilePort = (ws: string, id: string) => {
  const keys = new Map<string, string>();
  /* A renewal nobody answered for goes out again as it was, until there is an answer. */
  let held: { subscription: string; revision: number } | null = null;
  return (now: () => CoachClient): CoachPort => {
    const t = { ws, id };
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
        ? coachFreezeAction(t, what, {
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
      read: () => readCoachClientAction(t),
      answers: (ids) => coachAnswersAction(t, ids),
      olderTerms: (before, at) => coachTermsAction(t, before, at),
      olderReadings: (before, from) => coachReadingsAction(t, before, from),
      searchNotes: (word) => coachSearchNotesAction(t, word),
      olderNotes: (after) => coachOlderNotesAction(t, after),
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
        const done = await coachRenewAction(t, {
          ...at,
          key: key(`renew:${s.id}:${offer}:${at.revision}`),
          offer,
        });
        if (done.ok || !['unsure', 'failed'].includes(done.why)) held = null;
        return done;
      },
      addReading: (type, value, on) =>
        coachAddReadingAction(t, type, value, on),
      correct: (r, value, stamp) =>
        coachCorrectReadingAction(t, r, value, stamp),
      open: (x) => coachOpenCheckinAction(t, x),
      reviewed: (x) => coachReviewedAction(t, x),
      addNote: async (text, pin) => {
        const intent = `note:${text.trim()}`,
          done = await coachAddNoteAction(t, text, key(intent), pin);
        if (done.ok) keys.delete(intent);
        return done;
      },
      mayEdit: (note) => note.by === now().me,
      editNote: (n, text) => coachEditNoteAction(t, n, text),
      pinNote: (n, on) => coachPinNoteAction(t, n, on),
      goal: (g) => coachGoalAction(t, g),
      intake: (f, v) => coachIntakeAction(t, f, v),
      recovery: () => coachRecoveryLinkAction(t),
    };
  };
};
