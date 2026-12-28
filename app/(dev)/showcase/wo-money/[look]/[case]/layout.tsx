import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { SampleMoney } from '../../../../../../components/money/showcase/SampleMoney';
import {
  LOOKS,
  SAMPLE_CASES,
  type Look,
  type SampleCase,
} from '../../../../../../components/money/showcase/cases';
import { isShowcaseEnabled } from '../../../../../../lib/design/showcase';
import '../../../../../../components/ds/ds.css';
import '../../../../../../components/po/shell/po-shell.css';

/** The Workspace Owner's Money on invented payments. 404 unless LIFTER_SHOWCASE=1; nothing here reaches a server. */
export default async function WoMoneyShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ look: string; case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { look, case: kind } = await params;
  if (
    !(LOOKS as readonly string[]).includes(look) ||
    !(SAMPLE_CASES as readonly string[]).includes(kind)
  )
    notFound();
  return (
    <Suspense fallback={null}>
      <SampleMoney
        key={`${look}-${kind}`}
        look={look as Look}
        kind={kind as SampleCase}
      >
        {children}
      </SampleMoney>
    </Suspense>
  );
}
