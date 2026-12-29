import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StoredClient, StudioFacts, StudioReplies } from './wire';

/** Everything the studio opens with, except the list of clients. The database decides who may read it. */
export async function readStudio(
  client: SupabaseClient,
  workspaceId: string,
): Promise<StudioFacts | null> {
  const { data, error } = await client.rpc('read_forms_studio', {
    p_workspace_id: workspaceId,
    p_clients: false,
  });
  const facts = data as ({ status?: string } & StudioFacts) | null;
  if (error || facts?.status !== 'ok' || !Array.isArray(facts.forms))
    return null;
  const { today, firstFormId, forms, checkins, checkinHeldBy } = facts;
  return {
    today,
    firstFormId: firstFormId ?? null,
    forms,
    checkins,
    checkinHeldBy: checkinHeldBy ?? null,
    automatic: facts.automatic === true,
    automaticWeekly: facts.automaticWeekly === true,
  };
}

/** Everybody the sending rules are counted on. It grows with the gym, so the page never waits for it. */
export async function readClients(
  client: SupabaseClient,
  workspaceId: string,
): Promise<StoredClient[] | null> {
  const { data, error } = await client.rpc('read_forms_studio_clients', {
    p_workspace_id: workspaceId,
  });
  const answer = data as { status?: string; clients?: StoredClient[] } | null;
  return !error && answer?.status === 'ok' && Array.isArray(answer.clients)
    ? answer.clients
    : null;
}

/**
 * Without a form: what is new to this person. With one: a page of its clients, or one client's own story. Every answer
 * that comes along is written down as looked at, so a screen that does not show answers asks with `answers: false`.
 */
export async function readReplies(
  client: SupabaseClient,
  workspaceId: string,
  formId: string | null,
  at: { clientId?: string | null; from?: number; answers?: boolean } = {},
): Promise<StudioReplies | null> {
  const { data, error } = await client.rpc('read_form_replies', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_client_id: at.clientId ?? null,
    p_offset: at.from ?? 0,
    p_answers: at.answers ?? true,
  });
  const answer = data as ({ status?: string } & StudioReplies) | null;
  if (error || answer?.status !== 'ok' || !Array.isArray(answer.replies))
    return null;
  return {
    ...(at.answers === false ? { bare: true as const } : {}),
    replies: answer.replies,
    versions: answer.versions ?? [],
    people: answer.people ?? {},
    ...(answer.fresh && !at.clientId ? { fresh: answer.fresh } : {}),
    ...(answer.tally ? { tally: answer.tally, next: answer.next ?? null } : {}),
  };
}
