'use client';

import { createContext, useContext, type ReactNode } from 'react';

const Pictures = createContext<{
  workspaceId: string | null;
  slots?: readonly string[];
}>({ workspaceId: null });

export function WorkspaceThemeAssets({
  workspaceId,
  slots,
  children,
}: {
  workspaceId: string | null;
  /** The pictures the workspace has of its own. Any other is LIFTER's and is not asked for. */
  slots?: readonly string[];
  children: ReactNode;
}) {
  return (
    <Pictures.Provider value={{ workspaceId, slots }}>
      {children}
    </Pictures.Provider>
  );
}

export function useWorkspaceThemeAsset(slot: string): string | null {
  const { workspaceId, slots } = useContext(Pictures);
  return workspaceId && (!slots || slots.includes(slot))
    ? `/api/workspace-theme/asset?workspace=${encodeURIComponent(workspaceId)}&slot=${encodeURIComponent(slot)}`
    : null;
}
