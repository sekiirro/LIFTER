import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { SampleFile } from '../../../../../../../components/po/clients/showcase/SampleFile';
import { SampleList } from '../../../../../../../components/po/clients/showcase/SampleList';
import {
  DONE,
  isReader,
  isScene,
  settledIn,
} from '../../../../../../../components/po/clients/showcase/scenes';
import { readList, readSampleFile } from '../../../../../../../components/po/clients/showcase/read';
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
    done = settledIn((await cookies()).get(DONE)?.value);
  if (rest[0] !== 'clients') return null;
  await new Promise((r) => setTimeout(r, scene === 'slow' ? 2500 : 120));
  if (rest[1]) {
    const file = readSampleFile(reader, scene, rest[1], query, done);
    return file ? <SampleFile key={rest[1]} {...file} /> : notFound();
  }
  return <SampleList reader={reader} {...readList(reader, scene, query, done)} />;
}
