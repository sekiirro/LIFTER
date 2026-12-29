'use client';

/** One client on their real records, for the Platform Owner. */
import { useMemo } from 'react';
import {
  addNoteAction,
  addReadingAction,
  clientAnswersAction,
  correctReadingAction,
  dropDowngradeAction,
  dropNoteAction,
  editNoteAction,
  freezeClientAction,
  olderNotesAction,
  pinNoteAction,
  moveToSmallerAction,
  planDowngradeAction,
  smallerPackagesAction,
  readClientAction,
  recoveryLinkAction,
  renewClientAction,
  reviewCheckinAction,
  searchNotesAction,
  setCoachAction,
  setGoalAction,
  setIntakeAction,
} from '../../../app/(app)/po-clients';
import type { PlaceInList } from '../../../lib/client-directory/owner-list.server';
import type { Said } from './answers';
import { ClientFile } from './ClientFile';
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
const portFor = (ws: string, id: string) => {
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
      judges: true,
      abroad: true,
      less: {
        offers: (on) => {
          const s = now().sub;
          return s?.known
            ? smallerPackagesAction(t, s.id, on)
            : Promise.resolve(null);
        },
        plan: async (o, day) => {
          const s = now().sub;
          if (!s?.known) return { ok: false, why: 'refused' };
          const intent = JSON.stringify([
              'smaller',
              s.id,
              o.id,
              o.minor,
              s.renewRev,
              day ?? null,
            ]),
            done = await planDowngradeAction(t, {
              subscription: s.id,
              revision: s.renewRev,
              key: key(intent),
              offer: o.id,
              minor: o.minor,
              cur: o.cur,
              ...(day ? { day } : {}),
            });
          /* Saved: the same choice after a change of mind is a new one. */
          if (done.ok) keys.delete(intent);
          return done;
        },
        move: (o, what) => {
          const s = now().sub;
          return s?.known
            ? moveToSmallerAction(t, {
                subscription: s.id,
                key: key(JSON.stringify(['move', s.id, o.id, o.minor, what])),
                offer: o.id,
                price: o.minor,
                cur: o.cur,
                ...what,
              })
            : Promise.resolve<Done>({ ok: false, why: 'refused' });
        },
        drop: (x) => dropDowngradeAction(t, x),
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
      dropNote: dropNoteAction,
      goal: (g) => setGoalAction(t, g),
      coach: (x) => setCoachAction(t, x),
      intake: (f, v) => setIntakeAction(t, f, v),
      recovery: () => recoveryLinkAction(t),
    };
  };
};

export function LiveClient({
  first,
  ...rest
}: {
  first: Client;
  said: Record<string, Said>;
  place: PlaceInList | null;
  list: string;
}) {
  const make = useMemo(() => portFor(first.ws, first.id), [first.ws, first.id]);
  return <ClientFile make={make} first={first} {...rest} />;
}
