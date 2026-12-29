'use client';

/** The studio while its address is still opening: the same page, waiting. */
import { useSearchParams } from 'next/navigation';
import { MasterIntakeOpening } from '../master/MasterIntake';
import { LiveStudio } from './LiveStudio';

export function OpeningStudio() {
  if (useSearchParams().get('tab') === 'master') return <MasterIntakeOpening />;
  // The Platform Owner is asked for a workspace first; there is no studio to wait for.
  return <LiveStudio workspaceId="" person="" role="wo" first={null} />;
}
