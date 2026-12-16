import 'server-only';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import {
  CLIENT_NOTE_IDEMPOTENCY_KEY_MAX_LENGTH,
  isUuid,
  normalizeClientNoteBody,
} from './validation';

type Status = 'denied' | 'invalid_input' | 'not_found' | 'unavailable';
type Note = {
  id: string;
  workspace_id: string;
  client_id: string;
  author_user_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  pinned_at?: string | null;
  author_display_name?: string | null;
  author_deactivated?: boolean;
};
type NoteResult = { status: 'ok'; note: Note } | { status: Status };
type NoteCursor = { created_at: string; id: string };
type ReadResult =
  | {
      status: 'ok';
      notes: Note[];
      hasMore: boolean;
      nextCursor: NoteCursor | null;
    }
  | { status: Status };

const NOTES_PAGE_SIZE = 100;

function inputRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapDatabaseError(error: { code?: string } | null): Status {
  if (error?.code === '42501') return 'denied';
  if (error?.code === '22023') return 'invalid_input';
  if (error?.code === 'P0002') return 'not_found';
  return 'unavailable';
}

async function withAuthorLabels(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  workspaceId: string,
  notes: Note[],
): Promise<Note[]> {
  if (!notes.length) return notes;
  let namesByAuthor = new Map<
    string,
    { display_name: string | null; deactivated: boolean }
  >();
  try {
    const result = await client.rpc('get_client_note_author_names', {
      p_workspace_id: workspaceId,
      p_author_user_ids: [...new Set(notes.map((note) => note.author_user_id))],
    });
    const labels = (result.error ? [] : (result.data ?? [])) as {
      author_user_id: string;
      display_name: string | null;
      deactivated: boolean;
    }[];
    namesByAuthor = new Map(labels.map((row) => [row.author_user_id, row]));
  } catch {
    // The approved fallback remains usable when the optional name lookup fails.
  }
  return notes.map((note) => {
    const author = namesByAuthor.get(note.author_user_id);
    return {
      ...note,
      author_display_name: author?.display_name ?? null,
      author_deactivated: author?.deactivated ?? false,
    };
  });
}

async function workspaceContext(workspaceId: unknown) {
  if (!isUuid(workspaceId)) return { status: 'invalid_input' } as const;
  const actor = await getActor();
  if (!actor || !authorize(actor, 'coaching_work', workspaceId))
    return { status: 'denied' } as const;
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' } as const;
  return { status: 'ok', actor, client, workspaceId } as const;
}

export async function readClientNotes(input: unknown): Promise<ReadResult> {
  try {
    const data = inputRecord(input);
    if (!isUuid(data.clientId)) return { status: 'invalid_input' };
    const cursor = inputRecord(data.cursor);
    const cursorCreatedAt = cursor.created_at;
    if (
      data.cursor !== undefined &&
      (!isUuid(cursor.id) ||
        typeof cursorCreatedAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
          cursorCreatedAt,
        ) ||
        Number.isNaN(Date.parse(cursorCreatedAt)))
    )
      return { status: 'invalid_input' };
    const context = await workspaceContext(data.workspaceId);
    if (context.status !== 'ok') return context;
    let query = context.client
      .from('client_notes')
      .select(
        'id,workspace_id,client_id,author_user_id,body,created_at,edited_at,pinned_at',
      )
      .eq('workspace_id', context.workspaceId)
      .eq('client_id', data.clientId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
    if (data.cursor !== undefined) {
      const after: NoteCursor = {
        id: cursor.id as string,
        created_at: cursorCreatedAt as string,
      };
      query = query.or(
        `created_at.lt.${after.created_at},and(created_at.eq.${after.created_at},id.lt.${after.id})`,
      );
    }
    const result = await query.limit(NOTES_PAGE_SIZE + 1);
    if (result.error) return { status: 'unavailable' };
    const rows = (result.data ?? []) as Note[];
    const hasMore = rows.length > NOTES_PAGE_SIZE;
    const page = rows.slice(0, NOTES_PAGE_SIZE);
    const notes = await withAuthorLabels(
      context.client,
      context.workspaceId,
      page,
    );
    const last = notes.at(-1);
    return {
      status: 'ok',
      notes,
      hasMore,
      nextCursor: last ? { created_at: last.created_at, id: last.id } : null,
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function createClientNote(input: unknown): Promise<NoteResult> {
  try {
    const data = inputRecord(input);
    if (
      !isUuid(data.clientId) ||
      typeof data.idempotencyKey !== 'string' ||
      data.idempotencyKey.length === 0 ||
      data.idempotencyKey.length > CLIENT_NOTE_IDEMPOTENCY_KEY_MAX_LENGTH
    )
      return { status: 'invalid_input' };
    const body = normalizeClientNoteBody(data.body);
    if (body === null) return { status: 'invalid_input' };
    const context = await workspaceContext(data.workspaceId);
    if (context.status !== 'ok') return context;
    const result = await context.client.rpc('create_client_note', {
      p_workspace_id: context.workspaceId,
      p_client_id: data.clientId,
      p_body: body,
      p_idempotency_key: data.idempotencyKey,
    });
    if (result.error) return { status: mapDatabaseError(result.error) };
    const row = Array.isArray(result.data) ? result.data[0] : result.data;
    if (!row || typeof row !== 'object') return { status: 'unavailable' };
    const [note] = await withAuthorLabels(context.client, context.workspaceId, [
      row as Note,
    ]);
    return { status: 'ok', note: note! };
  } catch {
    return { status: 'unavailable' };
  }
}

async function noteContext(noteId: unknown) {
  if (!isUuid(noteId)) return { status: 'invalid_input' } as const;
  const actor = await getActor();
  if (!actor) return { status: 'denied' } as const;
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' } as const;
  const result = await client
    .from('client_notes')
    .select('id,workspace_id,client_id,author_user_id')
    .eq('id', noteId)
    .maybeSingle();
  if (result.error) return { status: 'unavailable' } as const;
  // Without a note row there is no workspace scope to prove. Keep absence
  // indistinguishable from an out-of-scope identifier at this boundary.
  if (!result.data) return { status: 'denied' } as const;
  return { status: 'ok', actor, client, note: result.data } as const;
}

export async function updateClientNote(input: unknown): Promise<NoteResult> {
  try {
    const data = inputRecord(input);
    const body = normalizeClientNoteBody(data.body);
    if (body === null) return { status: 'invalid_input' };
    const context = await noteContext(data.noteId);
    if (context.status !== 'ok') return context;
    if (
      !authorize(context.actor, 'coaching_work', context.note.workspace_id) ||
      (context.actor.role !== 'platform_owner' &&
        context.note.author_user_id !== context.actor.userId)
    )
      return { status: 'denied' };
    const result = await context.client.rpc('update_client_note', {
      p_note_id: context.note.id,
      p_body: body,
    });
    if (result.error) return { status: mapDatabaseError(result.error) };
    const row = Array.isArray(result.data) ? result.data[0] : result.data;
    if (!row || typeof row !== 'object') return { status: 'unavailable' };
    const [note] = await withAuthorLabels(
      context.client,
      context.note.workspace_id,
      [row as Note],
    );
    return { status: 'ok', note: note! };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function deleteClientNote(
  input: unknown,
): Promise<{ status: Status | 'ok' }> {
  try {
    const data = inputRecord(input);
    const context = await noteContext(data.noteId);
    if (context.status !== 'ok') return context;
    if (
      context.actor.role !== 'platform_owner' ||
      !authorize(context.actor, 'delete_client', context.note.workspace_id)
    )
      return { status: 'denied' };
    const result = await context.client.rpc('delete_client_note', {
      p_note_id: context.note.id,
    });
    if (result.error) return { status: mapDatabaseError(result.error) };
    return result.data === context.note.id
      ? { status: 'ok' }
      : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

const SEARCH_LIMIT = 100;

/** Escape LIKE wildcards so a typed `%` or `_` matches itself. */
function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Search the client's whole authorised note collection on the server, not just loaded rows.
 * Pinned notes sort first, then newest first. RLS keeps the result inside the caller's workspace.
 */
export async function searchClientNotes(input: unknown): Promise<ReadResult> {
  try {
    const data = inputRecord(input);
    if (!isUuid(data.clientId) || typeof data.query !== 'string')
      return { status: 'invalid_input' };
    const query = data.query.trim().slice(0, 200);
    if (!query) return { status: 'invalid_input' };
    const context = await workspaceContext(data.workspaceId);
    if (context.status !== 'ok') return context;
    const result = await context.client
      .from('client_notes')
      .select(
        'id,workspace_id,client_id,author_user_id,body,created_at,edited_at,pinned_at',
      )
      .eq('workspace_id', context.workspaceId)
      .eq('client_id', data.clientId)
      .ilike('body', likePattern(query))
      .order('pinned_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(SEARCH_LIMIT + 1);
    if (result.error) return { status: 'unavailable' };
    const rows = (result.data ?? []) as Note[];
    const notes = await withAuthorLabels(
      context.client,
      context.workspaceId,
      rows.slice(0, SEARCH_LIMIT),
    );
    return {
      status: 'ok',
      notes,
      hasMore: rows.length > SEARCH_LIMIT,
      nextCursor: null,
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function setClientNotePin(
  input: unknown,
): Promise<{ status: Status | 'ok'; pinnedAt?: string | null }> {
  try {
    const data = inputRecord(input);
    if (typeof data.pinned !== 'boolean') return { status: 'invalid_input' };
    const context = await noteContext(data.noteId);
    if (context.status !== 'ok') return context;
    if (!authorize(context.actor, 'coaching_work', context.note.workspace_id))
      return { status: 'denied' };
    const result = await context.client.rpc('set_client_note_pin', {
      p_note_id: context.note.id,
      p_pinned: data.pinned,
    });
    if (result.error) return { status: mapDatabaseError(result.error) };
    return {
      status: 'ok',
      pinnedAt: typeof result.data === 'string' ? result.data : null,
    };
  } catch {
    return { status: 'unavailable' };
  }
}
