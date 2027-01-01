import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Sample } from '../../../../../../components/po/clients/showcase/Sample';
import {
  isReader,
  isScene,
} from '../../../../../../components/po/clients/showcase/scenes';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

/** The Clients list and file on invented people, for both owners and a coach. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ reader: string; scene: string }>;
}) {
  const { reader, scene } = await params;
  if (!isShowcaseEnabled(process.env) || !isReader(reader) || !isScene(scene))
    notFound();
  return (
    <Suspense fallback={null}>
      <Sample key={`${reader}/${scene}`} reader={reader} scene={scene}>
        {children}
      </Sample>
    </Suspense>
  );
}
