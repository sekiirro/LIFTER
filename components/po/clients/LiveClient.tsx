'use client';

/** One client on their real records. Everything it changes is asked of the server, and the page shows it only after it was read again. */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useShellCopy } from '../../shell/wo/hooks';
import type { Said } from './answers';
import { FileProvider, LangProvider, type File } from './kit';
import type { Client } from './model';
import type { Done, Port } from './port';
import { Record as ClientRecord, TABS } from './Record';
import type { Tab } from './steps';

/** RFC 4122 v4; randomUUID alone is missing on plain-HTTP LAN origins. */
function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const OLD = 5 * 60_000;

export function LiveClient({
  first,
  said,
  place,
  list,
}: {
  first: Client;
  said: Record<string, Said>;
  place: PlaceInList | null;
  list: string;
}) {
  const { locale } = useShellCopy(),
    q = useSearchParams(),
    raw = q.get('tab');
  const tab = (
    raw === 'forms' ? 'checkins' : TABS.includes(raw as Tab) ? raw : 'overview'
  ) as Tab;
  /* What the server sent last, or what was read here since. */
  const [from, setFrom] = useState(first),
    [c, setC] = useState(first),
    [answers, setAnswers] = useState(said),
    [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  if (from !== first) {
    setFrom(first);
    if (first.now > c.now || first.id !== c.id) setC(first);
  }
  const now = useRef(c);
  useEffect(() => {
    now.current = c;
  });
  const { ws, id } = first,
    keys = useRef(new Map<string, string>()),
    /* A renewal nobody answered for. Until there is an answer every press goes out as that one did: the server gives back the first receipt, or says it is stale. */
    held = useRef<{ subscription: string; revision: number } | null>(null);

  const port = useMemo<Port>(() => {
    const t = { ws, id };
    /* One key for one intent: the same press sent again can never do it twice. */
    const key = (intent: string) => {
      const k = keys.current.get(intent) ?? uuid();
      keys.current.set(intent, k);
      return k;
    };
    const freeze = (
      what: 'apply' | 'stop' | 'remove',
      more: { days?: number; freeze?: string },
    ) => {
      const s = now.current.sub;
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
        const s = now.current.sub;
        if (!s?.known) return { ok: false, why: 'refused' };
        const at =
          held.current?.subscription === s.id
            ? held.current
            : { subscription: s.id, revision: s.renewRev };
        held.current = at;
        const done = await renewClientAction(t, {
          subscription: at.subscription,
          revision: at.revision,
          key: key(`renew:${s.id}:${offer}:${at.revision}`),
          offer,
        });
        /* `failed` also stands for a database that did not answer, so it settles nothing. */
        if (done.ok || !['unsure', 'failed'].includes(done.why))
          held.current = null;
        return done;
      },
      smaller: (on) => {
        const s = now.current.sub;
        return s?.known
          ? smallerPackagesAction(t, s.id, on)
          : Promise.resolve(null);
      },
      planDowngrade: async (o, day) => {
        const s = now.current.sub;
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
        if (done.ok) keys.current.delete(intent);
        return done;
      },
      moveToSmaller: (o, what) => {
        const s = now.current.sub;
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
      dropDowngrade: (x) => dropDowngradeAction(t, x),
      addReading: (type, value, on) => addReadingAction(t, type, value, on),
      correct: (r, value, stamp) => correctReadingAction(t, r, value, stamp),
      reviewed: (x) => reviewCheckinAction(t, x),
      addNote: async (text, pin) => {
        const intent = `note:${text.trim()}`,
          done = await addNoteAction(t, text, key(intent), pin);
        /* Written: the same words again are a new note. */
        if (done.ok) keys.current.delete(intent);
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
  }, [ws, id]);

  const reading = useRef(0);
  const again = useCallback(async () => {
    const mine = ++reading.current,
      fresh = await port.read().catch(() => null);
    if (fresh && mine === reading.current) setC(fresh);
    return !!fresh;
  }, [port]);
  const act = useCallback(
    async (what: () => Promise<Done>): Promise<Done> => {
      sessionStorage.setItem(`clients:pressed:${id}`, `${now.current.now}`);
      const done = await what().catch((): Done => ({
        ok: false,
        why: 'unsure',
      }));
      /* It happened, or somebody else was faster, or nobody knows: either way the page has to show how it is. */
      if (
        done.ok ||
        ['changed', 'taken', 'unsure', 'closed'].includes(done.why)
      ) {
        sessionStorage.setItem('clients:stale', '1');
        await again();
      }
      return done;
    },
    [again, id],
  );
  /* The browser's Back can bring the page as it was before something was pressed here. Then it is read again at once. Both times are the server's. */
  useEffect(() => {
    const pressed = Number(sessionStorage.getItem(`clients:pressed:${id}`));
    if (pressed && first.now <= pressed) void again();
  }, [again, first.now, id]);
  const seen = useRef(0);
  /* Time goes on while the page is open: a review clock that stood still would lie. */
  useEffect(() => {
    const look = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - seen.current > OLD &&
        !document.querySelector('[role=dialog][data-state=open]')
      ) {
        seen.current = Date.now();
        void again();
      }
    };
    const x = window.setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(x);
      document.removeEventListener('visibilitychange', look);
    };
  }, [again]);
  useEffect(() => {
    seen.current = Date.now();
  }, [c]);

  const asked = useRef(new Set(Object.keys(said)));
  const ask = useCallback(
    (ids: string[]) => {
      const want = ids.filter((x) => !asked.current.has(x));
      if (!want.length) return;
      want.forEach((x) => asked.current.add(x));
      void port
        .answers(want)
        .catch(() => null)
        .then((got) => {
          const lost = want.filter((x) => !got?.[x]);
          lost.forEach((x) => asked.current.delete(x));
          setUnread((u) => {
            const next = new Set(u);
            want.forEach((x) => next.delete(x));
            lost.forEach((x) => next.add(x));
            return next;
          });
          if (got) setAnswers((a) => ({ ...a, ...got }));
        });
    },
    [port],
  );

  /* What was typed and not saved stays for this visit, for this person only. */
  const shelf = `clients:drafts:${first.me}`,
    [drafts, setDrafts] = useState<Record<string, string>>({});
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows it
      setDrafts(
        JSON.parse(sessionStorage.getItem(shelf) ?? '{}') as Record<
          string,
          string
        >,
      );
    } catch {
      /* Nothing kept. */
    }
  }, [shelf]);
  const draft = useCallback(
    (k: string, text: string) =>
      setDrafts((d) => {
        const next = { ...d, [k]: text };
        if (!text) delete next[k];
        sessionStorage.setItem(shelf, JSON.stringify(next));
        return next;
      }),
    [shelf],
  );
  const file = useMemo<File>(
    () => ({ c, port, act, answers, unread, ask, drafts, draft }),
    [act, answers, ask, c, draft, drafts, port, unread],
  );
  return (
    <LangProvider value={locale}>
      <FileProvider value={file}>
        <ClientRecord c={c} tab={tab} list={list} place={place} />
      </FileProvider>
    </LangProvider>
  );
}
