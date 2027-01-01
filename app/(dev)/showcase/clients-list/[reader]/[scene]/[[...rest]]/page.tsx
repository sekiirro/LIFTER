import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { SampleFile } from '../../../../../../../components/po/clients/showcase/SampleFile';
import { CoachBoardSample } from '../../../../../../../components/tp/board/Sample';
import { SampleList } from '../../../../../../../components/po/clients/showcase/SampleList';
import {
  DONE,
  isCoach,
  isReader,
  isScene,
  settledIn,
} from '../../../../../../../components/po/clients/showcase/scenes';
import {
  readList,
  readSampleFile,
} from '../../../../../../../components/po/clients/showcase/read';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../../lib/design/preferences';
import { phoneCountryOptions } from '../../../../../../../lib/client-accounts/phone';
import { isShowcaseEnabled } from '../../../../../../../lib/design/showcase';

type Query = Record<string, string | string[] | undefined>;

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ reader: string; scene: string; rest?: string[] }>;
  searchParams: Promise<Query>;
}) {
  const { reader, scene, rest = [] } = await params;
  if (!isShowcaseEnabled(process.env) || !isReader(reader) || !isScene(scene))
    notFound();
  const query = await searchParams,
    jar = await cookies(),
    done = settledIn(jar.get(DONE)?.value);
  if (rest[0] === 'workspace-leaderboard' && isCoach(reader))
    return (
      <CoachBoardSample
        kind={
          ({ empty: 'empty', refused: 'off', long: 'long' } as const)[
            scene as 'empty'
          ] ?? 'busy'
        }
        base={`/showcase/clients-list/${reader}/${scene}`}
        lost={scene === 'failed'}
        pace={scene === 'slow' ? 2500 : 140}
      />
    );
  if (rest[0] !== 'clients') return null;
  await new Promise((r) => setTimeout(r, scene === 'slow' ? 2500 : 120));
  if (rest[1]) {
    const file = readSampleFile(
      reader,
      scene,
      rest[1],
      query,
      done,
      parseLocale(jar.get(LOCALE_COOKIE)?.value) === 'ar',
    );
    return file ? <SampleFile key={rest[1]} {...file} /> : notFound();
  }
  return (
    <SampleList
      {...readList(reader, scene, query, done)}
      coach={isCoach(reader)}
      countries={phoneCountryOptions(
        parseLocale(jar.get(LOCALE_COOKIE)?.value),
      )}
    />
  );
}
