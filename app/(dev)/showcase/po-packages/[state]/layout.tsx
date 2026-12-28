import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { STATES } from '../../../../../components/po/packages/range/sample';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';

/** Packages on made-up records, inside the real shell. 404 unless LIFTER_SHOWCASE=1. */
export default async function PoPackagesShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ state: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { state } = await params;
  if (!(STATES as readonly string[]).includes(state)) notFound();
  return (
    <Suspense fallback={null}>
      <DeckFixtures kind="demo" base={`/showcase/po-packages/${state}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
