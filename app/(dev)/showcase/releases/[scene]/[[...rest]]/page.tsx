import { notFound } from 'next/navigation';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  SCENES,
  type Scene,
} from '../../../../../../components/po/releases-desk/samples';
import { ReleasesShowcase } from '../../../../../../components/po/releases-desk/Showcase';

export const dynamic = 'force-dynamic';

/** /showcase/releases/{scene}/studio/releases */
export default async function ReleasesPrototype({
  params,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
}) {
  const { scene, rest = [] } = await params;
  if (!(SCENES as readonly string[]).includes(scene)) notFound();
  const { key } = placeFrom(
    `/${(rest.length ? rest : ['studio', 'releases']).join('/')}`,
    new URLSearchParams(),
  );
  if (key !== 'releases') return <FixturePage title={pageLabel(key, 'en')} />;
  return <ReleasesShowcase scene={scene as Scene} />;
}
