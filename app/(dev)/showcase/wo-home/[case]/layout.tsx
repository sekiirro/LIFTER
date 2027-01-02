import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  DAY_CASES,
  type DayCase,
} from '../../../../../components/home/day/samples';
import { SampleDay } from '../../../../../components/home/showcase/SampleDay';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import '../../../../../components/ds/ds.css';
import '../../../../../components/po/shell/po-shell.css';

/** The Workspace Owner's Home on invented people. 404 unless LIFTER_SHOWCASE=1; nothing here reaches a server. */
export default async function WoHomeShowcase({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ case: string }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const kind = (await params).case;
  if (!(DAY_CASES as readonly string[]).includes(kind)) notFound();
  return (
    <Suspense fallback={null}>
      <SampleDay key={kind} kind={kind as DayCase}>
        {children}
      </SampleDay>
    </Suspense>
  );
}
