import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  OWNER_CASES,
  type OwnerCase,
} from '../../../../../../components/po/deck-showcase/ownerCases';
import { OwnerFixtures } from '../../../../../../components/po/deck-showcase/OwnerFixtures';
import { SCENES } from '../../../../../../components/po/priorities/showcase/ownerSamples';
import {
  STATES,
  type LabState,
} from '../../../../../../components/po/priorities/showcase/samples';
import { PrioritiesLab } from '../../../../../../components/po/priorities/showcase/PoLab';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

const has = (list: readonly string[], x: string) => list.includes(x);

/** Priorities of both owners on invented data. 404 unless LIFTER_SHOWCASE=1; nothing here reaches a server. */
export default async function PrioritiesShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ who: string; scene: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { who, scene } = await params;
  if (
    who === 'po'
      ? !has(STATES, scene)
      : !has(OWNER_CASES, who) || !has(SCENES, scene)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      {who === 'po' ? (
        <PrioritiesLab direction="line" state={scene as LabState}>
          {children}
        </PrioritiesLab>
      ) : (
        <OwnerFixtures
          kind={who as OwnerCase}
          quiet={scene === 'quiet'}
          base={`/showcase/priorities/${who}/${scene}`}
        >
          {children}
        </OwnerFixtures>
      )}
    </Suspense>
  );
}
