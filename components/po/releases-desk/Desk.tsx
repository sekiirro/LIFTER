'use client';

/* The Releases page: the four apps and the lists, or one update. Which one is open is part of the address. */
import { AlertDialog } from 'radix-ui';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  duplicateRelease,
  newRelease,
  type Portal,
  type TemplateId,
} from '../../../lib/platform-owner/releases';
import { wordsOf, type Lang, type Row } from '../../../lib/releases/model';
import { deskCopy, fill, whenText } from './copy';
import { Editor } from './Editor';
import { firstShown, Landing, type RowDo } from './Landing';
import { useDesk, type Why } from './port';
import { Btn } from './ui';
import './desk.css';
import './stage.css';
import './editor.css';

type Ask = { row: Row; what: 'takeDown' | 'remove' | 'change' };

/** The starts carry their shape and their hints, never words that could go out by mistake. */
function start(template: TemplateId): Row {
  const r = newRelease(template, new Date()) as Row;
  const none = { en: '', ar: '' };
  return {
    ...r,
    id: crypto.randomUUID(),
    revision: 0,
    delivery: template === 'important' ? 'automatic' : 'history',
    screens: r.screens.map((s) => ({
      ...s,
      blocks: s.blocks.map((b) =>
        b.type === 'heading' || b.type === 'text'
          ? { ...b, text: none }
          : b.type === 'highlights'
            ? {
                ...b,
                items: b.items.map((i) => ({ ...i, title: none, body: none })),
              }
            : b,
      ),
    })),
  };
}

export function Desk({ lang, theme }: { lang: Lang; theme: 'light' | 'dark' }) {
  const c = deskCopy(lang);
  const desk = useDesk();
  const { rows, tours, load } = desk;
  const params = useSearchParams();
  const pathname = usePathname() ?? '';
  const openId = params.get('release');
  const [chosen, setChosen] = useState<string | null>(null);
  // It opens on an app that gets the update shown first, so nobody is greeted by one that does not.
  const [view, setView] = useState<Portal>(
    () => firstShown(rows)?.portals[0] ?? 'trainer',
  );
  // The words being written live here, so a failed save or a closed panel can never lose them.
  const [drafts, setDrafts] = useState<Record<string, Row>>({});
  /** Goes up when a planned update is opened for writing again, so the editor starts afresh. */
  const [turn, setTurn] = useState(0);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** The editor opens on the question who gets it. */
  const [asWho, setAsWho] = useState(false);
  const [atGap, setAtGap] = useState(false);
  const [toast, setToast] = useState<{
    text: string;
    undo?: () => void;
  } | null>(null);
  const timer = useRef(0);
  const say = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = window.setTimeout(() => setToast(null), undo ? 9000 : 4500);
  }, []);
  const go = useCallback(
    (id: string | null) => {
      const q = new URLSearchParams(window.location.search);
      if (id) q.set('release', id);
      else q.delete('release');
      window.history.pushState(null, '', `${pathname}${q.size ? `?${q}` : ''}`);
      window.scrollTo({ top: 0 });
    },
    [pathname],
  );
  const { hold, kept } = desk;
  /** Written here and not known to be saved. One that is only looked at follows what others write. */
  const mine = Boolean(openId && drafts[openId]);
  useEffect(() => {
    hold(mine ? openId : null);
    return () => hold(null);
  }, [openId, mine, hold]);
  const onSaved = useCallback(
    (r: Row) =>
      setDrafts((d) =>
        d[r.id] && wordsOf(d[r.id]!) === wordsOf(r)
          ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== r.id))
          : d,
      ),
    [],
  );
  // Words that were not saved the last time come back by themselves, and it is said.
  const [putBack, setPutBack] = useState(kept);
  if (kept !== putBack) {
    setPutBack(kept);
    setDrafts((d) => ({ ...kept, ...d }));
  }
  useEffect(() => {
    if (!Object.keys(kept).length) return;
    const t = window.setTimeout(() => say(c.broughtBack), 300);
    return () => window.clearTimeout(t);
  }, [kept, say, c]);
  // One that is planned goes out while the page is open: the page says so by itself.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const next = Math.min(
      ...rows
        .filter(
          (r) =>
            r.status === 'scheduled' && Date.parse(r.publishAt!) > Date.now(),
        )
        .map((r) => Date.parse(r.publishAt!)),
    );
    if (!Number.isFinite(next)) return;
    const t = window.setTimeout(
      () => setTick((n) => n + 1),
      Math.min(2 ** 31 - 1, next - Date.now() + 400),
    );
    return () => window.clearTimeout(t);
  }, [rows, tick]);
  const sorry = (code: Why | 'already_out') =>
    say(
      code === 'already_out'
        ? c.alreadyOut
        : code === 'signed_out'
          ? c.signedOut
          : code === 'connection'
            ? c.noAnswer
            : c.changedMeanwhile,
    );
  const stored = rows.find((r) => r.id === openId) ?? null;
  const open = openId
    ? stored && stored.status !== 'draft'
      ? stored
      : (drafts[openId] ?? stored)
    : null;
  const forget = (id: string) =>
    setDrafts((d) =>
      Object.fromEntries(Object.entries(d).filter(([k]) => k !== id)),
    );
  useEffect(() => {
    if (open) return;
    const back = chosen
      ? document.querySelector<HTMLElement>('[data-entry][data-on] .en-face')
      : null;
    back?.focus({ preventScroll: true });
    // Only when coming back from an update, never on the first look.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  const act = (r: Row, a: RowDo) => {
    if (a === 'open') {
      setChosen(r.id);
      go(r.id);
    } else if (a === 'copy') {
      const twin: Row = {
        ...(duplicateRelease(r, new Date()) as Row),
        id: crypto.randomUUID(),
        revision: 0,
        plannedAt: null,
        reach: null,
        attempt: null,
      };
      void desk.save(twin).then((answer) => {
        if (!answer.ok) return sorry(answer.code);
        setChosen(twin.id);
        go(twin.id);
        say(c.copied);
      });
    } else if (a === 'putBack') {
      void desk
        .move(r, 'draft')
        .then((answer) =>
          answer.ok ? say(c.putBackDone) : sorry(answer.code),
        );
    } else setAsk({ row: r, what: a });
  };
  const yes = async () => {
    if (!ask) return;
    const { row, what } = ask;
    setAsk(null);
    if (what === 'remove') {
      const answer = await desk.remove(row.id);
      if (!answer.ok) return sorry(answer.code);
      forget(row.id);
      if (openId) go(null);
      say(c.removed);
    } else if (what === 'takeDown') {
      const answer = await desk.move(row, 'archived');
      if (!answer.ok) return sorry(answer.code);
      say(c.takenDone);
    } else {
      const answer = await desk.move(row, 'draft');
      if (!answer.ok) return sorry(answer.code);
      forget(row.id);
      setTurn((n) => n + 1);
      setChosen(row.id);
      go(row.id);
    }
  };
  const name = ask
    ? ask.row.title[lang].trim() || ask.row.title.en.trim() || c.untitled
    : '';
  return (
    <main
      className="rd rd-desk-root"
      lang={lang}
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
    >
      {open && load === 'ready' ? (
        <Editor
          key={`${open.id}|${turn}`}
          row={open}
          mine={mine}
          onSaved={onSaved}
          rows={rows}
          tours={tours}
          lang={lang}
          theme={theme}
          startView={view}
          startWho={asWho}
          startGap={atGap}
          onView={setView}
          onChange={(r) => setDrafts((d) => ({ ...d, [r.id]: r }))}
          onClose={() => {
            setAsWho(false);
            setAtGap(false);
            go(null);
          }}
          onDo={act}
          say={say}
          onClash={(what) => {
            if (what === 'copy') {
              const mine: Row = {
                ...(duplicateRelease(open, new Date()) as Row),
                id: crypto.randomUUID(),
                revision: 0,
                plannedAt: null,
                reach: null,
                attempt: null,
              };
              setDrafts((d) => ({ ...d, [mine.id]: mine }));
              setChosen(mine.id);
              go(mine.id);
              say(c.copied);
              forget(open.id);
              return void desk.take(open.id);
            }
            void desk.take(open.id).then((now) => {
              forget(open.id);
              setTurn((n) => n + 1);
              if (!now) go(null);
            });
          }}
        />
      ) : (
        <Landing
          rows={rows.map((r) =>
            r.status === 'draft' ? (drafts[r.id] ?? r) : r,
          )}
          tours={tours}
          lang={lang}
          theme={theme}
          chosen={chosen}
          onChoose={(id) => {
            setChosen(id);
            const r = rows.find((x) => x.id === id);
            if (r && r.portals.length && !r.portals.includes(view))
              setView(r.portals[0]!);
          }}
          view={view}
          onView={setView}
          onAudience={(r) => {
            setAsWho(true);
            act(r, 'open');
          }}
          onGap={(r) => {
            setAtGap(true);
            act(r, 'open');
          }}
          onDo={(r, a) => {
            setAtGap(false);
            act(r, a);
          }}
          load={load}
          onReload={desk.reload}
          onStart={(t) => {
            const r = start(t);
            setDrafts((d) => ({ ...d, [r.id]: r }));
            setChosen(r.id);
            go(r.id);
          }}
        />
      )}
      <AlertDialog.Root
        open={ask !== null}
        onOpenChange={(o) => (o ? undefined : setAsk(null))}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="rd-veil" />
          <AlertDialog.Content
            className="rd rd-ask"
            lang={lang}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
          >
            <AlertDialog.Title>
              {ask
                ? fill(
                    ask.what === 'remove'
                      ? c.delTitle
                      : ask.what === 'takeDown'
                        ? c.takeTitle
                        : c.changeTitle,
                    { title: name },
                  )
                : ''}
            </AlertDialog.Title>
            <AlertDialog.Description>
              {ask
                ? fill(
                    ask.what === 'remove'
                      ? c.delBody
                      : ask.what === 'takeDown'
                        ? c.takeBody
                        : c.changeBody,
                    {
                      t: ask.row.publishAt
                        ? whenText(ask.row.publishAt, lang)
                        : '',
                    },
                  )
                : ''}
            </AlertDialog.Description>
            <footer>
              <AlertDialog.Action asChild>
                <Btn
                  look={ask?.what === 'change' ? 'main' : 'danger'}
                  onClick={() => void yes()}
                >
                  {ask?.what === 'remove'
                    ? c.remove
                    : ask?.what === 'takeDown'
                      ? c.takeDown
                      : c.change}
                </Btn>
              </AlertDialog.Action>
              <AlertDialog.Cancel asChild>
                <Btn look="quiet">{c.keep}</Btn>
              </AlertDialog.Cancel>
            </footer>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <div className="rd-toast-at" role="status">
        {toast ? (
          <div className="rd-toast">
            <span>{toast.text}</span>
            {toast.undo ? (
              <button
                type="button"
                onClick={() => {
                  toast.undo!();
                  setToast(null);
                }}
              >
                {c.undo}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
