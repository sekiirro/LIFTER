import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Prototype } from '../../../../../components/po/approval-detail/Prototype';
import { isScene } from '../../../../../components/po/approval-detail/sample';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** One registration on its own page, on made-up people. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ scene: string }>;
}) {
  const { scene } = await params;
  if (!isShowcaseEnabled(process.env) || !isScene(scene)) notFound();
  return (
    <Suspense fallback={null}>
      <Prototype key={scene} scene={scene}>
        {children}
      </Prototype>
    </Suspense>
  );
}
