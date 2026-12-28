import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { StudioFacts, StudioReplies } from './wire';

/** Everything the studio opens with. The database decides who may read it. */
export async function readStudio(
  client: SupabaseClient,
  workspaceId: string,
): Promise<StudioFacts | null> {
  const { data, error } = await client.rpc('read_forms_studio', {
    p_workspace_id: workspaceId,
  });
  const facts = data as ({ status?: string } & StudioFacts) | null;
  if (error || facts?.status !== 'ok' || !Array.isArray(facts.forms))
    return null;
  const { today, firstFormId, forms, clients, checkins, checkinHeldBy } = facts;
  return {
    today,
    firstFormId: firstFormId ?? null,
    forms,
    clients,
    checkins,
    checkinHeldBy: checkinHeldBy ?? null,
    automatic: facts.automatic === true,
    automaticWeekly: facts.automaticWeekly === true,
  };
}

/** Without a form: what is new to this person. With one: what everybody answered lately. */
export async function readReplies(
  client: SupabaseClient,
  workspaceId: string,
  formId: string | null,
): Promise<StudioReplies | null> {
  const { data, error } = await client.rpc('read_form_replies', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
  });
  const answer = data as ({ status?: string } & StudioReplies) | null;
  if (error || answer?.status !== 'ok' || !Array.isArray(answer.replies))
    return null;
  return { replies: answer.replies, versions: answer.versions ?? [] };
}
