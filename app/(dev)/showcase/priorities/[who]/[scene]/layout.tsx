import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  STATES,
  type LabState,
} from '../../../../../../components/po/priorities/showcase/samples';
import { PrioritiesLab } from '../../../../../../components/po/priorities/showcase/PoLab';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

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
  if (who !== 'po' || !(STATES as readonly string[]).includes(scene))
    notFound();
  return (
    <Suspense fallback={null}>
      <PrioritiesLab direction="line" state={scene as LabState}>
        {children}
      </PrioritiesLab>
    </Suspense>
  );
}
