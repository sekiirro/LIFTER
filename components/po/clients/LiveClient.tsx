'use client';

/** One client on their real records, for the Platform Owner. */
import { useMemo } from 'react';
import {
  dropDowngradeAction,
  dropNoteAction,
  moveToSmallerAction,
  planDowngradeAction,
  setCoachAction,
  smallerPackagesAction,
} from '../../../app/(app)/po-clients';
import { ClientFile, type Opened } from './ClientFile';
import { filePort } from './file-port';
import type { Done } from './port';
import { Upgrade, useUpgrade } from './upgrade';

const platform = (
  ws: string,
  id: string,
  open: (subscription: string) => void,
) => {
  const t = { ws, id };
  return filePort(ws, id, open, ({ now, key, spent }) => ({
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
        if (done.ok) spent(intent);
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
    dropNote: dropNoteAction,
    coach: (x) => setCoachAction(t, x),
  }));
};
export function LiveClient(opened: Opened) {
  const { ws, id } = opened.first;
  const { sub, start, end } = useUpgrade();
  return (
    <ClientFile
      {...opened}
      make={useMemo(() => platform(ws, id, start), [ws, id, start])}
    >
      <Upgrade sub={sub} end={end} platform />
    </ClientFile>
  );
}
