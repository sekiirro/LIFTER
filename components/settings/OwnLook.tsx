'use client';

/**
 * The look of the one workspace its owner has open. The editor is the studio's own; here is only what differs: one small
 * reading, this person's private draft, and the seven parts that are theirs to change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Look } from '../../lib/platform-owner/workspace-studio-model';
import { useDeckPage } from '../po/deck/context';
import type { SettingsWords } from '../po/settings/words';
import { DeskContext, type Desk, type Kept } from '../po/studio/desk';
import type { LookPort } from '../po/studio/look-port';
import { draftFrom, LookEditor } from '../po/studio/LookEditor';
import type { SaveResult } from '../po/studio/store';
import { OWN_PARTS } from '../../lib/platform-owner/look-parts';
import '../po/studio/studio.css';
import '../po/studio/look.css';

/** `kept`: the parts this person changed earlier and has not published. Nobody else's draft is ever in it. */
export type OwnReading = { now: number; look: Look; kept: Kept };
export type OwnLookPort = LookPort & { read(): Promise<OwnReading | null> };

/** Readings that were already shown once. */
const spent = new WeakSet<Promise<OwnReading | null>>();
const mark = (r: OwnReading | null) => JSON.stringify(r?.look ?? null);
const can = (part: string) => OWN_PARTS.has(part);

export function OwnLook({
  ws,
  first: given,
  port,
  w,
  onPublished,
}: {
  ws: { id: string; label: string };
  /** On its way since the page was asked for. */
  first: Promise<OwnReading | null>;
  port: OwnLookPort;
  w: SettingsWords;
  /** The frame and every other page wear the look too. */
  onPublished?: () => void;
}) {
  const { refresh } = useDeckPage();
  /* The page is asked for again after a publication; what is on the desk is already newer than that. */
  const [first] = useState(given);
  const [got, setGot] = useState<OwnReading | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );
  const [draft, setDraft] = useState<unknown>();
  const known = useRef<OwnReading | null>(null);
  const asked = useRef(0);
  const edited = useRef(false);
  useEffect(() => {
    edited.current = draft !== undefined;
  }, [draft]);

  /* The newest question wins. An answer that comes after this workspace was left is dropped with it. */
  const take = useCallback(async (from: Promise<OwnReading | null>) => {
    const n = ++asked.current;
    let next: OwnReading | null = null;
    try {
      /* Only awaited: what the server streams is a thenable without the rest of a promise. */
      next = await from;
    } catch {
      // Unanswered. The last good answer stays.
    }
    if (n !== asked.current) return true;
    if (!next) {
      if (!known.current) setStatus('failed');
      return false;
    }
    if (!known.current) setDraft(draftFrom(next.look, next.kept));
    known.current = next;
    setGot(next);
    setStatus('ready');
    return true;
  }, []);
  useEffect(() => {
    /* Back to a page the browser kept: what it was sent with is from before, so it is asked for again. */
    const open = () => void take(spent.has(first) ? port.read() : first);
    open();
    spent.add(first);
    return () => {
      asked.current += 1;
    };
  }, [first, port, take]);

  /* Back on the page: show what is true now, never while something here is being changed. */
  useEffect(() => {
    let last = Date.now();
    const see = async () => {
      if (
        document.visibilityState !== 'visible' ||
        !known.current ||
        edited.current ||
        Date.now() - last < 5_000
      )
        return;
      last = Date.now();
      const n = asked.current;
      const now = await port.read().catch(() => null);
      if (
        now &&
        n === asked.current &&
        !edited.current &&
        mark(now) !== mark(known.current)
      ) {
        void take(Promise.resolve(now));
        onPublished?.();
      }
    };
    window.addEventListener('focus', see);
    document.addEventListener('visibilitychange', see);
    return () => {
      window.removeEventListener('focus', see);
      document.removeEventListener('visibilitychange', see);
    };
  }, [port, take, onPublished]);

  const commit = useCallback(
    async (save: () => Promise<SaveResult>) => {
      let answer: SaveResult = 'failed';
      try {
        answer = await save();
      } catch {
        // No answer. The new reading below says what was really published.
      }
      const before = mark(known.current);
      const read =
        (await take(port.read())) ||
        (await new Promise((r) => setTimeout(r, 1200)).then(() =>
          take(port.read()),
        ));
      /* It is out, and what is out can't be read: better nothing than the old look called live. */
      if (!read && answer === 'ok') {
        setGot(null);
        setDraft(undefined);
        setStatus('failed');
      }
      if (answer === 'ok' || mark(known.current) !== before) {
        onPublished?.();
        void refresh(true);
      }
      return answer;
    },
    [port, take, onPublished, refresh],
  );
  const latest = useCallback(() => known.current!.look, []);
  const desk = useMemo<Desk | null>(
    () =>
      got && {
        ws,
        now: got.now,
        look: got.look,
        kept: got.kept,
        port,
        commit,
        latest,
        draft,
        setDraft,
        can,
      },
    [got, ws, port, commit, latest, draft],
  );
  if (status === 'failed')
    return (
      <div className="ps-quiet" role="alert">
        <b>{w.ownFailed}</b>
        <p>{w.failedWhy}</p>
        <button
          type="button"
          className="ps-btn"
          onClick={() => {
            known.current = null;
            setStatus('loading');
            void take(port.read());
          }}
        >
          {w.again}
        </button>
      </div>
    );
  return (
    <div className="st ps-studio">
      {got ? (
        <DeskContext.Provider value={desk}>
          <LookEditor />
        </DeskContext.Provider>
      ) : (
        <div className="st-look" role="status" aria-label={w.ownLoading}>
          <div className="st-look-stage ps-stage-bone" aria-hidden>
            <i />
          </div>
          <div className="st-look-side ps-side-bone" aria-hidden>
            <i />
            <i />
            <i />
          </div>
        </div>
      )}
    </div>
  );
}
