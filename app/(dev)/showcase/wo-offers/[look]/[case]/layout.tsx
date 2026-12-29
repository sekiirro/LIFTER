import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  SampleOffers,
  type Look,
} from '../../../../../../components/packages/offers/showcase/SampleOffers';
import {
  CASES,
  type Case,
} from '../../../../../../components/packages/offers/sample';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

/** The gym owner's Packages on invented offers. 404 unless LIFTER_SHOWCASE=1. */
export default async function WoOffersShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ look: string; case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { look, case: kind } = await params;
  if (
    !['surface', 'spoken', 'runs'].includes(look) ||
    !(CASES as readonly string[]).includes(kind)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      <SampleOffers key={look + kind} look={look as Look} kind={kind as Case}>
        {children}
      </SampleOffers>
    </Suspense>
  );
}
