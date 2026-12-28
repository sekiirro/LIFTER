import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { SCENES } from '../../../../../components/exercise-library/xlb-sample/scenes';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';
import '../../../../../components/exercise-library/xlb/xlb.css';

/** The Exercise Library on the owner's seed, inside the approved Deck. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ scene: string }>;
}) {
  const { scene } = await params;
  if (
    !isShowcaseEnabled(process.env) ||
    !(SCENES as readonly string[]).includes(scene)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      <DeckFixtures kind="demo" base={`/showcase/exercise-library/${scene}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
