'use client';

import { createContext, useContext, type ReactNode } from 'react';

const WorkspaceIdContext = createContext<string | null>(null);

export function WorkspaceThemeAssets({
  workspaceId,
  children,
}: {
  workspaceId: string | null;
  children: ReactNode;
}) {
  return (
    <WorkspaceIdContext.Provider value={workspaceId}>
      {children}
    </WorkspaceIdContext.Provider>
  );
}

export function useWorkspaceThemeAsset(slot: string): string | null {
  const workspaceId = useContext(WorkspaceIdContext);
  return workspaceId
    ? `/api/workspace-theme/asset?workspace=${encodeURIComponent(workspaceId)}&slot=${encodeURIComponent(slot)}`
    : null;
}
