import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { tpCase } from '../../../../../components/po/deck-showcase/tpCases';
import { TrainerFixtures } from '../../../../../components/po/deck-showcase/TrainerFixtures';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';
import '../../../../../components/shell/page-content.css';

/** The frame of a coach on invented data (T02-C-frame). `-today` at the end: Priorities gone into Today. */
export default async function CoachFrameLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const raw = (await params).case;
  const found = tpCase(raw);
  if (!found) notFound();
  return (
    <Suspense fallback={null}>
      <TrainerFixtures
        kind={found.kind}
        stage={found.stage}
        base={`/showcase/tp-frame/${raw}`}
      >
        {children}
      </TrainerFixtures>
    </Suspense>
  );
}
