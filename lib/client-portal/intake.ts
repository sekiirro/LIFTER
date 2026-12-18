import 'server-only';
import { createSessionClient } from '../supabase/server';

/**
 * True when `assignmentId` is the client's pending (unsubmitted) intake, per
 * the existing read-only RPC `read_client_intake_destination`. Used only to
 * decide whether the P6-1 intro may follow a confirmed submission; any error
 * or other shape answers false (no intro — check-ins never get it).
 */
export async function isPendingIntakeAssignment(
  assignmentId: string,
): Promise<boolean> {
  try {
    const client = await createSessionClient();
    if (!client) return false;
    const { data, error } = await client.rpc('read_client_intake_destination');
    if (error || !data || typeof data !== 'object' || Array.isArray(data))
      return false;
    const row = data as { status?: unknown; assignment_id?: unknown };
    return row.status === 'ok' && row.assignment_id === assignmentId;
  } catch {
    return false;
  }
}

/** The client's pending (unsubmitted) intake assignment id, or null (same RPC). */
export async function readPendingIntakeAssignmentId(): Promise<string | null> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc('read_client_intake_destination');
    if (error || !data || typeof data !== 'object' || Array.isArray(data))
      return null;
    const row = data as { status?: unknown; assignment_id?: unknown };
    return row.status === 'ok' && typeof row.assignment_id === 'string'
      ? row.assignment_id
      : null;
  } catch {
    return null;
  }
}
