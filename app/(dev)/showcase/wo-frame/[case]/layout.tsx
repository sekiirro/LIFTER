import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import {
  OWNER_CASES,
  type OwnerCase,
} from '../../../../../components/po/deck-showcase/ownerCases';
import { OwnerFixtures } from '../../../../../components/po/deck-showcase/OwnerFixtures';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** The frame of a workspace owner on invented data. */
export default async function OwnerFrameLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const kind = (await params).case;
  if (!(OWNER_CASES as readonly string[]).includes(kind)) notFound();
  return (
    <Suspense fallback={null}>
      <OwnerFixtures
        kind={kind as OwnerCase}
        base={`/showcase/wo-frame/${kind}`}
      >
        {children}
      </OwnerFixtures>
    </Suspense>
  );
}
