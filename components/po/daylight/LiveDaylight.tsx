'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useDeckContext } from '../deck/context';
import { Daylight } from './Daylight';
import { LIVE } from './live';
import type { Start } from './port';
import { DaylightStore, type View } from './store';
import './base.css';
import './daylight.css';

export function LiveDaylight({ start, view }: { start: Start; view: View }) {
  const router = useRouter();
  const refresh = useDeckContext()?.refresh;
  /* The shell lists the workspaces too, and says which are closed. */
  const onShell = useCallback(() => {
    void refresh?.(true);
    router.refresh();
  }, [refresh, router]);
  return (
    <DaylightStore port={LIVE} start={start} first={view} onShell={onShell}>
      <Daylight />
    </DaylightStore>
  );
}
export { Opening as OpeningDaylight } from './Daylight';
