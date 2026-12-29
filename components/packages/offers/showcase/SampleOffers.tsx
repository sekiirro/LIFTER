'use client';

/** The gym owner's Packages on invented offers, inside the approved frame. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../../../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../../../po/deck/context';
import { SampleLinks } from '../../../po/links/showcase/SampleLinks';
import { Empty, Head } from '../parts';
import { Runs } from '../Runs';
import { shelfFor, type Case } from '../sample';
import { useShelf } from '../shelf';
import { Spoken } from '../Spoken';
import { Surface } from '../Surface';
import { wordsFor } from '../words';
import '../offers.css';

export const LOOKS = { surface: Surface, spoken: Spoken, runs: Runs } as const;
export type Look = keyof typeof LOOKS;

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
  const Drawn = LOOKS[look];
  if (!shelf.offers.length)
    return (
      <main className="of">
        <Head desk={desk} t={wordsFor(l)} />
        <Empty l={l} />
      </main>
    );
  return (
    <Drawn
      desk={desk}
      l={l}
      onLink={(o) =>
        router.push(
          `/showcase/wo-offers/${look}/${kind}/registration-links?workspace=${deck.ws?.id}&package=${o.id}`,
        )
      }
    />
  );
}
