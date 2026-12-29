import { redirect } from 'next/navigation';
import { FixturePage } from '../../../../../../../components/po/deck-showcase/DeckFixtures';
import {
  AppearanceStage,
  OwnStage,
  SettingsStage,
} from '../../../../../../../components/po/settings/showcase/Sample';
import {
  isOwnScene,
  type Scene,
} from '../../../../../../../components/po/settings/showcase/scenes';

export const dynamic = 'force-dynamic';

/** /showcase/settings/po/{scene}/settings and …/workspaces/{id}?section=appearance */
export default async function SettingsSample({
  params,
}: {
  params: Promise<{ reader: string; scene: string; rest?: string[] }>;
}) {
  const { reader, scene, rest = [] } = await params;
  if (!rest.length) redirect(`/showcase/settings/${reader}/${scene}/settings`);
  if (reader === 'wo' && isOwnScene(scene) && rest[0] === 'settings')
    return <OwnStage scene={scene} />;
  if (rest[0] === 'settings') return <SettingsStage scene={scene as Scene} />;
  if (rest[0] === 'workspaces' && rest[1])
    return (
      <AppearanceStage key={rest[1]} scene={scene as Scene} ws={rest[1]} />
    );
  return <FixturePage title={rest.join('/')} />;
}
