import { OwnerSamplePage } from '../../../../../../../components/po/deck-showcase/OwnerSamplePage';
import { OwnerLine } from '../../../../../../../components/po/priorities/showcase/OwnerLine';
import type { Scene } from '../../../../../../../components/po/priorities/showcase/ownerSamples';
import { Record } from '../../../../../../../components/po/priorities/showcase/Record';
import { PoLine } from '../../../../../../../components/po/priorities/showcase/PoLine';

export default async function PrioritiesShowcasePage({
  params,
}: {
  params: Promise<{ who: string; scene: string; rest?: string[] }>;
}) {
  const { who, scene, rest = [] } = await params;
  if (who === 'po') return <PoLine />;
  return rest[0] === 'priority' ? (
    <OwnerLine
      scene={scene as Scene}
      base={`/showcase/priorities/${who}/${scene}`}
    />
  ) : rest.length > 1 ? (
    <Record id={rest.at(-1)!} />
  ) : (
    <OwnerSamplePage path={rest} />
  );
}
