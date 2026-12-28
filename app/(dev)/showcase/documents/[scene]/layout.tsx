import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** Plan books inside The Year and The Deck, on made-up data. 404 unless LIFTER_SHOWCASE=1. */
export default async function DocumentsLayout({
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
      <DeckFixtures kind="demo" base={`/showcase/documents/${scene}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
