import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { CASES, type Case } from '../../../../../components/wo/coaches/samples';
import { Sample } from '../../../../../components/wo/coaches/Sample';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** Team, Follow-ups and Leaderboard of a gym owner on invented people. 404 unless LIFTER_SHOWCASE=1. */
export default async function WoCoachesShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const { case: kind } = await params;
  if (!(CASES as readonly string[]).includes(kind)) notFound();
  return (
    <Suspense fallback={null}>
      <Sample key={kind} kind={kind as Case}>
        {children}
      </Sample>
    </Suspense>
  );
}
