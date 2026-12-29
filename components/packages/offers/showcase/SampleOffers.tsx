'use client';

/** The gym owner's Packages on invented offers, inside the approved frame. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../../../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../../../po/deck/context';
import { SampleLinks } from '../../../po/links/showcase/SampleLinks';
import { Chooser } from '../Chooser';
import { Empty, Gets, Head, Share } from '../parts';
import { shelfFor, type Case } from '../sample';
import { useShelf } from '../shelf';
import { Stage, type Drawing } from '../Stage';
import { wordsFor } from '../words';
import '../offers.css';

export type Look = Drawing;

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
  const [shelf] = useState(() => shelfFor(kind));
  const desk = useShelf(shelf);
  const l = deck.locale;
  const t = wordsFor(l);
  if (!desk.a)
    return (
      <main className="of">
        <Head desk={desk} t={t} />
        <Empty l={l} />
      </main>
    );
  return (
    <main className="of">
      <Head desk={desk} t={t}>
        <Share desk={desk} l={l} />
      </Head>
      <Stage
        desk={desk}
        l={l}
        drawing={look}
        onLink={(o) =>
          router.push(
            `/showcase/wo-offers/${look}/${kind}/registration-links?workspace=${deck.ws?.id}&package=${o.id}`,
          )
        }
      />
      <div className="of-below">
        <Chooser desk={desk} l={l} />
        <Gets desk={desk} l={l} grouped={look === 'seam'} />
      </div>
    </main>
  );
}
