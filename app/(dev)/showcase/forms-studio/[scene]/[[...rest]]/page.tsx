import { notFound } from 'next/navigation';
import { Stage } from '../../../../../../components/forms-studio/Stage';
import { SCENES } from '../../../../../../components/forms-studio/scenes';
import { ChooseWorkspace } from '../../../../../../components/po/deck/ChooseWorkspace';
import {
  pageLabel,
  placeFrom,
} from '../../../../../../components/po/deck/core';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';

export const dynamic = 'force-dynamic';

/** /showcase/forms-studio/{scene}/forms?workspace=ws-nile. Nothing here is saved or sent. */
export default async function FormsStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { scene, rest = [] } = await params;
  if (!(SCENES as readonly string[]).includes(scene)) notFound();
  const { workspace } = await searchParams;
  const { key, ws } = placeFrom(
    `/${(rest.length ? rest : ['forms']).join('/')}`,
    new URLSearchParams(typeof workspace === 'string' ? { workspace } : {}),
  );
  if (key !== 'forms') return <FixturePage title={pageLabel(key, 'en')} />;
  if (!ws) return <ChooseWorkspace page="forms" />;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
  }).format(new Date());
  return <Stage today={today} scene={scene} />;
}
