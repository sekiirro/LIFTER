'use client';

/*
 * What's New in one app: a list and a reader beside the page somebody is working on, and the one update that may open
 * by itself. The page underneath stays where it was; after a page or a tour, one press leads back to the update.
 */
import { ArrowLeft, Undo2, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Dialog } from 'radix-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  screensFor,
  type ButtonAction,
  type Portal,
  type Release,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  newestFirst,
  opensNow,
  unfinished,
  unread,
} from '../../../lib/releases/model';
import { TourRunner, type TourHost } from '../../tours/TourRunner';
import {
  MessageCard,
  MessageWindow,
  ToursAs,
  type Press,
} from '../message/Message';
import { Cover } from '../message/Cover';
import type { Asked } from './bus';
import { newsCopy, newsDay } from './copy';
import type { Feed, NewsEvent } from './feed';
import { AWAY, busy, keepVisit, readVisit } from './visit';
import './whats-new.css';

export function WhatsNew({
  portal,
  locale,
  feed,
  record,
  host,
  onRetry,
  path,
  asked,
}: {
  portal: Portal;
  locale: 'en' | 'ar';
  feed: Feed;
  record: (id: string, event: NewsEvent, step?: number) => void;
  /** Where pages and tours open. */
  host: TourHost;
  onRetry: () => void;
  /** The page this person is on, as the app names it. */
  path: string;
  /** The entry in the menu was pressed. A new object for every press. */
  asked: Asked | null;
}) {
  const c = newsCopy(locale);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<{ id: string; part: number } | null>(
    null,
  );
  const [tour, setTour] = useState<{
    tour: Tour;
    id: string;
    last: boolean;
  } | null>(null);
  /** Where somebody was before a button led them on, so one press leads back. */
  const [away, setAway] = useState<{
    id: string;
    part: number;
    path: string;
    y: number;
  } | null>(null);
  const from = useRef<HTMLElement | null>(null);
  const rowOf = useRef<string | null>(null);
  const releases = useMemo(
    () => (feed.state === 'ready' ? newestFirst(feed.releases) : []),
    [feed],
  );
  const read = useCallback(
    (r: Release, part?: number) => {
      const parts = screensFor(r, portal).length;
      setReading({
        id: r.id,
        part: Math.min(
          part ??
            (r.viewerState?.finishedAt ? 0 : (r.viewerState?.lastStep ?? 0)),
          parts - 1,
        ),
      });
      if (unread(r)) record(r.id, 'seen');
    },
    [portal, record],
  );
  const [answered, setAnswered] = useState<Asked | null>(null);
  if (asked && asked !== answered) {
    setAnswered(asked);
    setReading(null);
    setAway(null);
    setOpen(true);
  }
  useEffect(() => {
    if (asked) from.current = asked.from;
  }, [asked]);

  /* One interruption a visit is the most anybody gets, what must be finished first. */
  const viewer = feed.state === 'ready' ? feed.viewer : null;
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    if (!viewer) return;
    keepVisit(viewer);
    let left = 0;
    const turn = () => {
      if (document.visibilityState === 'hidden') {
        left = Date.now();
        keepVisit(viewer);
      } else if (left && Date.now() - left > AWAY) setVisit((n) => n + 1);
    };
    document.addEventListener('visibilitychange', turn);
    return () => document.removeEventListener('visibilitychange', turn);
  }, [viewer, path]);
  const auto = open || tour || away ? null : opensNow(releases);
  // Holds the one that opened, because being seen would otherwise close it at once.
  const [shown, setShown] = useState<string | null>(null);
  const autoId = auto?.id;
  useEffect(() => {
    if (shown || !autoId || !viewer || readVisit(viewer).opened) return;
    let t = 0;
    const look = () => {
      // Never over something somebody is writing, choosing or being asked.
      if (busy(portal, path)) return void (t = window.setTimeout(look, 1500));
      keepVisit(viewer, true);
      setShown(autoId);
      record(autoId, 'seen');
    };
    t = window.setTimeout(look, 900);
    return () => window.clearTimeout(t);
  }, [autoId, shown, record, viewer, portal, path, visit]);
  const opened =
    shown && !open && !tour ? releases.find((r) => r.id === shown) : undefined;
  const pass = () => setShown(null);

  const act = (
    r: Release,
    a: Extract<ButtonAction, { kind: 'open' | 'tour' }>,
    part: number,
    panel: boolean,
  ) => {
    if (a.kind === 'tour') {
      const found =
        feed.state === 'ready'
          ? feed.tours.find((t) => t.id === a.tourId && t.portal === portal)
          : undefined;
      if (!found) return;
      setAway({ id: r.id, part, path, y: window.scrollY });
      setOpen(false);
      setTour({
        tour: found,
        id: r.id,
        last: part >= screensFor(r, portal).length - 1,
      });
    } else {
      // Going to the page is the point of an update; only one with parts still unread stays unfinished.
      if (part >= screensFor(r, portal).length - 1) record(r.id, 'finished');
      setAway({ id: r.id, part, path, y: window.scrollY });
      setOpen(false);
      host.navigate(a.path);
    }
    if (!panel) pass();
  };
  const comeBack = () => {
    if (!away) return;
    const { id, part, path: was, y } = away;
    if (host.path() !== was) host.navigate(was);
    // The page is long enough to scroll only once it is there.
    let left = 40;
    const settle = () => {
      if (
        host.path() === was &&
        document.documentElement.scrollHeight >= y + window.innerHeight - 4
      )
        window.scrollTo({ top: y, behavior: 'instant' });
      else if (left--) window.setTimeout(settle, 80);
    };
    settle();
    setAway(null);
    setReading({ id, part });
    setOpen(true);
  };

  const now = reading ? releases.find((r) => r.id === reading.id) : undefined;
  const screens = now ? screensFor(now, portal) : [];
  const back = () => {
    rowOf.current = reading?.id ?? null;
    setReading(null);
  };
  const press: Press = (a, second) => {
    if (!now || !reading) return;
    const last = reading.part >= screens.length - 1;
    if (a.kind === 'next' && !last) {
      setReading({ ...reading, part: reading.part + 1 });
      record(now.id, 'last_step', reading.part + 1);
    } else if (a.kind === 'next' || a.kind === 'close') {
      record(now.id, last && !second ? 'finished' : 'dismissed');
      back();
    } else act(now, a, reading.part, true);
  };
  /* The way back is offered on the page it led to, and gone once somebody walks on from there. */
  const [stood, setStood] = useState<string | null>(null);
  if (away && !tour && !open && path !== away.path && stood !== path) {
    if (stood === null) setStood(path);
    else {
      setStood(null);
      setAway(null);
    }
  }
  if (!away && stood !== null) setStood(null);

  const said = (r: Release) => r.title[locale] || r.title.en;
  const awayFrom = away ? releases.find((r) => r.id === away.id) : undefined;
  const slide = (locale === 'ar' ? -1 : 1) * (reduced ? 0 : 28);

  return (
    <ToursAs.Provider value={feed.state === 'ready' ? feed.tours : NO_TOURS}>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <AnimatePresence>
          {open ? (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  className="wn-dim"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                />
              </Dialog.Overlay>
              <Dialog.Content
                asChild
                forceMount
                aria-describedby={undefined}
                onOpenAutoFocus={(e) => {
                  e.preventDefault();
                  (e.currentTarget as HTMLElement).focus();
                }}
                onCloseAutoFocus={(e) => {
                  e.preventDefault();
                  if (!tour && !away)
                    from.current?.focus?.({ preventScroll: true });
                }}
              >
                <motion.aside
                  className="wn"
                  data-reading={now ? '' : undefined}
                  dir={dir}
                  lang={locale}
                  tabIndex={-1}
                  initial={
                    reduced
                      ? { opacity: 0 }
                      : { opacity: 0, x: locale === 'ar' ? -48 : 48 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    reduced
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          x: locale === 'ar' ? -48 : 48,
                          transition: { duration: 0.18 },
                        }
                  }
                  transition={{ duration: 0.34, ease: [0.32, 0.72, 0, 1] }}
                >
                  <header className="wn-top">
                    {now ? (
                      <button type="button" className="wn-back" onClick={back}>
                        <ArrowLeft size={18} aria-hidden className="ms-flip" />
                        {c.back}
                      </button>
                    ) : null}
                    <Dialog.Title className={now ? 'sr-only' : 'wn-name'}>
                      {now ? said(now) : c.name}
                    </Dialog.Title>
                    {now ? (
                      <p className="wn-day">
                        {newsDay(now.publishAt ?? now.updatedAt, locale)}{' '}
                        <bdi>{now.version}</bdi>
                      </p>
                    ) : null}
                    <Dialog.Close className="wn-x" aria-label={c.close}>
                      <X size={18} aria-hidden />
                    </Dialog.Close>
                  </header>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={now ? now.id : 'list'}
                      className="wn-page"
                      initial={{ opacity: 0, x: now ? slide : -slide }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.1 } }}
                      transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
                    >
                      {now ? (
                        <MessageCard
                          inside
                          screens={screens}
                          lang={locale}
                          index={reading!.part}
                          must={
                            now.dismissal === 'until_finished' &&
                            !now.viewerState?.finishedAt
                          }
                          onIndex={(n) => {
                            setReading({ ...reading!, part: n });
                            record(now.id, 'last_step', n);
                          }}
                          onPress={press}
                        />
                      ) : reading ? (
                        <Quiet title={c.gone} />
                      ) : feed.state === 'loading' ? (
                        <div
                          className="wn-wait"
                          role="status"
                          aria-label={c.loading}
                        >
                          <i />
                          <i />
                          <i />
                        </div>
                      ) : feed.state === 'denied' ? (
                        <Quiet
                          title={c.denied}
                          /* The person who runs the workspace is not sent to themselves. */
                          body={
                            portal === 'workspace_owner'
                              ? c.deniedOwner
                              : c.deniedBody
                          }
                        />
                      ) : feed.state === 'failed' ? (
                        <Quiet title={c.failed} body={c.failedBody}>
                          <button
                            type="button"
                            className="wn-again"
                            onClick={onRetry}
                          >
                            {c.again}
                          </button>
                        </Quiet>
                      ) : releases.length === 0 ? (
                        <Quiet title={c.empty} body={c.emptyBody} />
                      ) : (
                        <ul className="wn-list">
                          {releases.map((r, i) => (
                            <li
                              key={r.id}
                              data-first={(i === 0 && unread(r)) || undefined}
                            >
                              <button
                                type="button"
                                data-new={unread(r) || undefined}
                                ref={(node) => {
                                  if (node && rowOf.current === r.id) {
                                    rowOf.current = null;
                                    node.focus({ preventScroll: false });
                                  }
                                }}
                                onClick={() => read(r)}
                              >
                                <Cover
                                  release={r}
                                  portal={portal}
                                  lang={locale}
                                />
                                <span className="wn-say">
                                  <span className="wn-day">
                                    {newsDay(
                                      r.publishAt ?? r.updatedAt,
                                      locale,
                                    )}
                                    {unread(r) ? (
                                      <b>{c.isNew}</b>
                                    ) : unfinished(r) ? (
                                      <b data-left>{c.left}</b>
                                    ) : null}
                                  </span>
                                  <span className="wn-title">{said(r)}</span>
                                  {r.summary[locale] ? (
                                    <span className="wn-sum">
                                      {r.summary[locale]}
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </motion.aside>
              </Dialog.Content>
            </Dialog.Portal>
          ) : null}
        </AnimatePresence>
      </Dialog.Root>
      <AnimatePresence>
        {opened ? (
          <MessageWindow
            key={opened.id}
            screens={screensFor(opened, portal)}
            lang={locale}
            presentation={opened.presentation}
            startAt={opened.viewerState?.lastStep ?? 0}
            must={opened.dismissal === 'until_finished'}
            onIndex={(n) => record(opened.id, 'last_step', n)}
            onAction={(a, part) => act(opened, a, part, false)}
            onEnd={(how) => {
              record(opened.id, how);
              pass();
            }}
          />
        ) : null}
      </AnimatePresence>
      {tour ? (
        <TourRunner
          tour={tour.tour}
          locale={locale}
          host={host}
          labels={c.tour}
          onEnd={(how) => {
            if (how === 'finished') record(tour.id, 'tour_completed');
            if (tour.last) record(tour.id, 'finished');
            setTour(null);
          }}
        />
      ) : null}
      <AnimatePresence>
        {awayFrom && !tour && !open ? (
          <motion.div
            className="wn-return"
            dir={dir}
            lang={locale}
            initial={{ opacity: 0, y: reduced ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1], delay: 0.3 }}
          >
            <button type="button" onClick={comeBack}>
              <Undo2 size={17} aria-hidden className="ms-flip" />
              <span>{c.returnTo.replace('{title}', said(awayFrom))}</span>
            </button>
            <button
              type="button"
              aria-label={c.dismiss}
              onClick={() => setAway(null)}
            >
              <X size={16} aria-hidden />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </ToursAs.Provider>
  );
}
const NO_TOURS: Tour[] = [];

function Quiet({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="wn-quiet">
      <p>{title}</p>
      {body ? <span>{body}</span> : null}
      {children}
    </div>
  );
}
