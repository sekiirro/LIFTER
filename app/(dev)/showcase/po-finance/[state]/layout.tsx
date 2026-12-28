import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { SampleFinance } from '../../../../../components/po/finance/SampleFinance';
import {
  STATES,
  type SampleState,
} from '../../../../../components/po/finance/sample/money';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';

/**
 * Money, Payments and Salaries on sample records. 404 unless LIFTER_SHOWCASE=1.
 * It lives here and not in the page, so the drawing survives a walk from one page to the next.
 */
export default async function PoFinanceShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ state: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { state } = await params;
  if (!(STATES as readonly string[]).includes(state)) notFound();
  return (
    <Suspense fallback={null}>
      <SampleFinance key={state} state={state as SampleState}>
        {children}
      </SampleFinance>
    </Suspense>
  );
}
