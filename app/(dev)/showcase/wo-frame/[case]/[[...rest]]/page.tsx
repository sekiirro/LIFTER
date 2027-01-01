import { OwnerSamplePage } from '../../../../../../components/po/deck-showcase/OwnerSamplePage';
import { TileTest } from '../../../../../../components/po/deck-showcase/TileTest';

export default async function OwnerFramePage({
  params,
}: {
  params: Promise<{ case: string; rest?: string[] }>;
}) {
  const { case: kind, rest = [] } = await params;
  if (kind.startsWith('slow')) await new Promise((r) => setTimeout(r, 4000));
  /* T02-C-frame: test of the gym tile on a shared page, both frames (W01). */
  if (rest[0] === 'tile-test') return <TileTest />;
  return <OwnerSamplePage path={rest} />;
}
