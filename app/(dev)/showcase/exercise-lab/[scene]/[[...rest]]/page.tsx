import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { SCENES } from '../../../../../../components/workout-lab/client';
import { ExerciseLab } from '../../../../../../components/workout-lab/Lab';
import { SampleClients } from '../../../../../../components/workout-lab/SampleClients';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';

export const dynamic = 'force-dynamic';

/** /showcase/exercise-lab/{scene}/clients/omar?workspace=ws-nile. Nothing here is saved or sent. */
export default async function ExerciseLabPage({
  params,
}: {
  params: Promise<{ scene: string; rest?: string[] }>;
}) {
  const { scene, rest } = await params;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  if (!(SCENES as readonly string[]).includes(scene)) notFound();
  /* Where Back leads in the showcase: the sample clients, so leaving and coming back can be tried. */
  if (rest?.length === 1 && rest[0] === 'clients')
    return <SampleClients locale={locale} />;
  return (
    <main>
      <ExerciseLab
        key={`${scene}.${locale}`}
        scene={scene}
        locale={locale}
        home={`/showcase/exercise-lab/${scene}/clients?workspace=ws-nile`}
      />
    </main>
  );
}
