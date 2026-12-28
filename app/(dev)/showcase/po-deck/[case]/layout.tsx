import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import {
  DECK_CASES,
  type DeckCase,
} from '../../../../../components/po/deck-showcase/cases';
import { DeckFixtures } from '../../../../../components/po/deck-showcase/DeckFixtures';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';
import '../../../../../components/po/overview/command-center.css';

/** The integrated Platform Owner shell under synthetic stress. 404 unless LIFTER_SHOWCASE=1. */
export default async function PoDeckFixturesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const kind = (await params).case;
  if (!(DECK_CASES as readonly string[]).includes(kind)) notFound();
  return (
    <Suspense fallback={null}>
      <DeckFixtures kind={kind as DeckCase}>{children}</DeckFixtures>
    </Suspense>
  );
}
