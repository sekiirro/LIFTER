import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { OwnerPrototype } from '../../../../../../components/po/approval-detail/OwnerPrototype';
import { isScene } from '../../../../../../components/po/approval-detail/sample';
import {
  OWNER_CASES,
  type OwnerCase,
} from '../../../../../../components/po/deck-showcase/ownerCases';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

/** Registration approvals of a gym owner, on made-up people. 404 unless LIFTER_SHOWCASE=1. */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ brand: string; scene: string }>;
}) {
  const { brand, scene } = await params;
  if (
    !isShowcaseEnabled(process.env) ||
    !isScene(scene) ||
    !(OWNER_CASES as readonly string[]).includes(brand)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      <OwnerPrototype
        key={`${brand}/${scene}`}
        kind={brand as OwnerCase}
        scene={scene}
      >
        {children}
      </OwnerPrototype>
    </Suspense>
  );
}
