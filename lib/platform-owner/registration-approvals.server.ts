import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  aboutFrom,
  pageFrom,
  roomFrom,
  stateOf,
  storyFrom,
  type About,
  type Detail,
  type Query,
  type Reading,
  type Room,
} from './registration-approvals';

async function ask(name: string, args: Record<string, unknown>) {
  try {
    const actor = await getActor();
    if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc(name, args);
    return error ? null : (data as unknown);
  } catch {
    return null;
  }
}

/** null: it could not be read. Never rejects, so a page may stream it. `find` shows the list one person is in. */
export async function readRegistrations(
  workspaceId: string,
  query: Query,
  find: string | null = null,
): Promise<Reading | null> {
  const data = await ask('registration_approval_page', {
    p_workspace_id: workspaceId,
    p_status: stateOf(query.tab),
    p_search: query.q || null,
    p_package: query.pkg || null,
    p_currency: query.currency || null,
    p_sort: query.sort,
    p_page: query.page,
    p_find: find,
  });
  return data ? pageFrom(data, Date.now()) : null;
}

export async function readRegistration(
  workspaceId: string,
  clientId: string,
): Promise<Detail | null> {
  const data = await ask('registration_approval_story', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  return data ? storyFrom(data) : null;
}

/** 'missing': there is no such registration here. null: it could not be read, which is not the same. */
export async function readReview(
  workspaceId: string,
  clientId: string,
): Promise<Detail | 'missing' | null> {
  const data = await ask('registration_approval_story', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  const status = (data as { status?: unknown } | null)?.status;
  return status === 'not_found' || status === 'not_permitted'
    ? 'missing'
    : data
      ? storyFrom(data)
      : null;
}

export async function readReviewAbout(
  workspaceId: string,
  clientId: string,
): Promise<About | null> {
  const data = await ask('registration_review_context', {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  return data ? aboutFrom(data) : null;
}

export async function readClientRoom(
  workspaceId: string,
): Promise<Room | null> {
  const data = await ask('workspace_client_room', {
    p_workspace_id: workspaceId,
  });
  return data ? roomFrom(data) : null;
}
