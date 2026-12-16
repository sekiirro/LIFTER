import { notFound, redirect } from 'next/navigation';
import { isUuid } from '../../../../../../lib/client-notes/validation';

/**
 * S92 P05: Progress is a section of the client record. The route keeps its URL; UUID validation and
 * workspace query preservation stay here, and authorization, workspace scoping and not-found are
 * enforced by the record page it forwards to (preserving coaching_work access per R5/S01/S02).
 */
export default async function StaffClientProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams?: Promise<{ workspace?: string | string[] }>;
}) {
  const { clientId } = await params;
  if (!isUuid(clientId)) notFound();
  const query = await searchParams;
  const rawWs = Array.isArray(query?.workspace)
    ? query.workspace[0]
    : query?.workspace;
  const ws =
    rawWs && isUuid(rawWs) ? `&workspace=${encodeURIComponent(rawWs)}` : '';
  redirect(`/clients/${clientId}?tab=progress${ws}`);
}
