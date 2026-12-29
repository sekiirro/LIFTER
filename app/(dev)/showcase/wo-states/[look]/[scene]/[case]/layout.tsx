import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  LOOKS,
  SCENES,
  SampleStates,
  type Look,
  type Scene,
} from '../../../../../../../components/system-states/showcase/SampleStates';
import {
  OWNER_CASES,
  type OwnerCase,
} from '../../../../../../../components/po/deck-showcase/ownerCases';
import { isShowcaseEnabled } from '../../../../../../../lib/design/showcase';
import '../../../../../../../components/ds/ds.css';
import '../../../../../../../components/po/shell/po-shell.css';
import '../../../../../../../components/shell/page-content.css';

/** The moments when a page can't be shown, on invented gyms. 404 unless LIFTER_SHOWCASE=1. */
export default async function WoStatesShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ look: string; scene: string; case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { look, scene, case: kind } = await params;
  if (
    !(LOOKS as readonly string[]).includes(look) ||
    !(SCENES as readonly string[]).includes(scene) ||
    !(OWNER_CASES as readonly string[]).includes(kind)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      <SampleStates
        look={look as Look}
        scene={scene as Scene}
        kind={kind as OwnerCase}
      >
        {children}
      </SampleStates>
    </Suspense>
  );
}
