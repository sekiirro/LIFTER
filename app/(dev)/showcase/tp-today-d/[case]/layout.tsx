import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { tpCase } from '../../../../../components/po/deck-showcase/tpCases';
import { TrainerFixtures } from '../../../../../components/po/deck-showcase/TrainerFixtures';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';
import '../../../../../components/shell/page-content.css';

/** Hybrid D in the coach's frame. The case is `<day>` or `<day>-<gym>`: busy, busy-green, huge-red … (T02-D-today). */
export default async function TodayDLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const raw = (await params).case;
  const gym = tpCase(raw.split('-')[1] ?? 'orange');
  if (!gym) notFound();
  return (
    <Suspense fallback={null}>
      <TrainerFixtures
        kind={gym.kind}
        stage="today"
        base={`/showcase/tp-today-d/${raw}`}
      >
        {children}
      </TrainerFixtures>
    </Suspense>
  );
}
