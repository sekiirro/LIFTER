import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { DeckFixtures } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import { OwnFrame } from '../../../../../../components/po/settings/showcase/Sample';
import { isOwnScene } from '../../../../../../components/po/settings/showcase/scenes';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

const DECK = {
  live: 'demo',
  one: 'one',
  none: 'zero',
  many: 'fifty',
  worst: 'worst',
  slow: 'demo',
  listfails: 'demo',
  publishfails: 'demo',
} as const;

/** Settings and Appearance inside The Deck, on made-up data. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ reader: string; scene: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { reader, scene } = await params;
  if (reader === 'wo' && isOwnScene(scene))
    return (
      <Suspense fallback={null}>
        <OwnFrame scene={scene}>{children}</OwnFrame>
      </Suspense>
    );
  const base = `/showcase/settings/${reader}/${scene}`;
  if (reader !== 'po' || !Object.hasOwn(DECK, scene)) notFound();
  return (
    <Suspense fallback={null}>
      <DeckFixtures kind={DECK[scene as keyof typeof DECK]} base={base}>
        {children}
      </DeckFixtures>
    </Suspense>
  );
}
