import 'server-only';
/** The coach's Check-ins page (20270330033000): the database checks role and gym, counts, and hands over one page at a time. */
import { createSessionClient } from '../supabase/server';
import {
  boardFrom,
  openedFrom,
  PAGE,
  type Board,
  type Opened,
  type Query,
} from './review-board';

type Got = { data: unknown; error: { code?: string } | null };
async function ask(name: string, args: Record<string, unknown>) {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error }: Got = await client.rpc(name, args);
    return error ? (error.code === '42501' ? 'denied' : null) : { data };
  } catch {
    return null;
  }
}

/** null: it could not be read. */
export async function loadCheckinPage(
  workspaceId: string,
  q: Query,
): Promise<Board | 'denied' | null> {
  const got = await ask('coach_checkin_page', {
    p_workspace_id: workspaceId,
    p_mine: q.mine,
    p_view: q.view,
    p_search: q.search || null,
    p_sort: q.sort,
    p_limit: PAGE,
    p_offset: (q.page - 1) * PAGE,
  });
  return got && got !== 'denied' ? boardFrom(got.data) : got;
}

/** One check-in with its answers. Only what is opened here is written down as viewed. */
export async function loadCheckin(
  workspaceId: string,
  id: string,
  q: Pick<Query, 'mine' | 'search'>,
): Promise<Opened | 'gone' | 'denied' | null> {
  const got = await ask('coach_checkin_open', {
    p_workspace_id: workspaceId,
    p_assignment_id: id,
    p_mine: q.mine,
    p_search: q.search || null,
  });
  return got && got !== 'denied' ? openedFrom(got.data) : got;
}

/** What the page opens with: its first page, and the check-in of the address if it names one. */
export async function loadReview(
  workspaceId: string,
  query: Query,
  id: string | null,
) {
  const [board, opened] = await Promise.all([
    loadCheckinPage(workspaceId, query),
    id ? loadCheckin(workspaceId, id, query) : null,
  ]);
  return {
    now: Date.now(),
    board,
    opened: opened === 'gone' || opened === 'denied' ? null : opened,
  };
}
