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

/** The frame of a workspace owner on invented data. `<case>-card` keeps the approved card on the phone. */
export default async function OwnerFrameLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const asked = (await params).case;
  const card = asked.endsWith('-card');
  const kind = asked.replace(/-(card|stripe)$/, '');
  if (!(OWNER_CASES as readonly string[]).includes(kind)) notFound();
  return (
    <Suspense fallback={null}>
      <OwnerFixtures
        kind={kind as OwnerCase}
        card={card}
        base={`/showcase/wo-frame/${asked}`}
      >
        {children}
      </OwnerFixtures>
    </Suspense>
  );
}
