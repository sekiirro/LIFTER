'use client';

/** The shared upgrade (W02-D-money, CONTRACT.md) over this client. It reads its own prices; here it only opens and closes. */
import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { useFile } from './kit';

const Window = dynamic(
  () => import('../../money/UpgradeWindow').then((m) => m.UpgradeWindow),
  { ssr: false },
);
export function useUpgrade() {
  const [sub, setSub] = useState<string | null>(null);
  return {
    /** The subscription it was opened for. It stays that one while the window is open, whatever the page reads meanwhile. */
    sub,
    start: useCallback((id: string) => setSub(id), []),
    end: useCallback(() => setSub(null), []),
  };
}
export function Upgrade({
  sub,
  end,
  platform,
}: {
  sub: string | null;
  end: () => void;
  platform: boolean;
}) {
  const { c, look } = useFile();
  if (!sub) return null;
  return (
    <Window
      who={c.me}
      ws={c.ws}
      sub={sub}
      today={c.today}
      platform={platform}
      open
      /* The receipt still stands while the file is read again behind it. */
      onDone={() => void look()}
      onClose={(changed: boolean) => {
        end();
        if (changed) void look();
      }}
    />
  );
}
