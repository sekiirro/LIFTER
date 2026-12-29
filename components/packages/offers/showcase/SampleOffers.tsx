'use client';

/** The gym owner's Packages on invented offers, inside the approved frame. Nothing reaches a server. */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { OwnerFixtures } from '../../../po/deck-showcase/OwnerFixtures';
import { useDeckContext } from '../../../po/deck/context';
import { SampleLinks } from '../../../po/links/showcase/SampleLinks';
import { OffersPage } from '../OffersPage';
import { later, shelfFor, type Case } from '../sample';

export type Look = 'talk';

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
  return (
    <OffersPage
      shelf={shelf}
      kept={kept}
      l={deck.locale}
      maker={(id, offers, done) => (
        <SampleLinks
          scene="full"
          offers={offers.map((o) => ({
            versionId: o.id,
            nameEn: o.name,
            nameAr: o.name,
            market: o.market,
            tier: { ar: shelf.levels[o.level], en: shelf.levels[o.level] },
            tierRank: o.level,
            durationDays: o.days,
            durationMonths: o.months,
            priceMinor: String(o.minor),
            currency: o.currency,
            commissionBp: o.bp,
            lastDay: o.season?.last ?? null,
          }))}
          start={id}
          over={{
            done,
            stuck: () =>
              router.push(
                `/showcase/wo-offers/${look}/${kind}/registration-links?workspace=${deck.ws?.id}`,
              ),
          }}
        />
      )}
    />
  );
}
