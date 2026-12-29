'use client';

/** The gym owner's Packages on invented offers, inside the approved frame. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../../../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../../../po/deck/context';
import { SampleLinks } from '../../../po/links/showcase/SampleLinks';
import { Chooser } from '../Chooser';
import { Gets } from '../Gets';
import { Empty, Head, Share } from '../parts';
import { later, shelfFor, type Case } from '../sample';
import { useOfferKeys } from '../keys';
import type { Offer } from '../model';
import { useShelf } from '../shelf';
import { Stage } from '../Stage';
import { wordsFor } from '../words';
import '../offers.css';

export type Look = 'talk' | 'stem';

export function SampleOffers({
  look,
  kind,
  children,
}: {
  look: Look;
  kind: Case;
  children: ReactNode;
}) {
  return (
    <OwnerFixtures
      kind={kind === 'twin' ? 'twin' : 'orange'}
      base={`/showcase/wo-offers/${look}/${kind}`}
    >
      <Place look={look} kind={kind}>
        {children}
      </Place>
    </OwnerFixtures>
  );
}
function Place({
  look,
  kind,
  children,
}: {
  look: Look;
  kind: Case;
  children: ReactNode;
}) {
  const path = usePathname();
  const q = useSearchParams();
  const ws = useDeckContext()?.ws?.id;
  if (/\/registration-links$/.test(path))
    return (
      <SampleLinks
        key={ws}
        scene="full"
        start={q.get('package') ?? undefined}
      />
    );
  return /\/packages$/.test(path) ? (
    <Page key={`${ws}${look}${kind}`} look={look} kind={kind} />
  ) : (
    children
  );
}
function Page({ look, kind }: { look: Look; kind: Case }) {
  const deck = useDeckContext()!;
  const router = useRouter();
  const [shelf, setShelf] = useState(() => shelfFor(kind));
  useEffect(() => {
    if (kind !== 'moves') return;
    const id = setTimeout(() => setShelf(later), 6000);
    return () => clearTimeout(id);
  }, [kind]);
  const q = useSearchParams();
  const [kept] = useState(() => ({
    link: q.get('link') ?? undefined,
    with: q.get('with') ?? undefined,
    at: q.get('at') ?? undefined,
  }));
  const desk = useShelf(shelf, kept);
  const l = deck.locale;
  const t = wordsFor(l);
  /* The link is made over this page: the call goes on where it was. */
  const [asked, setAsked] = useState<string | null>(null);
  const link = (o: Offer) => setAsked(o.id);
  useOfferKeys(desk, t, link);
  if (!desk.a)
    return (
      <main className="of">
        <Head desk={desk} t={t} />
        <Empty l={l} />
      </main>
    );
  return (
    <>
      <main className="of">
        <Head desk={desk} t={t}>
          <Share desk={desk} l={l} />
        </Head>
        <Stage desk={desk} l={l} onLink={link} />
        <div className="of-below">
          <Chooser desk={desk} l={l} />
          <Gets desk={desk} l={l} look={look === 'stem' ? 'stem' : 'meet'} />
        </div>
      </main>
      {asked ? (
        <SampleLinks
          scene="full"
          offers={desk.offers.map((o) => ({
            versionId: o.id,
            nameEn: o.name,
            nameAr: o.name,
            market: o.market,
            tier: {
              ar: shelf.levels[o.level],
              en: shelf.levels[o.level],
            },
            tierRank: o.level,
            durationDays: o.days,
            durationMonths: o.months,
            priceMinor: String(o.minor),
            currency: o.currency,
            commissionBp: o.bp,
            lastDay: o.season?.last ?? null,
          }))}
          start={asked}
          over={{
            done: () => setAsked(null),
            stuck: () =>
              router.push(
                `/showcase/wo-offers/${look}/${kind}/registration-links?workspace=${deck.ws?.id}`,
              ),
          }}
        />
      ) : null}
    </>
  );
}
