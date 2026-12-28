import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { SampleBoard } from '../../../../../components/po/leaderboard/sample/SampleBoard';
import '../../../../../components/po/shell/po-shell.css';
import {
  STATES,
  type SampleState,
} from '../../../../../components/po/leaderboard/sample/data';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';

/** The Platform Owner's leaderboard on made-up records. 404 unless LIFTER_SHOWCASE=1; nothing here reaches a server. */
export default async function PoLeaderboardShowcase({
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
      <SampleBoard key={state} state={state as SampleState}>
        {children}
      </SampleBoard>
    </Suspense>
  );
}
