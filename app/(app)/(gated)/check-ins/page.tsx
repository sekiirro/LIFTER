import { redirect } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';

async function redirectWithWorkspace(
  searchParams: Promise<{ workspace?: string | string[] }>,
): Promise<never> {
  const actor = await requireActor();
  const sp = await searchParams;
  const raw = Array.isArray(sp?.workspace) ? sp.workspace[0] : sp?.workspace;
  const workspace =
    typeof raw === 'string' &&
    raw.length > 0 &&
    (actor.role === 'platform_owner' || actor.activeWorkspaceIds.includes(raw))
      ? raw
      : undefined;
  const params = new URLSearchParams({ tab: 'rules' });
  if (workspace) params.set('workspace', workspace);
  redirect(`/forms?${params.toString()}`);
}

/** S87-PO-11 C4: check-in sending rules live in Forms. Preserve validated workspace across the redirect (SOL-02 / AR-P14W-3). */
export default function LegacyCheckinsRedirect(props?: {
  searchParams?: Promise<{ workspace?: string | string[] }>;
}): never | Promise<never> {
  if (props?.searchParams) {
    return redirectWithWorkspace(props.searchParams);
  }
  redirect('/forms?tab=rules');
}
