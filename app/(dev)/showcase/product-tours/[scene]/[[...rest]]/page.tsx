import { notFound } from 'next/navigation';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  SCENES,
  type Scene,
} from '../../../../../../components/po/tours-studio/fixtures';
import { ToursShowcase } from '../../../../../../components/po/tours-studio/Showcase';

export const dynamic = 'force-dynamic';

/** /showcase/product-tours/{scene}/studio/tours */
export default async function ProductToursPage({
  params,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
}) {
  const { scene, rest = [] } = await params;
  if (!(SCENES as readonly string[]).includes(scene)) notFound();
  const { key } = placeFrom(
    `/${(rest.length ? rest : ['studio', 'tours']).join('/')}`,
    new URLSearchParams(),
  );
  if (key !== 'tours') return <FixturePage title={pageLabel(key, 'en')} />;
  return <ToursShowcase scene={scene as Scene} />;
}
