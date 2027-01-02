'use client';

/** The page on the gym's own packages. They are read again while it is open, so a price that LIFTER changes is told, not quoted. */
import { useRouter, useSearchParams } from 'next/navigation';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readLinksAction } from '../../../app/(app)/po-registration-links';
import {
  ownerOffersFrom,
  type OwnerOffers,
} from '../../../lib/packages/owner-offers';
import type { LinksFirst } from '../../../lib/platform-owner/registration-links';
import { LiveLinks } from '../../po/links/LiveLinks';
import { useShellCopy } from '../../shell/wo/hooks';
import { listKey, type Locale, type Shelf } from './model';
import { OffersPage } from './OffersPage';
import { Empty, Head, Unread, Waiting } from './parts';
import { wordsFor } from './words';
import './offers.css';

const EVERY = 2 * 60_000;
const BACK = 30_000;
/** What the maker opens with (seats, today's links, messages) is read again when it is older than this. */
const FRESH = 60_000;

export function shelfOf(
  all: Extract<OwnerOffers, { status: 'ok' }>,
  l: Locale,
): Shelf {
  return {
    today: all.today,
    levels: {
      1: all.levels[1][l],
      2: all.levels[2][l],
      3: all.levels[3][l],
    },
    offers: all.offers.flatMap((o) =>
      /* Without a market it stands in no price list. A link for it can still be made on the links page. */
      o.market
        ? [
            {
              id: o.id,
              level: o.tier,
              /* In Latin letters in both languages, as in the form and the list (S85-PO-2). */
              name: o.en,
              market: o.market,
              currency: o.currency,
              days: o.days,
              months: o.months,
              minor: Number(o.minor),
              season: o.seasonal ? { last: o.last } : null,
              ar: o.gets_ar,
              en: o.gets_en,
              bp: o.bp,
            },
          ]
        : [],
    ),
  };
}

async function ask(ws: string): Promise<OwnerOffers | null> {
  try {
    const r = await fetch(`/api/owner-offers?workspace=${ws}`);
    return r.ok ? ownerOffersFrom(await r.json()) : null;
  } catch {
    return null;
  }
}

export function LiveOffers({
  ws,
  first,
  links,
}: {
  ws: string;
  /** Both are streamed by the page: what is on sale, and what the maker of a link opens with. */
  first: Promise<OwnerOffers | null>;
  links: Promise<LinksFirst | null>;
}) {
  const { locale: l } = useShellCopy();
  const router = useRouter();
  const q = useSearchParams();
  const t = wordsFor(l);
  const begun = use(first);
  const [all, setAll] = useState(begun);
  const [busy, setBusy] = useState(false);
  const shelf = useMemo(
    () => (all?.status === 'ok' ? shelfOf(all, l) : null),
    [all, l],
  );
  const [kept] = useState(() => {
    const group = q.get('package');
    const old =
      group && begun?.status === 'ok'
        ? begun.offers.find((o) => o.group === group)
        : undefined;
    return {
      link: q.get('link') ?? undefined,
      with: q.get('with') ?? undefined,
      at: q.get('at') ?? undefined,
      /* An address from before this page named a group of packages: its price list opens. */
      list: old?.market
        ? listKey({ market: old.market, currency: old.currency })
        : undefined,
    };
  });

  /* ------------------------------------------------------------ keeping up */
  const here = useRef(true);
  const last = useRef(0);
  const making = useRef(false);
  useEffect(() => {
    here.current = true;
    last.current = Date.now();
    return () => {
      here.current = false;
    };
  }, []);
  const again = useCallback(async () => {
    last.current = Date.now();
    const next = await ask(ws);
    /* A reading that fails in the background changes nothing on screen. */
    if (next && here.current) setAll(next);
  }, [ws]);
  const retry = async () => {
    setBusy(true);
    await again();
    if (here.current) setBusy(false);
  };
  useEffect(() => {
    const idle = () => document.visibilityState !== 'visible' || making.current;
    const back = () => {
      if (!idle() && Date.now() - last.current > BACK) void again();
    };
    const beat = window.setInterval(() => !idle() && void again(), EVERY);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [again]);

  /* ---------------------------------------------------------- making a link */
  const [opens, setOpens] = useState(links);
  const read = useRef(0);
  useEffect(() => {
    read.current = Date.now();
  }, []);
  const ready = () => {
    making.current = true;
    if (Date.now() - read.current < FRESH) return;
    read.current = Date.now();
    setOpens(readLinksAction(ws).catch(() => null));
  };

  if (!shelf)
    return (
      <main className="of">
        <Head t={t} />
        {all ? (
          <Empty l={l} off />
        ) : (
          <Unread l={l} busy={busy} onAgain={() => void retry()} />
        )}
      </main>
    );
  return (
    <OffersPage
      shelf={shelf}
      kept={kept}
      l={l}
      onAsk={ready}
      maker={(id, _offers, done) => (
        <LiveLinks
          ws={ws}
          first={opens}
          start={id}
          over={{
            done: () => {
              making.current = false;
              /* One link more was made, or a price turned out to be another one. */
              read.current = 0;
              done();
              void again();
            },
            stuck: () => router.push(`/registration-links?workspace=${ws}`),
          }}
        />
      )}
    />
  );
}
export function OpeningOffers() {
  const { locale } = useShellCopy();
  return <Waiting l={locale} />;
}
