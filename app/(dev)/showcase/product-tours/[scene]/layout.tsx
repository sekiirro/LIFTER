import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** Product Tours inside The Deck, on made-up tours. 404 unless LIFTER_SHOWCASE=1. Nothing here is saved or sent. */
export default async function ProductToursLayout({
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
      <DeckFixtures kind="demo" base={`/showcase/product-tours/${scene}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
