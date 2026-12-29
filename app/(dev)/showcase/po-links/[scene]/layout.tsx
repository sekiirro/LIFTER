import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';

/** Registration links on made-up records, inside the real shell. 404 unless LIFTER_SHOWCASE=1. */
export default async function PoLinksShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ scene: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { scene } = await params;
  return (
    <Suspense fallback={null}>
      <DeckFixtures kind="demo" base={`/showcase/po-links/${scene}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
