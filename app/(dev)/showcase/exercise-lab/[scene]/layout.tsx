import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';
import '../../../../../components/workout-lab/lab.css';

/** Exercise Lab inside The Deck, on sample data. 404 unless LIFTER_SHOWCASE=1. */
export default async function ExerciseLabLayout({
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
      <DeckFixtures kind="demo" base={`/showcase/exercise-lab/${scene}`}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
