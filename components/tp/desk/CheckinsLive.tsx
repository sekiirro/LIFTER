'use client';
/** A coach's check-ins in the app: the server's first answer, then the page on its own reads. */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { tpClientHref, tpHref } from '../../../lib/trainer-portal/navigation';
import { useDeckPage } from '../../po/deck/context';
import { Checkins } from './Checkins';
import { serverNow } from './live';
import { liveCheckins, pageOf } from './live-checkins';
import type { Page } from './port';
import { Clock } from './say';

/** Card, menu, phone bar and bell take the numbers that came with an answer, so nothing on the screen counts twice. */
export function useSummary() {
  const deck = useDeckPage(),
    take = useRef(deck.takeSummary);
  useEffect(() => {
    take.current = deck.takeSummary;
  });
  return useCallback(
    (s: unknown, askedAt: number) => take.current?.(s, askedAt),
    [],
  );
}
/** The server's first answer, or null where it is not one: the page then asks for itself. */
export function firstOf<T>(raw: unknown, read: (x: object) => T): T | null {
  try {
    return raw && typeof raw === 'object' ? read(raw) : null;
  } catch {
    return null;
  }
}
export function CheckinsLive({
  ws,
  raw,
  start,
}: {
  ws: string;
  raw: unknown;
  start: ComponentProps<typeof Checkins>['start'];
}) {
  const hand = useSummary(),
    [port] = useState(() => liveCheckins(ws, hand)),
    [first] = useState<Page | null>(() =>
      firstOf(raw, (x) =>
        pageOf([x as Record<string, unknown>], start.mine, start.find.trim()),
      ),
    ),
    /* The same moment on both sides of the first drawing; then the clock goes on. */
    [now, setNow] = useState(() => first?.at ?? 0);
  useEffect(() => {
    const tick = () => setNow((n) => Math.max(n, serverNow()));
    const id = setInterval(tick, 20_000);
    if (!first) queueMicrotask(tick);
    return () => clearInterval(id);
  }, [first]);
  return (
    <Clock value={now}>
      <Checkins
        port={port}
        first={first}
        start={start}
        file={(client) => tpClientHref(client, ws, false, 'checkins')}
        today={(id) =>
          `${tpHref('today', ws)}&item=${encodeURIComponent(`checkin:${id}`)}&at=back`
        }
      />
    </Clock>
  );
}
