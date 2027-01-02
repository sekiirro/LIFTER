'use client';

/** A coach's own Today: the server's first answer, then the page on its own reads. */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDeckPage } from '../../po/deck/context';
import { TodayUnavailable } from './TodayStates';
import { livePort, summaryOf } from './live-port';
import { dayFrom } from './read';
import { spotFrom } from './spot';
import { TodayPage } from './TodayPage';

export function LiveToday({
  ws,
  first,
}: {
  ws: string;
  /** `coach_today`, exactly as the database gave it; null when it could not be read. */
  first: unknown;
}) {
  /* The address on the screen, not the one the server was asked with: coming back, it holds the place that was left. */
  const query = useSearchParams();
  const [view, setView] = useState(() => ({
    first,
    day: dayFrom(first),
    spot: spotFrom(Object.fromEntries(query)),
    n: 0,
  }));
  /* The server answered again. After a failure that is the day itself; with a place in the address somebody pressed a link
     to it (the bell, a notice). Otherwise the page keeps what the coach was doing and reads for itself. */
  if (view.first !== first) {
    const day = dayFrom(first);
    const spot = spotFrom(Object.fromEntries(query));
    const meant = !!(spot.item || spot.client || spot.band || spot.kind);
    setView(
      day && (meant || !view.day)
        ? { first, day, spot, n: view.n + 1 }
        : { ...view, first },
    );
  }
  /* Card, menu, phone bar and bell take the numbers of this very answer. The frame of T02-C brings the function; without
     it, or without a summary, the frame reads for itself. */
  const deck = useDeckPage();
  const take = useRef(deck.takeSummary);
  useEffect(() => {
    take.current = deck.takeSummary;
  });
  const hand = useCallback(
    (s: unknown, askedAt: number) => take.current?.(s, askedAt),
    [],
  );
  useEffect(() => {
    const summary = summaryOf(first);
    /* The server asked for this one before the page was here: no later than the start of the document. */
    if (summary) hand(summary, performance.timeOrigin);
  }, [first, hand]);
  // eslint-disable-next-line react-hooks/refs -- `hand` is called with an answer, never while rendering
  const port = useMemo(() => livePort(ws, hand), [ws, hand]);
  return view.day ? (
    <TodayPage key={view.n} first={view.day} port={port} spot={view.spot} />
  ) : (
    <TodayUnavailable reason="error" />
  );
}
