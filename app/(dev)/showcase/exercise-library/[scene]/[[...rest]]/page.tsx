import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { FixturePage } from '../../../../../../components/po/deck-showcase/DeckFixtures';
import { Sample } from '../../../../../../components/exercise-library/xlb-sample/Sample';
import type { Scene } from '../../../../../../components/exercise-library/xlb-sample/scenes';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';

export default async function Page({
  params,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
}) {
  const { scene, rest = [] } = await params;
  if (!rest.length)
    redirect(`/showcase/exercise-library/${scene}/exercise-library`);
  if (rest[0] !== 'exercise-library')
    return <FixturePage title="Another page of the Deck" />;
  // The owner's private records are read here and only when the showcase is open: no browser file holds them.
  const [{ default: seed }, { default: observed }] = await Promise.all([
    import('../../../../../../lib/exercise-catalog/private/seed.json'),
    import('../../../../../../lib/exercise-catalog/private/seen.json'),
  ]);
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <Sample
      scene={scene as Scene}
      locale={locale}
      seed={seed as never}
      observed={observed as never}
    />
  );
}
