/**
 * D01-002: a client record belongs to exactly one workspace. When the shell's selected workspace
 * (`?workspace=`) is missing or disagrees with the client's own workspace, the route is re-issued
 * with the client's workspace so route content and shell context never disagree. The caller passes
 * the workspace id of an already authorized client context, so only workspaces the actor can reach
 * are ever written into the URL.
 */
export function clientRouteWorkspaceHref(
  pathname: string,
  query: Record<string, string | string[] | undefined> | undefined,
  clientWorkspaceId: string,
): string | null {
  const current = query?.workspace;
  if (typeof current === 'string' && current === clientWorkspaceId) return null;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (key === 'workspace' || key === '__state' || value === undefined)
      continue;
    for (const item of Array.isArray(value) ? value : [value])
      params.append(key, item);
  }
  params.set('workspace', clientWorkspaceId);
  return `${pathname}?${params.toString()}`;
}
