'use server';

import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import { isUuid } from '../../../lib/client-notes/validation';
import type { SaveAnswer } from '../../../lib/forms-studio/saver';
import {
  readClients,
  readReplies,
  readStudio,
} from '../../../lib/forms-studio/studio.server';
import type {
  Definition,
  StoredClient,
  StoredRule,
  StudioFacts,
  StudioReplies,
} from '../../../lib/forms-studio/wire';
import { createSessionClient } from '../../../lib/supabase/server';
import { formsRemoveDelivery, formsStaffRetire } from './actions';

/*
 * What Forms Studio asks of the server. Every call names its workspace and is checked twice: here against the signed-in
 * person, and again by the database function it ends in, which owns the rule.
 */
async function author(workspaceId: unknown) {
  if (!isUuid(workspaceId)) return null;
  const actor = await getActor();
  if (
    !actor ||
    !authorize(actor, 'author_forms', workspaceId) ||
    !authorize(actor, 'assign_intake_form', workspaceId)
  )
    return null;
  return createSessionClient();
}
const statusOf = (data: unknown): string | undefined =>
  (data as { status?: string } | null)?.status;
const version = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

export async function studioRead(
  workspaceId: string,
): Promise<StudioFacts | null> {
  const client = await author(workspaceId);
  return client ? readStudio(client, workspaceId) : null;
}

export async function studioClients(
  workspaceId: string,
): Promise<StoredClient[] | null> {
  const client = await author(workspaceId);
  return client ? readClients(client, workspaceId) : null;
}

export async function studioReplies(
  workspaceId: string,
  formId: string | null,
  at: { clientId?: string | null; from?: number; answers?: boolean } = {},
): Promise<StudioReplies | null> {
  const { clientId = null, from = 0, answers = true } = at ?? {};
  if (
    (formId !== null && !isUuid(formId)) ||
    (clientId !== null && (formId === null || !isUuid(clientId))) ||
    !Number.isSafeInteger(from) ||
    from < 0 ||
    typeof answers !== 'boolean'
  )
    return null;
  const client = await author(workspaceId);
  return client
    ? readReplies(client, workspaceId, formId, {
        clientId,
        from,
        // Without a form nobody opened anything: names and days, never what was written.
        answers: answers && formId !== null,
      })
    : null;
}

export async function studioSave(
  workspaceId: string,
  formId: string,
  revision: number,
  definition: Required<Definition>,
  requestId: string,
): Promise<SaveAnswer> {
  if (
    !isUuid(formId) ||
    !isUuid(requestId) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !definition ||
    typeof definition !== 'object'
  )
    return { status: 'invalid' };
  const client = await author(workspaceId);
  if (!client) return { status: 'forbidden' };
  const { title, sections, questions, deadlineDays } = definition;
  // The row needs a name even while the form has none; people only ever see the title.
  const name = (title?.en?.trim() || title?.ar?.trim() || 'New form').slice(
    0,
    160,
  );
  const { data, error } = await client.rpc('save_workspace_form_draft', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_expected_revision: revision,
    p_definition: { title, sections, questions, deadlineDays },
    p_request_id: requestId,
    p_name: name,
  });
  if (error) throw new Error('forms_save_unavailable');
  const answer = data as { status?: string; revision?: number } | null;
  if (answer?.status === 'ok' && version(answer.revision))
    return { status: 'ok', revision: answer.revision };
  if (answer?.status === 'conflict') return { status: 'conflict' };
  if (answer?.status === 'missing') return { status: 'missing' };
  if (answer === null || answer.status === 'forbidden')
    return { status: 'forbidden' };
  return { status: 'invalid' };
}

/** `move` false keeps sending the version before this one. `sends` is the version sent from here on, if any. */
export async function studioPublish(
  workspaceId: string,
  formId: string,
  requestId: string,
  move: boolean,
): Promise<
  | { status: 'ok'; revision: number; sends: number | null }
  | { status: 'refused' }
> {
  if (!isUuid(formId) || !isUuid(requestId)) return { status: 'refused' };
  const client = await author(workspaceId);
  if (!client) return { status: 'refused' };
  const { data, error } = await client.rpc('publish_form_and_send', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_request_id: requestId,
    p_move_sending: move !== false,
  });
  if (error) throw new Error('forms_publish_unavailable');
  const answer = data as {
    status?: string;
    revision?: number;
    sends?: number | null;
  } | null;
  return answer?.status === 'ok' && version(answer.revision)
    ? {
        status: 'ok',
        revision: answer.revision,
        sends: version(answer.sends) ? answer.sends : null,
      }
    : { status: 'refused' };
}

/** Who gets a form and when. `live` is the published version to send; without one the rule waits for publishing. */
export async function studioSending(
  workspaceId: string,
  formId: string,
  live: number | null,
  draftRevision: number,
  rule: StoredRule & { paused: boolean },
): Promise<boolean> {
  if (
    !isUuid(formId) ||
    (live !== null && !version(live)) ||
    !rule ||
    !Array.isArray(rule.clientIds) ||
    !rule.clientIds.every(isUuid)
  )
    return false;
  const client = await author(workspaceId);
  if (!client) return false;
  const shared = {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_audience_kind: rule.audience,
    p_specific_client_ids: rule.clientIds,
    p_trigger_kind: rule.trigger,
    p_timing: rule.timing,
  };
  const { data, error } =
    live === null
      ? await client.rpc('configure_form_draft_sending_rule', {
          ...shared,
          p_draft_revision: draftRevision,
          p_stop_conditions: { frozen: true, inactive: true },
        })
      : await client.rpc('save_form_sending', {
          ...shared,
          p_version_number: live,
          p_paused: rule.paused === true,
        });
  return !error && statusOf(data) === 'configured';
}

/** A rule that sent something is kept, switched off, because it tells that history. One that never did is forgotten. */
export async function studioStopSending(
  workspaceId: string,
  formId: string,
): Promise<'kept' | 'forgotten' | null> {
  const answer = await formsRemoveDelivery(workspaceId, formId);
  if (answer === 'invalid' || answer === 'unavailable') return null;
  return answer === 'deactivated' ? 'kept' : 'forgotten';
}

/** The form every new client starts with. */
export async function studioFirstForm(
  workspaceId: string,
  formId: string,
  live: number,
): Promise<boolean> {
  if (!isUuid(formId) || !version(live)) return false;
  const client = await author(workspaceId);
  if (!client) return false;
  const { data, error } = await client.rpc('use_form_for_new_clients', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_version_number: live,
  });
  return !error && statusOf(data) === 'configured';
}

/** The weekly check-in. `insteadOf` is the form the coach saw in that place; if it is another one by now, nothing changes. */
export async function studioWeekly(
  workspaceId: string,
  formId: string,
  live: number,
  insteadOf: string | null,
): Promise<boolean> {
  if (
    !isUuid(formId) ||
    !version(live) ||
    (insteadOf !== null && !isUuid(insteadOf))
  )
    return false;
  const client = await author(workspaceId);
  if (!client) return false;
  const { data, error } = await client.rpc('replace_weekly_checkin_form', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_version_number: live,
    p_instead_of: insteadOf,
  });
  return !error && statusOf(data) === 'configured';
}

/** How many got it, and how many still have the same form open. */
export async function studioSendNow(
  workspaceId: string,
  formId: string,
  requestId: string,
): Promise<{ count: number; open: number } | null> {
  if (!isUuid(formId) || !isUuid(requestId)) return null;
  const client = await author(workspaceId);
  if (!client) return null;
  const { data, error } = await client.rpc('send_form_now', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_request_id: requestId,
  });
  const answer = data as {
    status?: string;
    count?: number;
    open?: number;
  } | null;
  // Not a refusal: nobody knows whether it went out. The page asks again under the same number.
  if (error) throw new Error('forms_send_unavailable');
  return answer?.status === 'sent'
    ? { count: answer.count ?? 0, open: answer.open ?? 0 }
    : null;
}

/** Nothing more is sent, then the form is put away. */
export async function studioArchive(
  workspaceId: string,
  formId: string,
  requestId: string,
): Promise<number | null> {
  if (!isUuid(requestId) || !(await studioStopSending(workspaceId, formId)))
    return null;
  const answer = await formsStaffRetire(workspaceId, formId, requestId);
  return answer.status === 'ok' ? answer.form.revision : null;
}

export async function studioRestore(
  workspaceId: string,
  formId: string,
  requestId: string,
): Promise<number | null> {
  if (!isUuid(formId) || !isUuid(requestId)) return null;
  const client = await author(workspaceId);
  if (!client) return null;
  const { data, error } = await client.rpc('restore_workspace_form', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_request_id: requestId,
  });
  const answer = data as { status?: string; revision?: number } | null;
  return !error && answer?.status === 'ok' && version(answer.revision)
    ? answer.revision
    : null;
}

/** A draft that was never published, gone for good. One that is already gone is gone. */
export async function studioDelete(
  workspaceId: string,
  formId: string,
  requestId: string,
): Promise<'gone' | 'kept' | 'failed'> {
  if (!isUuid(formId) || !isUuid(requestId)) return 'failed';
  const client = await author(workspaceId);
  if (!client) return 'failed';
  const { data, error } = await client.rpc('delete_form_draft', {
    p_workspace_id: workspaceId,
    p_form_id: formId,
    p_request_id: requestId,
  });
  if (error) return 'failed';
  const status = statusOf(data);
  if (status === 'ok' || status === 'missing') return 'gone';
  return status === 'published' || status === 'in_use' ? 'kept' : 'failed';
}

export async function studioMarkRead(
  workspaceId: string,
  replyIds: string[],
  read: boolean,
): Promise<boolean> {
  if (
    !Array.isArray(replyIds) ||
    replyIds.length === 0 ||
    replyIds.length > 500 ||
    !replyIds.every(isUuid)
  )
    return false;
  const client = await author(workspaceId);
  if (!client) return false;
  const { error } = await client.rpc('mark_form_replies_read', {
    p_workspace_id: workspaceId,
    p_assignment_ids: replyIds,
    p_read: read === true,
  });
  return !error;
}
